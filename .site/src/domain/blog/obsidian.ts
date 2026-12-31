import { Option, Result, Schema } from "effect"
import { Yaml } from "effect/encoding"
import { type Markdown, MarkdownParser } from "effect/ui/html"
import { InlineIslands, plainText } from "./document.ts"
import type { Post } from "./Post.ts"
import { HOME_SLUG, slugify } from "./slug.ts"
import { findFile, type Note, type Vault } from "./vault.ts"

export interface ParsedNote extends Omit<Post, "code"> {
  readonly isDraft: boolean
}

const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)??---[ \t]*(?:\r?\n|$)/

const Properties = Schema.Record(Schema.String, Schema.Unknown)
const decodeProperties = Schema.decodeUnknownOption(Properties)

const readProperties = (yaml: string): Readonly<Record<string, unknown>> =>
  Option.getOrElse(Option.flatMap(Result.getSuccess(Yaml.parse(yaml)), decodeProperties), () => ({}))

const readText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : typeof value === "number" ? `${value}` : null

const encodeTarget = (target: string): string => target.split("/").map(encodeURIComponent).join("/")

const wikiLink = (inner: string): string => {
  const [target = "", ...label] = inner.split("|")
  const [path = "", ...headings] = target.split("#")
  const heading = headings.at(-1)
  const text = label.join("|") || [path, ...headings].filter((part) => part !== "").join(" > ")
  const anchor = heading === undefined || heading.startsWith("^") ? "" : `#${encodeURIComponent(heading)}`
  return `[${text.trim()}](<${encodeTarget(path.trim())}${anchor}>)`
}

const wikiEmbed = (inner: string): string => {
  const [target = "", ...options] = inner.split("|")
  const path = target.trim()
  return /\.[a-z0-9]+$/i.test(path) && !/\.md$/i.test(path)
    ? `![${options.join("|")}](<${encodeTarget(path)}>)`
    : wikiLink(inner)
}

const OBSIDIAN_SYNTAX =
  /(?<code>(?<ticks>`+)(?!`)[\s\S]*?(?<!`)\k<ticks>(?!`))|%%[\s\S]*?%%|!\[\[(?<embed>[^\]\n]+)\]\]|\[\[(?<link>[^\]\n]+)\]\]|==(?=\S)(?<mark>[^\n]*?\S)==|(?<block>[ \t]\^[a-zA-Z0-9-]+)(?=\r?$)/gm

const translate = (prose: string): string =>
  prose.replace(OBSIDIAN_SYNTAX, (...match) => {
    const { block, code, embed, link, mark } = match.at(-1) as Record<string, string | undefined>
    if (code !== undefined) return code
    if (embed !== undefined) return wikiEmbed(embed)
    if (link !== undefined) return wikiLink(link)
    if (mark !== undefined) return `:Mark[${translate(mark)}]`
    if (block !== undefined) return ""
    return ""
  })

const FENCE = /^(?:[ \t]|>|[-*+][ \t]|\d+[.)][ \t])*(`{3,}|~{3,})/

export const toMarkdown = (source: string): string => {
  const chunks: Array<{ readonly isCode: boolean; readonly lines: Array<string> }> = [{ isCode: false, lines: [] }]
  let fence: string | undefined
  for (const line of source.split("\n")) {
    const marker = line.match(FENCE)?.[1]
    if (fence === undefined && marker !== undefined) {
      fence = marker
      chunks.push({ isCode: true, lines: [line] })
    } else if (fence !== undefined && marker?.startsWith(fence) && line.trimEnd().endsWith(marker)) {
      fence = undefined
      chunks.at(-1)!.lines.push(line)
      chunks.push({ isCode: false, lines: [] })
    } else {
      chunks.at(-1)!.lines.push(line)
    }
  }
  return chunks.filter(({ lines }) => lines.length > 0)
    .map(({ isCode, lines }) => isCode ? lines.join("\n") : translate(lines.join("\n")))
    .join("\n")
}

const isExternal = (url: string): boolean => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)

const decode = (url: string): string => {
  try {
    return decodeURIComponent(url)
  } catch {
    return url
  }
}

const findNote = (from: Note, vault: Vault, target: string): Note | undefined =>
  target === "/"
    ? vault.notes.find(({ slug }) => slug === HOME_SLUG)
    : findFile(vault.notes, from.path, target) ?? vault.notes.find(({ slug }) => `/${slug}` === target)

const notePath = ({ slug }: Note): string => slug === HOME_SLUG ? "/" : `/${encodeURIComponent(slug)}`

const resolveInlines = (
  content: ReadonlyArray<Markdown.Inline>,
  note: Note,
  vault: Vault
): ReadonlyArray<Markdown.Inline> =>
  content.flatMap((inline): ReadonlyArray<Markdown.Inline> => {
    switch (inline._tag) {
      case "Text":
      case "InlineCode":
      case "HardBreak":
        return [inline]
      case "Image": {
        if (isExternal(inline.url)) return [inline]
        const image = findFile(vault.images, note.path, decode(inline.url))
        return image === undefined
          ? inline.alt === "" ? [] : [{ _tag: "Text", value: inline.alt }]
          : [{ ...inline, url: `/media/${image.sha}/${encodeTarget(image.path)}` }]
      }
      case "Link": {
        const resolved = resolveInlines(inline.content, note, vault)
        if (isExternal(inline.url)) return [{ ...inline, content: resolved }]
        const [path = "", heading] = inline.url.split("#")
        const anchor = heading === undefined ? "" : `#${slugify(decode(heading))}`
        if (path === "") return [{ ...inline, url: anchor, content: resolved }]
        const target = findNote(note, vault, decode(path))
        return target === undefined
          ? resolved
          : [{ ...inline, url: `${notePath(target)}${anchor}`, content: resolved }]
      }
      default:
        return [{ ...inline, content: resolveInlines(inline.content, note, vault) }]
    }
  })

const splitAtLineEnd = (
  content: ReadonlyArray<Markdown.Inline>
): readonly [ReadonlyArray<Markdown.Inline>, ReadonlyArray<Markdown.Inline>] => {
  const at = content.findIndex((inline) =>
    inline._tag === "HardBreak" || inline._tag === "Text" && inline.value.includes("\n")
  )
  const end = content[at]
  if (end === undefined) return [content, []]
  if (end._tag !== "Text") return [content.slice(0, at), content.slice(at + 1)]
  const lineEnd = end.value.indexOf("\n")
  return [
    [...content.slice(0, at), { _tag: "Text", value: end.value.slice(0, lineEnd) }],
    [{ _tag: "Text", value: end.value.slice(lineEnd + 1) }, ...content.slice(at + 1)]
  ]
}

const CALLOUT = /^\[!([\w-]+)[^\]]*\]([+-]?)[ \t]*/
const FOLDS = { "": "none", "+": "open", "-": "closed" } as const

const toCallout = (blocks: ReadonlyArray<Markdown.Block>): Markdown.Island | undefined => {
  const [first, ...rest] = blocks
  if (first?._tag !== "Paragraph") return undefined
  const [heading, body] = splitAtLineEnd(first.content)
  const text = plainText(heading)
  const match = text.match(CALLOUT)
  if (match === null) return undefined
  const kind = match[1]!.toLowerCase()
  return {
    _tag: "Island",
    name: "Callout",
    attributes: {
      kind,
      title: text.slice(match[0].length).trim() || kind[0]!.toUpperCase() + kind.slice(1),
      fold: FOLDS[match[2] as keyof typeof FOLDS]
    },
    blocks: plainText(body) === "" ? rest : [{ _tag: "Paragraph", content: body }, ...rest]
  }
}

const resolveBlocks = (
  blocks: ReadonlyArray<Markdown.Block>,
  note: Note,
  vault: Vault
): ReadonlyArray<Markdown.Block> => {
  const inlines = (content: ReadonlyArray<Markdown.Inline>) => resolveInlines(content, note, vault)
  const nested = (blocks: ReadonlyArray<Markdown.Block>) => resolveBlocks(blocks, note, vault)
  const row = (row: Markdown.TableRow): Markdown.TableRow => ({
    ...row,
    cells: row.cells.map((cell) => ({ ...cell, content: inlines(cell.content) }))
  })
  return blocks.map((block): Markdown.Block => {
    switch (block._tag) {
      case "Heading":
      case "Paragraph":
        return { ...block, content: inlines(block.content) }
      case "Blockquote": {
        const resolved = nested(block.blocks)
        return toCallout(resolved) ?? { ...block, blocks: resolved }
      }
      case "Island":
        return { ...block, blocks: nested(block.blocks) }
      case "List": {
        const [first, ...rest] = block.items
        const item = (item: Markdown.ListItem): Markdown.ListItem => ({ ...item, blocks: nested(item.blocks) })
        return { ...block, items: [item(first), ...rest.map(item)] }
      }
      case "Table":
        return { ...block, headerRow: row(block.headerRow), bodyRows: block.bodyRows.map(row) }
      default:
        return block
    }
  })
}

export const parseNote = (source: string, note: Note, vault: Vault): ParsedNote => {
  const frontmatter = source.match(FRONTMATTER)
  const properties = readProperties(frontmatter?.[1] ?? "")
  const { document } = MarkdownParser.parseMarkdownLenient(
    toMarkdown(source.slice(frontmatter?.[0].length ?? 0)),
    { islands: {}, inlineIslands: InlineIslands }
  )
  return {
    slug: note.slug,
    title: readText(properties.title) ?? note.name,
    description: readText(properties.description),
    isDraft: properties.draft === true || properties.publish === false,
    document: { blocks: resolveBlocks(document.blocks, note, vault) }
  }
}
