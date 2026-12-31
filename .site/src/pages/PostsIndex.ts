import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import { ListPosts } from "../blog/queries/ListPosts.ts"
import { Dim, Mark, RowMarker } from "../components/symbols.ts"
import { AppRoute } from "../routes.ts"
import { SITE_NAME } from "../site.ts"
import { page, row } from "../styles/shared.ts"

export const PostsIndexNoDeps = Html.component({
  name: "PostsIndex",
  model: Schema.Struct({}),
  message: Schema.Never,
  queries: { posts: { query: ListPosts, args: () => ({}) } }
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    AsyncResult.match(h.queries.posts, {
      onInitial: () => h.p.attr("aria-busy", "true"),
      onFailure: () => h.p.attr("role", "alert").children("The posts couldn’t be loaded."),
      onSuccess: ({ value: posts }) =>
        h.div.attrs(stylex.attrs(page.column)).children(
          h.h1(Mark(h, "# "), SITE_NAME),
          h.ul(
            posts.map(({ slug, title }) =>
              h.li.key(slug).children(
                h.a.attrs(stylex.attrs(row.root, row.post)).attr("href", AppRoute.Post.href({ params: { slug } })).children(
                  RowMarker(h, "-"),
                  h.span(Dim(h, "[["), title, Dim(h, "]]"))
                )
              )
            )
          )
        )
    })
})

export const PostsIndex = PostsIndexNoDeps.pipe(Component.provide(ListPosts.layer))
