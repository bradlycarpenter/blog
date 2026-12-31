import { Effect, Layer, Option, Redacted, Result } from "effect"
import { Hex } from "effect/encoding"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { Posts } from "../blog/services/Posts.ts"
import { Api } from "../domain/blog/Api.ts"
import { HOME_SLUG } from "../domain/blog/slug.ts"
import { AppRoute } from "../routes.ts"
import { fromGitHub, sharedPath } from "./Content.ts"
import { GitHub, type GitHubUnavailable, logUnavailable } from "./GitHub.ts"
import { Notes } from "./Notes.ts"

const NOTES_TAG = "notes"
const CONTENTS_TAG = "contents"
const LOADING_AFTER = "150 millis"

const REVALIDATED = {
  "cache-control": "public, max-age=0, must-revalidate",
  "cloudflare-cdn-cache-control": "public, max-age=300, stale-while-revalidate=2592000, stale-if-error=2592000",
  "cache-tag": NOTES_TAG
}
const FOREVER = { "cache-control": "public, max-age=31536000, immutable" }
const NOT_A_NOTE = {
  "cache-control": "public, max-age=0, must-revalidate",
  "cloudflare-cdn-cache-control": "public, max-age=86400"
}
const SHARED_CONTENTS = { "cache-control": "public, max-age=60, stale-if-error=2592000", "cache-tag": CONTENTS_TAG }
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

const mayName = (url: string): boolean => {
  const { pathname } = new URL(url, "http://blog")
  if (pathname === "/" || pathname === `/api/posts/${HOME_SLUG}`) return true
  return Option.match(AppRoute.resolve(pathname.replace(/^\/api\/posts\//, "/")), {
    onNone: () => false,
    onSome: ({ redirected, route }) => !redirected && route._tag === "Post"
  })
}

const canShowLoading = ({ headers }: HttpServerRequest.HttpServerRequest): boolean =>
  headers["sec-fetch-mode"] === "navigate" && headers["if-none-match"] === undefined

const settleSoon = <A, E, R>(request: HttpServerRequest.HttpServerRequest, effect: Effect.Effect<A, E, R>) =>
  canShowLoading(request) ? Effect.timeoutOption(effect, LOADING_AFTER) : Effect.asSome(effect)

export const CachedByCommit = HttpRouter.middleware(
  Effect.gen(function*() {
    const notes = yield* Notes
    const validators = Effect.map(notes.snapshot, ({ commit }) => ({ ...REVALIDATED, etag: `"${commit}-${BUILD_ID}"` }))
    return (httpEffect) =>
      Effect.gen(function*() {
        const request = yield* HttpServerRequest.HttpServerRequest
        if (!mayName(request.url)) return HttpServerResponse.setHeaders(yield* httpEffect, NOT_A_NOTE)
        const known = yield* settleSoon(request, validators)
        if (Option.isSome(known) && sameTag(request.headers["if-none-match"], known.value.etag)) {
          return HttpServerResponse.empty({ status: 304, headers: known.value })
        }
        const response = yield* httpEffect
        if (response.status >= 500 || response.body._tag === "Stream") return HttpServerResponse.setHeaders(response, NEVER)
        return HttpServerResponse.setHeaders(response, Option.isSome(known) ? known.value : yield* validators)
      }).pipe(Effect.catchTag("GitHubUnavailable", (error) => Effect.as(logUnavailable(error), unreachable)))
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
        const request = yield* HttpServerRequest.HttpServerRequest
        const resolved = AppRoute.resolve(request.url)
        if (Option.isNone(resolved) || resolved.value.redirected) return yield* httpEffect
        return yield* settleSoon(request, load(resolved.value.route)).pipe(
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
    }).pipe(Effect.catchTag("GitHubUnavailable", (error) => Effect.as(logUnavailable(error), unreachable)))
  )
}))

export const SharedRoutes = (key: string) =>
  HttpRouter.use(Effect.fnUntraced(function*(router) {
    const github = yield* fromGitHub
    const notes = yield* Notes
    const orUnreachable = <R>(answer: Effect.Effect<HttpServerResponse.HttpServerResponse, GitHubUnavailable, R>) =>
      Effect.catchTag(answer, "GitHubUnavailable", (error) => Effect.as(logUnavailable(error), unreachable))
    yield* router.add(
      "GET",
      `${sharedPath(key)}/contents`,
      github.latest.pipe(
        Effect.map((contents) => HttpServerResponse.jsonUnsafe(contents, { headers: SHARED_CONTENTS })),
        orUnreachable
      )
    )
    yield* router.add(
      "GET",
      `${sharedPath(key)}/sources/:sha`,
      Effect.gen(function*() {
        const { sha } = yield* HttpRouter.params
        const { commit, vault } = yield* notes.snapshot
        const note = vault.notes.find((note) => note.sha === sha)
        if (note === undefined) return HttpServerResponse.empty({ status: 404, headers: NEVER })
        return HttpServerResponse.text(yield* github.source(commit, note), { headers: FOREVER })
      }).pipe(orUnreachable)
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
  readonly invalidate: (tags: ReadonlyArray<string>) => Promise<{ readonly success: boolean }>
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
      const contents = yield* Effect.promise(() => options.invalidate([CONTENTS_TAG]))
      const pages = yield* Effect.promise(() => options.purge([NOTES_TAG]))
      return HttpServerResponse.empty({ status: contents.success && pages.success ? 204 : 502 })
    })
  )
