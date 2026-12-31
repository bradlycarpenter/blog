import { Context, Effect, Layer, Redacted, Schema } from "effect"
import { HttpClient, HttpClientRequest, type HttpClientResponse } from "effect/http"
import * as Response from "effect/http/HttpClientResponse"

export class GitHubUnavailable extends Schema.TaggedError<GitHubUnavailable>()("GitHubUnavailable", {
  cause: Schema.Defect()
}) {}

const Tree = Schema.Struct({
  tree: Schema.Array(Schema.Struct({ path: Schema.String, type: Schema.String, sha: Schema.String }))
})

export interface RepositoryFile {
  readonly path: string
  readonly sha: string
}

export class GitHub extends Context.Service<GitHub, {
  readonly head: Effect.Effect<string, GitHubUnavailable>
  readonly files: (commit: string) => Effect.Effect<ReadonlyArray<RepositoryFile>, GitHubUnavailable>
  readonly read: (
    commit: string,
    path: string
  ) => Effect.Effect<HttpClientResponse.HttpClientResponse, GitHubUnavailable>
}>()("blog/GitHub") {
  static readonly layer = (options: {
    readonly repository: string
    readonly branch: string
    readonly token: Redacted.Redacted<string>
  }) =>
    Layer.effect(
      GitHub,
      Effect.gen(function*() {
        const isAnonymous = Redacted.value(options.token) === ""
        const client = (yield* HttpClient.HttpClient).pipe(
          HttpClient.mapRequest((request) =>
            request.pipe(
              HttpClientRequest.setHeader("user-agent", "obsidian-blog"),
              isAnonymous ? (request) => request : HttpClientRequest.bearerToken(options.token)
            )
          ),
          HttpClient.filterStatusOk,
          HttpClient.retryTransient({ times: 2 })
        )
        const api = `https://api.github.com/repos/${options.repository}`
        const raw = `https://raw.githubusercontent.com/${options.repository}`
        const unavailable = Effect.mapError((cause: unknown) => new GitHubUnavailable({ cause }))

        return GitHub.of({
          head: client.get(`${api}/commits/${encodeURIComponent(options.branch)}`, {
            headers: { accept: "application/vnd.github.sha" }
          }).pipe(Effect.flatMap((response) => response.text), unavailable),
          files: (commit) =>
            client.get(`${api}/git/trees/${commit}`, { urlParams: { recursive: "1" } }).pipe(
              Effect.flatMap(Response.schemaBodyJson(Tree)),
              Effect.map(({ tree }) => tree.filter(({ type }) => type === "blob")),
              unavailable
            ),
          read: (commit, path) =>
            client.get(`${raw}/${commit}/${path.split("/").map(encodeURIComponent).join("/")}`).pipe(unavailable)
        })
      })
    )
}
