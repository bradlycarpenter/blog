import { Schema } from "effect"
import { Markdown } from "effect/ui/html"

export const PostSummary = Schema.Struct({
  slug: Schema.String,
  title: Schema.String,
  date: Schema.NullOr(Schema.String)
})
export type PostSummary = typeof PostSummary.Type

export const TokenKind = Schema.Literals([
  "plain",
  "dim",
  "keyword",
  "function",
  "type",
  "parameter",
  "string",
  "constant"
])
export type TokenKind = typeof TokenKind.Type

export const CodeToken = Schema.Struct({ kind: TokenKind, text: Schema.String })
export type CodeToken = typeof CodeToken.Type

export const Post = Schema.Struct({
  ...PostSummary.fields,
  description: Schema.NullOr(Schema.String),
  document: Markdown.Document,
  code: Schema.Array(Schema.Array(CodeToken))
})
export type Post = typeof Post.Type

export class PostNotFound extends Schema.TaggedError<PostNotFound>()(
  "PostNotFound",
  { slug: Schema.String },
  { httpApiStatus: 404 }
) {}

export class PostsUnavailable extends Schema.TaggedError<PostsUnavailable>()(
  "PostsUnavailable",
  {},
  { httpApiStatus: 503 }
) {}

export const newestFirst = (posts: ReadonlyArray<PostSummary>): ReadonlyArray<PostSummary> =>
  posts.toSorted((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.title.localeCompare(b.title))
