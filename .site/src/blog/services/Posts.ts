import { Context, Effect, Layer } from "effect"
import { HttpClient, HttpClientRequest } from "effect/http"
import { HttpApiClient } from "effect/http-api"
import { Api } from "../../domain/blog/Api.ts"
import { type Post, PostNotFound, PostsUnavailable, type PostSummary } from "../../domain/blog/Post.ts"

export class Posts extends Context.Service<Posts, {
  readonly list: Effect.Effect<ReadonlyArray<PostSummary>, PostsUnavailable>
  readonly get: (slug: string) => Effect.Effect<Post, PostNotFound | PostsUnavailable>
}>()("blog/Posts") {
  static readonly layerHttp = Layer.effect(
    Posts,
    Effect.gen(function*() {
      const client = yield* HttpApiClient.make(Api, {
        transformClient: HttpClient.mapRequest((request) => HttpClientRequest.prependUrl(request, location.origin))
      })
      return Posts.of({
        list: client.posts.list().pipe(Effect.mapError(() => new PostsUnavailable())),
        get: (slug) =>
          client.posts.get({ params: { slug } }).pipe(
            Effect.mapError((error) => error._tag === "PostNotFound" ? error : new PostsUnavailable())
          )
      })
    })
  )
}
