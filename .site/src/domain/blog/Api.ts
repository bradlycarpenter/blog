import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Post, PostNotFound, PostsUnavailable } from "./Post.ts"

export class PostsApi extends HttpApiGroup.make("posts")
  .add(
    HttpApiEndpoint.get("get", "/api/posts/:slug", {
      params: { slug: Schema.String },
      success: Post,
      error: [PostNotFound, PostsUnavailable]
    })
  )
{}

export class Api extends HttpApi.make("blog").add(PostsApi) {}
