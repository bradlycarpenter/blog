import { Effect, Layer, Redacted } from "effect"
import { FetchHttpClient } from "effect/http"
import { document } from "virtual:effect/ui/document"
import { Content } from "./server/Content.ts"
import { GitHub } from "./server/GitHub.ts"
import { ApiRoutes, MediaRoute, PushWebhookRoute, SharedRoutes } from "./server/http.ts"
import { Notes, PostsFromNotes } from "./server/Notes.ts"
import { Pages } from "./server/pages.ts"
import { sharedKey } from "./server/sharedKey.ts"

export default Layer.unwrap(Effect.gen(function*() {
  const { cache, env, exports } = yield* Effect.promise(() => import("cloudflare:workers"))
  const key = yield* Effect.promise(() => sharedKey(env.CONTENT_TOKEN))
  const self = exports?.default
  return Layer.mergeAll(
    Pages(document),
    ApiRoutes,
    MediaRoute,
    SharedRoutes(key),
    PushWebhookRoute({
      secret: Redacted.make(env.WEBHOOK_SECRET),
      purge: (tags) => cache.purge({ tags }),
      invalidate: (tags) => cache.invalidate({ tags })
    })
  ).pipe(
    Layer.provide(PostsFromNotes),
    Layer.provide(Notes.layer),
    Layer.provide(
      self === undefined
        ? Content.layerGitHub
        : Content.layerShared({ key, loopback: (request) => self.fetch(request) })
    ),
    Layer.provide(GitHub.layer({
      repository: env.CONTENT_REPOSITORY,
      branch: env.CONTENT_BRANCH,
      token: Redacted.make(env.CONTENT_TOKEN)
    })),
    Layer.provide(FetchHttpClient.layer)
  )
}))
