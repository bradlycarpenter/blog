import { Effect, Layer, Redacted } from "effect"
import { FetchHttpClient } from "effect/http"
import { layerHttp } from "effect/ui/html/HtmlServerHttp"
import { document } from "virtual:effect/ui/document"
import { App } from "./App.ts"
import { AppRoute } from "./routes.ts"
import { GitHub } from "./server/GitHub.ts"
import { ApiRoutes, CachedByCommit, MediaRoute, PushWebhookRoute, StatusOfPost } from "./server/http.ts"
import { Notes, PostsFromNotes } from "./server/Notes.ts"

const Pages = layerHttp(App, { routes: AppRoute, document, static: true, budget: "10 seconds" }).pipe(
  Layer.provide(StatusOfPost.layer),
  Layer.provide(CachedByCommit.layer)
)

export default Layer.unwrap(Effect.gen(function*() {
  const { cache, env } = yield* Effect.promise(() => import("cloudflare:workers"))
  return Layer.mergeAll(
    Pages,
    ApiRoutes,
    MediaRoute,
    PushWebhookRoute({
      secret: Redacted.make(env.WEBHOOK_SECRET),
      purge: (tags) => cache.purge({ tags })
    })
  ).pipe(
    Layer.provide(PostsFromNotes),
    Layer.provide(Notes.layer),
    Layer.provide(GitHub.layer({
      repository: env.CONTENT_REPOSITORY,
      branch: env.CONTENT_BRANCH,
      token: Redacted.make(env.CONTENT_TOKEN)
    })),
    Layer.provide(FetchHttpClient.layer)
  )
}))
