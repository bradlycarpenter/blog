import { Context, Effect, Layer, Redacted, Schema } from "effect"
import { HttpClient, HttpClientError, HttpClientRequest, type HttpClientResponse } from "effect/http"
import * as Response from "effect/http/HttpClientResponse"

export class GitHubUnavailable extends Schema.TaggedError<GitHubUnavailable>()("GitHubUnavailable", {
  operation: Schema.Literals(["head", "files", "read", "shared"]),
  status: Schema.NullOr(Schema.Number),
  rateLimitRemaining: Schema.optionalKey(Schema.String),
  retryAfter: Schema.optionalKey(Schema.String),
  reason: Schema.String
}) {
  static readonly from = (operation: "head" | "files" | "read", cause: unknown): GitHubUnavailable => {
    if (!HttpClientError.isHttpClientError(cause)) {
      return new GitHubUnavailable({ operation, status: null, reason: "Unexpected response body" })
    }
    const { reason, response } = cause
    const remaining = response?.headers["x-ratelimit-remaining"]
    const retryAfter = response?.headers["retry-after"]
    return new GitHubUnavailable({
      operation,
      status: response?.status ?? null,
      ...remaining === undefined ? {} : { rateLimitRemaining: remaining },
      ...retryAfter === undefined ? {} : { retryAfter },
      reason: reason._tag
    })
  }
}

export const logUnavailable = ({ operation, rateLimitRemaining, reason, retryAfter, status }: GitHubUnavailable) =>
  Effect.logError("GitHub unavailable", {
    operation,
    status,
    "x-ratelimit-remaining": rateLimitRemaining ?? null,
    "retry-after": retryAfter ?? null,
    reason
  })

const RATE_LIMITED = 429
const API_TOKEN_REFUSED = 401
const RAW_TOKEN_REFUSED = 404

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
        const anonymous = (yield* HttpClient.HttpClient).pipe(
          HttpClient.mapRequest(HttpClientRequest.setHeader("user-agent", "obsidian-blog")),
          HttpClient.filterStatusOk,
          HttpClient.retry({
            times: 2,
            while: (error) => HttpClient.isTransientError(error) && error.response?.status !== RATE_LIMITED
          })
        )
        const authorized = HttpClient.mapRequest(anonymous, HttpClientRequest.bearerToken(options.token))
        const get = (
          operation: "head" | "files" | "read",
          url: string,
          request?: HttpClientRequest.Options.NoUrl
        ) => {
          if (isAnonymous) return anonymous.get(url, request)
          const refusal = operation === "read" ? RAW_TOKEN_REFUSED : API_TOKEN_REFUSED
          return Effect.catchIf(
            authorized.get(url, request),
            (error) => error.response?.status === refusal,
            (error) =>
              Effect.andThen(
                Effect.logWarning("GitHub may have refused CONTENT_TOKEN, trying without it", {
                  operation,
                  status: error.response?.status
                }),
                anonymous.get(url, request)
              )
          )
        }
        const api = `https://api.github.com/repos/${options.repository}`
        const raw = `https://raw.githubusercontent.com/${options.repository}`
        const unavailable = (operation: "head" | "files" | "read") =>
          Effect.mapError((cause: unknown) => GitHubUnavailable.from(operation, cause))

        return GitHub.of({
          head: get("head", `${api}/commits/${encodeURIComponent(options.branch)}`, {
            headers: { accept: "application/vnd.github.sha" }
          }).pipe(Effect.flatMap((response) => response.text), unavailable("head")),
          files: (commit) =>
            get("files", `${api}/git/trees/${commit}`, { urlParams: { recursive: "1" } }).pipe(
              Effect.flatMap(Response.schemaBodyJson(Tree)),
              Effect.map(({ tree }) => tree.filter(({ type }) => type === "blob")),
              unavailable("files")
            ),
          read: (commit, path) =>
            get("read", `${raw}/${commit}/${path.split("/").map(encodeURIComponent).join("/")}`).pipe(unavailable("read"))
        })
      })
    )
}
