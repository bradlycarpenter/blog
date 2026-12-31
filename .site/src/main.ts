import "@ui-sdk/web/collapsible"
import { Effect, Layer } from "effect"
import { FetchHttpClient } from "effect/http"
import { Router } from "effect/ui"
import { BrowserRouter, HtmlHydrate } from "effect/ui/html"
import { App } from "./App.ts"
import { Posts } from "./blog/services/Posts.ts"
import { AppRoute } from "./routes.ts"

const Main = HtmlHydrate.hydrate(
  App,
  Router.props(AppRoute),
  document.getElementById("app")!,
  JSON.parse(document.getElementById("state")!.textContent)
).pipe(
  Layer.provide([
    BrowserRouter.layer({ routes: AppRoute }),
    Posts.layerHttp.pipe(Layer.provide(FetchHttpClient.layer))
  ])
)

Layer.launch(Main).pipe(Effect.runFork)
