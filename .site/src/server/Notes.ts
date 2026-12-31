import { Clock, Context, Effect, Layer, Option } from "effect"
import { Posts } from "../blog/services/Posts.ts"
import { codeBlocksIn } from "../domain/blog/document.ts"
import { parseNote, type ParsedNote } from "../domain/blog/obsidian.ts"
import { PostNotFound, PostsUnavailable } from "../domain/blog/Post.ts"
import { HOME_SLUG, isSlug } from "../domain/blog/slug.ts"
import { type Note, openVault, type Vault } from "../domain/blog/vault.ts"
import { Content, type Contents } from "./Content.ts"
import { GitHubUnavailable, logUnavailable } from "./GitHub.ts"
import { highlight } from "./highlight.ts"

const FRESH_MILLIS = 2_000
const RETRY_MILLIS = 30_000

export interface Snapshot {
  readonly commit: string
  readonly vault: Vault
  readonly read: (note: Note) => Effect.Effect<ParsedNote, GitHubUnavailable>
}

export class Notes extends Context.Service<Notes, {
  readonly snapshot: Effect.Effect<Snapshot, GitHubUnavailable>
}>()("blog/Notes") {
  static readonly layer = Layer.effect(
    Notes,
    Effect.gen(function*() {
      const content = yield* Content
      let latest: { readonly snapshot: Snapshot; readonly freshUntil: number } | undefined

      const open = ({ commit, files }: Contents): Snapshot => {
        const vault = openVault(files)
        const parsed = new Map<string, ParsedNote>()
        return {
          commit,
          vault,
          read: Effect.fnUntraced(function*(note: Note) {
            const known = parsed.get(note.path)
            if (known !== undefined) return known
            const result = parseNote(yield* content.source(commit, note), note, vault)
            parsed.set(note.path, result)
            return result
          })
        }
      }

      const refresh = Effect.gen(function*() {
        const contents = yield* content.latest
        const now = yield* Clock.currentTimeMillis
        const snapshot = latest?.snapshot.commit === contents.commit ? latest.snapshot : open(contents)
        latest = { snapshot, freshUntil: now + FRESH_MILLIS }
        return snapshot
      })

      const keepLastKnown = Effect.fnUntraced(function*(error: GitHubUnavailable) {
        if (latest === undefined) return yield* error
        yield* logUnavailable(error)
        latest = { ...latest, freshUntil: (yield* Clock.currentTimeMillis) + RETRY_MILLIS }
        return latest.snapshot
      })

      return Notes.of({
        snapshot: Effect.gen(function*() {
          const now = yield* Clock.currentTimeMillis
          if (latest !== undefined && now < latest.freshUntil) return latest.snapshot
          return yield* Effect.catch(refresh, keepLastKnown)
        })
      })
    })
  )
}

const unavailable = <A, E>(effect: Effect.Effect<A, E | GitHubUnavailable>) =>
  Effect.catchIf(
    effect,
    (error): error is GitHubUnavailable => error instanceof GitHubUnavailable,
    (error) => Effect.andThen(logUnavailable(error), Effect.fail(new PostsUnavailable()))
  )

export const PostsFromNotes = Layer.effect(
  Posts,
  Effect.gen(function*() {
    const notes = yield* Notes
    return Posts.of({
      get: Effect.fnUntraced(function*(slug: string) {
        if (slug !== HOME_SLUG && !isSlug(slug)) return yield* new PostNotFound({ slug })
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
