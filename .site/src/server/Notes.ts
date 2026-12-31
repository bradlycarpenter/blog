import { Clock, Context, Effect, Layer, Option } from "effect"
import { Posts } from "../blog/services/Posts.ts"
import { codeBlocksIn } from "../domain/blog/document.ts"
import { parseNote, type ParsedNote } from "../domain/blog/obsidian.ts"
import { newestFirst, PostNotFound, PostsUnavailable } from "../domain/blog/Post.ts"
import { type Note, openVault, type Vault } from "../domain/blog/vault.ts"
import { GitHub, GitHubUnavailable } from "./GitHub.ts"
import { highlight } from "./highlight.ts"

const HEAD_LIFETIME_MILLIS = 1000
const CONCURRENT_READS = 6

export interface Snapshot {
  readonly commit: string
  readonly vault: Vault
  readonly read: (note: Note) => Effect.Effect<ParsedNote, GitHubUnavailable>
}

export class Notes extends Context.Service<Notes, {
  readonly commit: Effect.Effect<string, GitHubUnavailable>
  readonly snapshot: Effect.Effect<Snapshot, GitHubUnavailable>
}>()("blog/Notes") {
  static readonly layer = Layer.effect(
    Notes,
    Effect.gen(function*() {
      const github = yield* GitHub
      let head: { readonly commit: string; readonly at: number } | undefined
      let latest: Snapshot | undefined

      const commit = Effect.gen(function*() {
        const now = yield* Clock.currentTimeMillis
        if (head !== undefined && now - head.at < HEAD_LIFETIME_MILLIS) return head.commit
        head = { commit: yield* github.head, at: now }
        return head.commit
      })

      const open = Effect.fnUntraced(function*(commit: string) {
        const vault = openVault(yield* github.files(commit))
        const parsed = new Map<string, ParsedNote>()
        const snapshot: Snapshot = {
          commit,
          vault,
          read: Effect.fnUntraced(function*(note: Note) {
            const known = parsed.get(note.path)
            if (known !== undefined) return known
            const response = yield* github.read(commit, note.path)
            const source = yield* Effect.mapError(response.text, (cause) => new GitHubUnavailable({ cause }))
            const result = parseNote(source, note, vault)
            parsed.set(note.path, result)
            return result
          })
        }
        return snapshot
      })

      return Notes.of({
        commit,
        snapshot: Effect.gen(function*() {
          const current = yield* commit
          if (latest?.commit === current) return latest
          latest = yield* open(current)
          return latest
        })
      })
    })
  )
}

const unavailable = <A, E>(effect: Effect.Effect<A, E | GitHubUnavailable>) =>
  Effect.catchIf(
    effect,
    (error): error is GitHubUnavailable => error instanceof GitHubUnavailable,
    (error) => Effect.andThen(Effect.logError(error), Effect.fail(new PostsUnavailable()))
  )

export const PostsFromNotes = Layer.effect(
  Posts,
  Effect.gen(function*() {
    const notes = yield* Notes
    return Posts.of({
      list: Effect.gen(function*() {
        const { read, vault } = yield* notes.snapshot
        const parsed = yield* Effect.forEach(vault.notes, read, { concurrency: CONCURRENT_READS })
        return newestFirst(
          parsed.filter(({ isDraft }) => !isDraft).map(({ date, slug, title }) => ({ date, slug, title }))
        )
      }).pipe(unavailable),
      get: Effect.fnUntraced(function*(slug: string) {
        const { read, vault } = yield* notes.snapshot
        const note = vault.notes.find((note) => note.slug === slug)
        if (note === undefined) return yield* new PostNotFound({ slug })
        const { isDraft, ...post } = yield* read(note)
        if (isDraft) return yield* new PostNotFound({ slug })
        const code = codeBlocksIn(post.document.blocks).map(({ language, value }) =>
          highlight(value, Option.getOrElse(language, () => ""))
        )
        return { ...post, code }
      }, unavailable)
    })
  })
)
