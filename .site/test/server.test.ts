import { createHmac } from "node:crypto"
import { Effect, Layer, Redacted } from "effect"
import { HttpClient, HttpClientResponse, HttpRouter, HttpServer } from "effect/http"
import { layerHttp } from "effect/ui/html/HtmlServerHttp"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { App } from "../src/App.ts"
import { AppRoute } from "../src/routes.ts"
import { GitHub } from "../src/server/GitHub.ts"
import { ApiRoutes, CachedByCommit, MediaRoute, PushWebhookRoute, StatusOfPost } from "../src/server/http.ts"
import { Notes, PostsFromNotes } from "../src/server/Notes.ts"

vi.stubGlobal("BUILD_ID", "build")

const SECRET = "webhook-secret"
const files: Record<string, string> = {
  "Hello world.md": "---\ndate: 2026-12-30\n---\nHi [[Second]]",
  "Second.md": "---\ndate: 2026-12-31\n---\nMore",
  "Secret plan.md": "---\ndraft: true\n---\nShh",
  "cat.svg": "<svg/>"
}

const start = () => {
  const requests: Array<string> = []
  const state = { commit: "c1", isDown: false }
  const purge = vi.fn(async () => ({ success: true }))
  const client = HttpClient.make((request, url) => {
    requests.push(url.pathname)
    const respond = (body: BodyInit, status = 200) =>
      Effect.succeed(HttpClientResponse.fromWeb(request, new Response(body, { status })))
    if (state.isDown) return respond("", 404)
    if (url.pathname.includes("/commits/")) return respond(state.commit)
    if (url.pathname.includes("/git/trees/")) {
      return respond(JSON.stringify({ tree: Object.keys(files).map((path) => ({ path, type: "blob", sha: `s-${path[0]}` })) }))
    }
    const path = decodeURIComponent(url.pathname.split("/").slice(4).join("/"))
    return files[path] === undefined ? respond("", 404) : respond(files[path])
  })
  const Pages = layerHttp(App, {
    routes: AppRoute,
    static: true,
    document: ({ head, html }) => `${head}${html}`
  }).pipe(Layer.provide(StatusOfPost.layer), Layer.provide(CachedByCommit.layer))
  const { handler } = HttpRouter.toWebHandler(
    Layer.mergeAll(Pages, ApiRoutes, MediaRoute, PushWebhookRoute({ secret: Redacted.make(SECRET), purge })).pipe(
      Layer.provide(PostsFromNotes),
      Layer.provide(Notes.layer),
      Layer.provide(GitHub.layer({ repository: "o/r", branch: "main", token: Redacted.make("") })),
      Layer.provide(Layer.succeed(HttpClient.HttpClient, client)),
      Layer.provide(HttpServer.layerServices)
    ),
    { disableLogger: true }
  )
  return { requests, state, purge, fetch: (path: string, init?: RequestInit) => handler(new Request(`http://blog${path}`, init)) }
}

let blog: ReturnType<typeof start>
beforeEach(() => {
  blog = start()
})

describe("pages", () => {
  it("lists posts newest first, without drafts", async () => {
    const html = await (await blog.fetch("/")).text()
    expect(html.indexOf("Second")).toBeGreaterThan(-1)
    expect(html.indexOf("Second")).toBeLessThan(html.indexOf("Hello world"))
    expect(html).not.toContain("Secret plan")
  })

  it("renders a post with its links and title", async () => {
    const html = await (await blog.fetch("/hello-world")).text()
    expect(html).toContain("Hello world · Brad</title>")
    expect(html).toMatch(/href="\/second"/)
  })

  it.each(["/nope", "/secret-plan", "/a/b"])("answers 404 for %s", async (path) => {
    const response = await blog.fetch(path)
    expect(response.status).toBe(404)
    expect(await response.text()).toContain("Nothing here")
  })
})

describe("caching", () => {
  it("revalidates an unchanged page with one GitHub request and no render", async () => {
    const etag = (await blog.fetch("/")).headers.get("etag")!
    blog.requests.length = 0
    vi.setSystemTime(Date.now() + 5000)
    const response = await blog.fetch("/", { headers: { "if-none-match": `W/${etag}` } })
    vi.useRealTimers()
    expect(response.status).toBe(304)
    expect(blog.requests).toEqual(["/repos/o/r/commits/main"])
  })

  it("never caches an outage", async () => {
    blog.state.isDown = true
    for (const path of ["/", "/hello-world", "/api/posts", "/media/s-c/cat.svg"]) {
      const response = await blog.fetch(path)
      expect([path, response.status, response.headers.get("cache-control")]).toEqual([path, 503, "no-store"])
    }
  })

  it("serves images for good, sandboxed", async () => {
    const response = await blog.fetch("/media/s-c/cat.svg")
    expect(await response.text()).toBe("<svg/>")
    expect(response.headers.get("content-type")).toBe("image/svg+xml")
    expect(response.headers.get("cache-control")).toContain("immutable")
    expect(response.headers.get("content-security-policy")).toContain("sandbox")
    expect((await blog.fetch("/media/s-H/Hello%20world.md")).status).toBe(404)
  })
})

describe("push webhook", () => {
  const push = (signature: string) =>
    blog.fetch("/api/pushed", { method: "POST", body: "{}", headers: { "x-hub-signature-256": signature } })

  it("tells GitHub when Cloudflare refuses the purge", async () => {
    blog.purge.mockResolvedValue({ success: false })
    expect((await push(`sha256=${createHmac("sha256", SECRET).update("{}").digest("hex")}`)).status).toBe(502)
  })

  it("purges only when GitHub signed the request", async () => {
    expect((await push("sha256=00")).status).toBe(401)
    expect((await push("")).status).toBe(401)
    expect(blog.purge).not.toHaveBeenCalled()
    expect((await push(`sha256=${createHmac("sha256", SECRET).update("{}").digest("hex")}`)).status).toBe(204)
    expect(blog.purge).toHaveBeenCalledWith(["notes"])
  })
})
