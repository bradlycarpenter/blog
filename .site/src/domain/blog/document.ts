import { Schema } from "effect"
import type { Markdown } from "effect/ui/html"

export const CalloutAttributes = Schema.Struct({
  kind: Schema.String,
  title: Schema.String,
  fold: Schema.Literals(["none", "open", "closed"])
})
export const BlockIslands = { Callout: CalloutAttributes }
export const InlineIslands = { Mark: Schema.Struct({}) }

export const plainText = (content: ReadonlyArray<Markdown.Inline>): string =>
  content.map((inline) => {
    switch (inline._tag) {
      case "Text":
      case "InlineCode":
        return inline.value
      case "HardBreak":
        return " "
      case "Image":
        return ""
      default:
        return plainText(inline.content)
    }
  }).join("")

export const codeBlocksIn = (blocks: ReadonlyArray<Markdown.Block>): ReadonlyArray<Markdown.CodeBlock> =>
  blocks.flatMap((block): ReadonlyArray<Markdown.CodeBlock> => {
    switch (block._tag) {
      case "CodeBlock":
        return [block]
      case "Blockquote":
      case "Island":
        return codeBlocksIn(block.blocks)
      case "List":
        return block.items.flatMap((item) => codeBlocksIn(item.blocks))
      default:
        return []
    }
  })
