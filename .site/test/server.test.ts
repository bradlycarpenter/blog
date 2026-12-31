import { createHmac } from "node:crypto"
import { Effect, Layer, Redacted } from "effect"
import { HttpClient, HttpClientResponse, HttpRouter, HttpServer } from "effect/http"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { Content, sharedPath } from "../src/server/Content.ts"
import { GitHub } from "../src/server/GitHub.ts"
import { ApiRoutes, MediaRoute, PushWebhookRoute, SharedRoutes } from "../src/server/http.ts"
import { Notes, PostsFromNotes } from "../src/server/Notes.ts"
import { Pages } from "../src/server/pages.ts"

vi.stubGlobal("BUILD_ID", "build")

const SECRET = "webhook-secret"
const files: Record<string, string> = {
  "README.md": "# Welcome\n\n[Read this](Hello%20world.md)",
  "Hello world.md": "Hi [[Second]]",
  "Second.md": "More",
  "Secret plan.md": "---\ndraft: true\n---\nShh",
  "cat.svg": "<svg/>"
}

const TOKEN = "github-token"
const KEY = "shared-key"

const start = (options: { readonly isShared?: boolean } = {}) => {
  const requests: Array<string> = []
  const state = { commit: "c1", isDown: false, refusal: undefined as number | undefined, delay: 0, isTokenRevoked: false }
  const purge = vi.fn(async () => ({ success: true }))
  const invalidate = vi.fn(async () => ({ success: true }))
  const client = HttpClient.make((request, url) => {
    requests.push(url.pathname)
    const respond = (body: BodyInit, status = 200) =>
      Effect.delay(
        Effect.succeed(HttpClientResponse.fromWeb(
          request,
          new Response(body, { status, headers: { "x-ratelimit-remaining": "0", "retry-after": "60" } })
        )),
        state.delay
      )
    if (state.refusal !== undefined) return respond("", state.refusal)
    if (state.isTokenRevoked && request.headers.authorization !== undefined) {
      return respond("", url.hostname === "api.github.com" ? 401 : 404)
    }
    if (state.isDown) return respond("", 404)
    if (url.pathname.includes("/commits/")) return respond(state.commit)
    if (url.pathname.includes("/git/trees/")) {
      return respond(JSON.stringify({ tree: Object.keys(files).map((path) => ({ path, type: "blob", sha: `s-${path[0]}` })) }))
    }
    const path = decodeURIComponent(url.pathname.split("/").slice(4).join("/"))
    return files[path] === undefined ? respond("", 404) : respond(files[path])
  })
  const loopback = (request: Request): Promise<Response> => handler(request)
  const { handler } = HttpRouter.toWebHandler(
    Layer.mergeAll(
      Pages(({ head, html }) => `${head}<body>${html}</body>`),
      ApiRoutes,
      MediaRoute,
      SharedRoutes(KEY),
      PushWebhookRoute({ secret: Redacted.make(SECRET), purge, invalidate })
    ).pipe(
      Layer.provide(PostsFromNotes),
      Layer.provide(Notes.layer),
      Layer.provide(options.isShared ? Content.layerShared({ key: KEY, loopback }) : Content.layerGitHub),
      Layer.provide(GitHub.layer({ repository: "o/r", branch: "main", token: Redacted.make(TOKEN) })),
      Layer.provide(Layer.succeed(HttpClient.HttpClient, client)),
      Layer.provide(HttpServer.layerServices)
    ),
    { disableLogger: true }
  )
  return { requests, state, purge, invalidate, fetch: (path: string, init?: RequestInit) => handler(new Request(`http://blog${path}`, init)) }
}

let blog: ReturnType<typeof start>
beforeEach(() => {
  blog = start()
})

describe("pages", () => {
  it("shows only what README.md says on the home page", async () => {
    const html = await (await blog.fetch("/")).text()
    expect(html).toContain(">Brad</title>")
    expect(html.match(/<h1/g)).toHaveLength(1)
    expect(html).toMatch(/href="\/hello-world"[^>]*>Read this/)
    expect(html).not.toMatch(/Second|\.\.\//)
  })

  it("renders a post with its links and title", async () => {
    const html = await (await blog.fetch("/hello-world")).text()
    expect(html).toContain("Hello world · Brad</title>")
    expect(html).toMatch(/href="\/second"/)
  })

  it.each(["/nope", "/secret-plan", "/a/b", "/README"])("answers 404 for %s", async (path) => {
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
    for (const path of ["/", "/hello-world", "/api/posts/second", "/media/s-c/cat.svg"]) {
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

describe("requests that can't name a note", () => {
  it.each(["/favicon.ico", "/robots.txt", "/a/b", "/wp-login.php", "/api/posts/favicon.ico", "/api/nope"])(
    "answers %s without calling GitHub",
    async (path) => {
      blog.state.isDown = true
      const response = await blog.fetch(path)
      expect(response.status).toBe(404)
      expect(response.headers.get("cloudflare-cdn-cache-control")).toContain("max-age=86400")
      expect(blog.requests).toEqual([])
    }
  )
})

describe.each([
  { refusal: 401, attempts: 2 },
  { refusal: 403, attempts: 1 },
  { refusal: 429, attempts: 1 }
])("GitHub answering $refusal", ({ attempts, refusal }) => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  const captureLogs = () => {
    const lines: Array<unknown> = []
    for (const method of ["log", "info", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation((...parts) => void lines.push(...parts))
    }
    return () => JSON.stringify(lines)
  }

  it("answers 503 without a snapshot, and logs why without the token or a retry", async () => {
    const logs = captureLogs()
    blog.state.refusal = refusal
    const response = await blog.fetch("/api/posts/second")
    expect([response.status, response.headers.get("cache-control")]).toEqual([503, "no-store"])
    expect(blog.requests).toHaveLength(attempts)
    expect(logs()).toContain(`${refusal}`)
    expect(logs()).toContain("x-ratelimit-remaining")
    expect(logs()).toContain("retry-after")
    expect(logs()).not.toContain(TOKEN)
  })

  it("keeps serving the last known commit, and leaves GitHub alone for a while", async () => {
    const logs = captureLogs()
    await blog.fetch("/second")
    const etag = (await blog.fetch("/second")).headers.get("etag")
    blog.state.refusal = refusal
    blog.requests.length = 0
    vi.setSystemTime(Date.now() + 10_000)
    for (const path of ["/second", "/nope", "/second"]) {
      const response = await blog.fetch(path)
      expect([response.status, response.headers.get("etag")]).toEqual([path === "/nope" ? 404 : 200, etag])
    }
    expect(blog.requests).toHaveLength(attempts)
    expect(logs()).toContain(`${refusal}`)
  })
})

it("reads a public repository without the token once GitHub refuses it", async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined)
  vi.spyOn(console, "warn").mockImplementation(() => undefined)
  blog.state.isTokenRevoked = true
  const response = await blog.fetch("/second")
  vi.restoreAllMocks()
  expect(response.status).toBe(200)
  expect(await response.text()).toContain("More")
})

it("keeps a cached page for at most five minutes after a push", async () => {
  const seconds = (header: string | null, directive: string) => Number(header?.match(new RegExp(`${directive}=(\\d+)`))?.[1])
  const page = (await blog.fetch("/second")).headers.get("cloudflare-cdn-cache-control")
  const contents = (await blog.fetch(`${sharedPath(KEY)}/contents`)).headers.get("cache-control")
  expect(
    seconds(page, "max-age") + seconds(page, "stale-while-revalidate") + seconds(contents, "max-age")
  ).toBeLessThanOrEqual(300)
})

describe("loading", () => {
  const navigate = { headers: { "sec-fetch-mode": "navigate" } }

  it("shows a browser the loading state while GitHub is slow, then sends the post", async () => {
    blog.state.delay = 300
    const response = await blog.fetch("/second", navigate)
    expect([response.status, response.headers.get("cache-control")]).toEqual([200, "no-store"])
    expect(response.headers.get("cloudflare-cdn-cache-control")).toBeNull()
    const html = await response.text()
    expect(html).toContain("aria-label=\"Loading\"")
    expect(html.indexOf("More")).toBeGreaterThan(html.indexOf("Loading"))
  })

  it("sends a browser the whole page when GitHub is quick", async () => {
    const response = await blog.fetch("/second", navigate)
    expect(response.headers.get("etag")).not.toBeNull()
    expect(await response.text()).not.toContain("aria-label=\"Loading\"")
    expect((await blog.fetch("/nope", navigate)).status).toBe(404)
  })

  it("makes crawlers and cache revalidation wait for the whole page", async () => {
    for (const headers of [{}, { "sec-fetch-mode": "navigate", "if-none-match": "\"old\"" }]) {
      blog = start()
      blog.state.delay = 200
      const response = await blog.fetch("/second", { headers })
      expect(response.headers.get("etag")).not.toBeNull()
      expect(await response.text()).not.toContain("aria-label=\"Loading\"")
    }
  })
})

describe("shared cache", () => {
  it("serves pages through the Worker's own cached routes", async () => {
    blog = start({ isShared: true })
    expect((await blog.fetch("/second")).status).toBe(200)
    expect(blog.requests).toEqual(["/repos/o/r/commits/main", "/repos/o/r/git/trees/c1", "/o/r/c1/Second.md"])
    const contents = await blog.fetch(`${sharedPath(KEY)}/contents`)
    expect(contents.headers.get("cache-control")).toContain("stale-if-error")
    const source = await blog.fetch(`${sharedPath(KEY)}/sources/s-S`)
    expect(source.headers.get("cache-control")).toContain("immutable")
  })

  it("hides those routes from anyone without the key", async () => {
    expect((await blog.fetch("/api/shared/guess/contents")).status).toBe(404)
  })

  it("answers 503 once when GitHub fails and nothing is shared", async () => {
    blog = start({ isShared: true })
    blog.state.refusal = 403
    expect((await blog.fetch("/second")).status).toBe(503)
    expect(blog.requests).toHaveLength(1)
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
    expect(blog.invalidate).toHaveBeenCalledWith(["contents"])
  })
})
