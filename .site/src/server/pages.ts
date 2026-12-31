import { Layer } from "effect"
import type { HtmlServer } from "effect/ui/html"
import { layerHttp } from "effect/ui/html/HtmlServerHttp"
import { App } from "../App.ts"
import { AppRoute } from "../routes.ts"
import { CachedByCommit, StatusOfPost } from "./http.ts"

export const Pages = (document: (page: HtmlServer.Rendered<unknown>) => string) =>
  layerHttp(App, { routes: AppRoute, document, budget: "100 millis", deadline: "15 seconds" }).pipe(
    Layer.provide(StatusOfPost.layer),
    Layer.provide(CachedByCommit.layer)
  )
