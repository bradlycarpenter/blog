import { Effect, Schema } from "effect"
import { Query } from "effect/ui"
import { PostsUnavailable, PostSummary } from "../../domain/blog/Post.ts"
import { Posts } from "../services/Posts.ts"

export class ListPosts extends Query.Service<ListPosts>()("blog/ListPosts", {
  success: Schema.Array(PostSummary),
  error: PostsUnavailable,
  staleTime: "Infinity"
}) {
  static readonly layer = this.toLayer(Effect.map(Posts, (posts) => () => posts.list))
}
