import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Head, Router, UiSchema } from "effect/ui"
import { Html, HtmlHead } from "effect/ui/html"
import { Missing } from "./components/Missing.ts"
import { PostPage } from "./pages/PostPage.ts"
import { PostsIndex } from "./pages/PostsIndex.ts"
import { AppRoute } from "./routes.ts"
import { SITE_NAME } from "./site.ts"
import { page } from "./styles/shared.ts"


const AppMessage = UiSchema.TaggedEnum({ ChangedRoute: { route: AppRoute } })

export const App = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: AppMessage
}).make({
  init: ($) => ({ route: $.props.route }),
  update: { ChangedRoute: (_, { route }) => ({ route }) },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route }))
  ],
  head: () => [
    Head.titleTemplate((title) => title === SITE_NAME ? title : `${title} · ${SITE_NAME}`),
    Head.title(SITE_NAME),
    HtmlHead.lang("en")
  ],
  view: (h, { route }) =>
    h.main.attrs(stylex.attrs(page.root)).children(
      AppRoute.match(route, {
        Index: (route) => PostsIndex(h, { key: AppRoute.printPath(route) }),
        Post: (route) => PostPage(h, { key: AppRoute.printPath(route), props: { slug: route.params.slug } }),
        NotFound: () => Missing(h)
      })
    )
})
