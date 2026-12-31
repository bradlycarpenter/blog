import { Schema } from "effect"
import { Route } from "effect/ui"
import { isSlug } from "./domain/blog/slug.ts"

const Slug = Schema.String.check(Schema.makeFilter(isSlug))

export const AppRoute = Route.union({
  Index: Route.make("/"),
  Post: Route.make("/:slug", { params: { slug: Slug } }),
  NotFound: Route.make("/*")
})
export type AppRoute = typeof AppRoute.Type
