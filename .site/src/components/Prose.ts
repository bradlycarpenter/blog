import * as stylex from "@stylexjs/stylex"
import { Option } from "effect"
import { type Html, Markdown } from "effect/ui/html"
import { BlockIslands, InlineIslands, plainText } from "../domain/blog/document.ts"
import type { Post } from "../domain/blog/Post.ts"
import { slugify } from "../domain/blog/slug.ts"
import { callout, list, prose, row, token } from "../styles/shared.ts"
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "./elements.ts"
import { Dim, Mark, RowMarker } from "./symbols.ts"

const IMAGE_SIZE = /^(?:(.*)\|)?(\d+)(?:x(\d+))?$/

const readImage = (alt: string) => {
  const [, label = "", width, height] = alt.match(IMAGE_SIZE) ?? [undefined, alt]
  return { label, width, height }
}

const fileName = (url: string): string => {
  const name = url.slice(url.lastIndexOf("/") + 1)
  return url.startsWith("/media/") ? decodeURIComponent(name) : name
}

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const
const ALIGNMENTS = { None: null, Left: null, Center: prose.center, Right: prose.end } as const

export const Prose = <Msg,>(h: Html.H<Msg>, { code, document }: Pick<Post, "code" | "document">) =>
  Markdown.viewBlocks(h, document, {
    views: {
      Heading: (h, { content: inlines, level }, content) =>
        h[HEADINGS[level - 1]!].attr("id", slugify(plainText(inlines))).children(Mark(h, `${"#".repeat(level)} `), ...content),
      Paragraph: (h, _, content) => h.p.attrs(stylex.attrs(prose.paragraph)).children(...content),
      Emphasis: (h, _, content) => h.em.children(Dim(h, "*"), ...content, Dim(h, "*")),
      Strong: (h, _, content) => h.strong.children(Dim(h, "**"), ...content, Dim(h, "**")),
      Strikethrough: (h, _, content) => h.del.children(...content),
      InlineCode: (h, { value }) => h.code.children(Dim(h, "`"), value, Dim(h, "`")),
      Link: (h, { url }, content) =>
        h.span.children(
          Dim(h, "[["),
          h.a.attrs(stylex.attrs(prose.link)).attr("href", url).children(...content),
          Dim(h, "]]")
        ),
      Image: (h, image) => {
        const { height, label, width } = readImage(image.alt)
        return h.span.attrs(stylex.attrs(prose.image)).children(
          Dim(h, `![[${fileName(image.url)}]]`),
          h.img.attrs(stylex.attrs(width === undefined ? prose.picture : prose.sizedPicture)).attrs({
            src: image.url,
            alt: label,
            title: Option.getOrUndefined(image.title),
            width,
            height,
            loading: "lazy",
            decoding: "async"
          })
        )
      },
      CodeBlock: (h, { language, value }, index) =>
        h.pre.attrs(stylex.attrs(prose.code)).attr("tabindex", "0").children(
          h.span.attrs(stylex.attrs(prose.fence)).attr("aria-hidden", "true")
            .children(`\`\`\`${Option.getOrElse(language, () => "")}`),
          h.code.children(
            ...(code[index] ?? [{ kind: "plain" as const, text: value }]).map(({ kind, text }) =>
              kind === "plain" ? text : h.span.attrs(stylex.attrs(token[kind])).children(text)
            )
          ),
          h.span.attrs(stylex.attrs(prose.fence)).attr("aria-hidden", "true").children("```")
        ),
      List: (h, { isOrdered, startNumber }, items) =>
        (isOrdered
          ? h.ol.attrs(stylex.attrs(list.ordered(Option.getOrElse(startNumber, () => 1) - 1)))
          : h.ul.attrs(stylex.attrs(list.bullets))).children(...items),
      ListItem: (h, { checked }, blocks) =>
        h.li.attrs(stylex.attrs(row.root, list.item)).children(
          Option.isSome(checked) && h.span.attrs(stylex.attrs(row.marker)).children(checked.value ? "[x]" : "[ ]"),
          h.div.attrs(stylex.attrs(row.body)).children(...blocks)
        ),
      Blockquote: (h, _, blocks) =>
        h.blockquote.attrs(stylex.attrs(row.root)).children(
          RowMarker(h, ">"),
          h.div.attrs(stylex.attrs(row.quote)).children(...blocks)
        ),
      ThematicBreak: (h) => h.div.attr("role", "separator").children(Dim(h, "---")),
      Table: (h, _, header, rows) =>
        h.div.attrs(stylex.attrs(prose.tableScroll)).children(
          h.table.attrs(stylex.attrs(prose.table)).children(h.thead(header), h.tbody(...rows))
        ),
      TableCell: (h, _, content, alignment, isHeader) =>
        (isHeader ? h.th.attr("scope", "col") : h.td).attrs(stylex.attrs(prose.cell, ALIGNMENTS[alignment])).children(...content)
    },
    islands: Markdown.islandsFor(BlockIslands, {
      Callout: (h, { fold, kind, title }, content) => {
        const heading = (sign: string) => [Dim(h, `[!${kind}]${sign} `), title]
        return h.aside.attrs(stylex.attrs(row.root)).children(
          RowMarker(h, ">"),
          fold === "none"
            ? h.div.attrs(stylex.attrs(row.body)).children(h.p.children(...heading("")), ...content)
            : Collapsible(h).attrs(stylex.attrs(callout.root, row.body))
              .attr("default-open", fold === "open" ? "" : undefined).children(
                CollapsibleTrigger(h).children(
                  h.button.attrs(stylex.attrs(callout.trigger))
                    .attrs({ type: "button", "aria-expanded": `${fold === "open"}` })
                    .children(...heading(fold === "open" ? "+" : "-"))
                ),
                CollapsiblePanel(h).attrs({
                  "hidden-until-found": "",
                  hidden: fold === "open" ? undefined : "until-found"
                }).children(h.div.attrs(stylex.attrs(callout.panel)).children(...content))
              )
        )
      }
    }),
    inlineIslands: Markdown.islandsFor(InlineIslands, {
      Mark: (h, _, content) => h.mark.attrs(stylex.attrs(prose.highlighted)).children(Dim(h, "=="), ...content, Dim(h, "=="))
    })
  })
