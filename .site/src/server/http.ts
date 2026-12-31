import { Effect, Layer, Option, Redacted, Result } from "effect"
import { Hex } from "effect/encoding"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { Posts } from "../blog/services/Posts.ts"
import { Api } from "../domain/blog/Api.ts"
import { HOME_SLUG } from "../domain/blog/slug.ts"
import { AppRoute } from "../routes.ts"
import { GitHub } from "./GitHub.ts"
import { Notes } from "./Notes.ts"

const NOTES_TAG = "notes"

const REVALIDATED = {
  "cache-control": "public, max-age=0, must-revalidate",
  "cloudflare-cdn-cache-control": "public, max-age=300, stale-while-revalidate=2592000, stale-if-error=2592000",
  "cache-tag": NOTES_TAG
}
const FOREVER = { "cache-control": "public, max-age=31536000, immutable" }
const NEVER = { "cache-control": "no-store" }

const IMAGE_TYPES: Readonly<Record<string, string>> = {
  avif: "image/avif",
  bmp: "image/bmp",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp"
}

const unreachable = HttpServerResponse.text("GitHub can't be reached right now. Try again in a minute.", {
  status: 503,
  headers: NEVER
})

const sameTag = (header: string | undefined, etag: string): boolean =>
  header?.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag) ?? false

export const CachedByCommit = HttpRouter.middleware(
  Effect.gen(function*() {
    const notes = yield* Notes
    return (httpEffect) =>
      Effect.gen(function*() {
        const request = yield* HttpServerRequest.HttpServerRequest
        const etag = `"${yield* notes.commit}-${BUILD_ID}"`
        const headers = { ...REVALIDATED, etag }
        if (sameTag(request.headers["if-none-match"], etag)) return HttpServerResponse.empty({ status: 304, headers })
        const response = yield* httpEffect
        return HttpServerResponse.setHeaders(response, response.status < 500 ? headers : NEVER)
      }).pipe(Effect.catchTag("GitHubUnavailable", () => Effect.succeed(unreachable)))
  })
)

export const StatusOfPost = HttpRouter.middleware(
  Effect.gen(function*() {
    const posts = yield* Posts
    const load = (route: AppRoute) =>
      AppRoute.match(route, {
        Index: () => Effect.asVoid(posts.get(HOME_SLUG)),
        Post: ({ params }) => Effect.asVoid(posts.get(params.slug)),
        NotFound: () => Effect.void
      })
    return (httpEffect) =>
      Effect.gen(function*() {
        const { url } = yield* HttpServerRequest.HttpServerRequest
        const resolved = AppRoute.resolve(url)
        if (Option.isNone(resolved) || resolved.value.redirected) return yield* httpEffect
        return yield* load(resolved.value.route).pipe(
          Effect.andThen(httpEffect),
          Effect.catchTags({
            PostNotFound: () => Effect.map(httpEffect, HttpServerResponse.setStatus(404)),
            PostsUnavailable: () => Effect.succeed(unreachable)
          })
        )
      })
  })
)

const PostsHandlers = HttpApiBuilder.group(
  Api,
  "posts",
  Effect.fn(function*(handlers) {
    const posts = yield* Posts
    return handlers.handleAll({
      get: ({ params }) => posts.get(params.slug)
    })
  })
)

export const ApiRoutes = HttpApiBuilder.layer(Api).pipe(
  Layer.provide(PostsHandlers),
  Layer.provide(CachedByCommit.layer)
)

export const MediaRoute = HttpRouter.use(Effect.fn(function*(router) {
  const github = yield* GitHub
  const notes = yield* Notes
  yield* router.add(
    "GET",
    "/media/:sha/*",
    Effect.gen(function*() {
      const { sha } = yield* HttpRouter.params
      const { commit, vault } = yield* notes.snapshot
      const image = vault.images.find((image) => image.sha === sha)
      if (image === undefined) return HttpServerResponse.empty({ status: 404, headers: NEVER })
      const response = yield* github.read(commit, image.path)
      return HttpServerResponse.stream(response.stream, {
        contentType: IMAGE_TYPES[image.path.slice(image.path.lastIndexOf(".") + 1).toLowerCase()],
        headers: {
          ...FOREVER,
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          "x-content-type-options": "nosniff"
        }
      })
    }).pipe(Effect.catchTag("GitHubUnavailable", () => Effect.succeed(unreachable)))
  )
}))

const isSignedByGitHub = async (body: string, signature: string, secret: string): Promise<boolean> => {
  const decoded = Hex.decode(signature.replace(/^sha256=/, ""))
  if (Result.isFailure(decoded)) return false
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  )
  return crypto.subtle.verify("HMAC", key, new Uint8Array(decoded.success), new TextEncoder().encode(body))
}

export const PushWebhookRoute = (options: {
  readonly secret: Redacted.Redacted<string>
  readonly purge: (tags: ReadonlyArray<string>) => Promise<{ readonly success: boolean }>
}) =>
  HttpRouter.add(
    "POST",
    "/api/pushed",
    Effect.gen(function*() {
      const request = yield* HttpServerRequest.HttpServerRequest
      const secret = Redacted.value(options.secret)
      const body = yield* request.text
      const signature = request.headers["x-hub-signature-256"] ?? ""
      const isTrusted = secret !== "" && (yield* Effect.promise(() => isSignedByGitHub(body, signature, secret)))
      if (!isTrusted) return HttpServerResponse.empty({ status: 401 })
      const { success } = yield* Effect.promise(() => options.purge([NOTES_TAG]))
      return HttpServerResponse.empty({ status: success ? 204 : 502 })
    })
  )
