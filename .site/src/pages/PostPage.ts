import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Component, Head } from "effect/ui"
import { Html, HtmlHead } from "effect/ui/html"
import { GetPost } from "../blog/queries/GetPost.ts"
import { Missing } from "../components/Missing.ts"
import { Prose } from "../components/Prose.ts"
import { Mark } from "../components/symbols.ts"
import { UpLink } from "../components/UpLink.ts"
import { HOME_SLUG } from "../domain/blog/slug.ts"
import { page } from "../styles/shared.ts"

export const PostPageNoDeps = Html.component({
  name: "PostPage",
  props: Schema.Struct({ slug: Schema.String }),
  model: Schema.Struct({}),
  message: Schema.Never,
  queries: { post: { query: GetPost, args: ({ props }) => ({ slug: props.slug }) } }
}).make({
  init: () => ({}),
  update: ($) => $.model,
  head: ({ queries }) => {
    if (!AsyncResult.isSuccess(queries.post)) return []
    const { description, title } = queries.post.value
    return [
      Head.title(title),
      HtmlHead.meta({ property: "og:title", content: title }),
      ...description === null ? [] : [HtmlHead.meta({ name: "description", content: description })]
    ]
  },
  view: (h) =>
    AsyncResult.builder(h.queries.post)
      .onInitial(() => h.p.attr("aria-busy", "true"))
      .onErrorTag("PostNotFound", () => Missing(h))
      .onFailure(() => h.p.attr("role", "alert").children("This post couldn’t be loaded."))
      .onSuccess((post) =>
        h.article.attrs(stylex.attrs(page.column)).children(
          ...post.slug === HOME_SLUG ? [] : [UpLink(h), h.h1(Mark(h, "# "), post.title)],
          ...Prose(h, post)
        )
      )
      .exhaustive()
})

export const PostPage = PostPageNoDeps.pipe(Component.provide(GetPost.layer))
