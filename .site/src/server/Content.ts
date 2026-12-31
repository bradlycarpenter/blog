import { Context, Effect, Layer, Schema } from "effect"
import { GitHub, GitHubUnavailable } from "./GitHub.ts"

export const Contents = Schema.Struct({
  commit: Schema.String,
  files: Schema.Array(Schema.Struct({ path: Schema.String, sha: Schema.String }))
})
export type Contents = typeof Contents.Type

const decodeContents = Schema.decodeUnknownEffect(Contents)

export interface ContentReader {
  readonly latest: Effect.Effect<Contents, GitHubUnavailable>
  readonly source: (commit: string, file: Contents["files"][number]) => Effect.Effect<string, GitHubUnavailable>
}

export const fromGitHub: Effect.Effect<ContentReader, never, GitHub> = Effect.gen(function*() {
  const github = yield* GitHub
  let known: Contents | undefined
  return {
    latest: Effect.gen(function*() {
      const commit = yield* github.head
      if (known?.commit === commit) return known
      const files = yield* github.files(commit)
      known = { commit, files: files.map(({ path, sha }) => ({ path, sha })) }
      return known
    }),
    source: (commit, { path }) =>
      Effect.flatMap(github.read(commit, path), (response) =>
        Effect.mapError(response.text, (cause) => GitHubUnavailable.from("read", cause)))
  }
})

const NO_SHARED_COPY = new GitHubUnavailable({
  operation: "shared",
  status: 503,
  reason: "GitHub failed and no shared copy was left"
})

export type Loopback = (request: Request) => Promise<Response>

export const sharedPath = (key: string): `/${string}` => `/api/shared/${key}`

export class Content extends Context.Service<Content, ContentReader>()("blog/Content") {
  static readonly layerGitHub = Layer.effect(Content, fromGitHub)

  static readonly layerShared = (options: { readonly key: string; readonly loopback: Loopback }) =>
    Layer.effect(
      Content,
      Effect.gen(function*() {
        const github = yield* fromGitHub
        const ask = <A, E>(
          path: string,
          read: (response: Response) => Effect.Effect<A, E>,
          direct: Effect.Effect<A, GitHubUnavailable>
        ): Effect.Effect<A, GitHubUnavailable> =>
          Effect.tryPromise(() => options.loopback(new Request(`https://blog${sharedPath(options.key)}/${path}`))).pipe(
            Effect.flatMap((response): Effect.Effect<A, unknown> => {
              if (response.status === 200) return read(response)
              return Effect.fail(response.status === 503 ? NO_SHARED_COPY : `status ${response.status}`)
            }),
            Effect.catch((cause) =>
              cause === NO_SHARED_COPY
                ? Effect.fail(NO_SHARED_COPY)
                : Effect.andThen(Effect.logWarning("Shared cache skipped", String(cause)), direct)
            )
          )
        return {
          latest: ask(
            "contents",
            (response) => Effect.flatMap(Effect.tryPromise(() => response.json()), decodeContents),
            github.latest
          ),
          source: (commit, file) =>
            ask(`sources/${file.sha}`, (response) => Effect.tryPromise(() => response.text()), github.source(commit, file))
        }
      })
    )
}

