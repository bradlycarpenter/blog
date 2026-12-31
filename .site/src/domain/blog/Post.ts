import { Schema } from "effect"
import { Markdown } from "effect/ui/html"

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
  slug: Schema.String,
  title: Schema.String,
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
