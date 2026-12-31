import { Schema } from "effect"
import { Route } from "effect/ui"

export const AppRoute = Route.union({
  Index: Route.make("/"),
  Post: Route.make("/:slug", { params: { slug: Schema.String } }),
  NotFound: Route.make("/*")
})
export type AppRoute = typeof AppRoute.Type
