import { Effect, Schema } from "effect"
import { Query } from "effect/ui"
import { Post, PostNotFound, PostsUnavailable } from "../../domain/blog/Post.ts"
import { Posts } from "../services/Posts.ts"

export class GetPost extends Query.Service<GetPost>()("blog/GetPost", {
  args: { slug: Schema.String },
  success: Post,
  error: Schema.Union([PostNotFound, PostsUnavailable]),
  staleTime: "Infinity"
}) {
  static readonly layer = this.toLayer(Effect.map(Posts, (posts) => ({ slug }) => posts.get(slug)))
}
