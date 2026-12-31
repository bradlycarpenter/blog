import { Markdown } from "effect/ui/html"
import { describe, expect, it } from "vitest"
import { parseNote, toMarkdown } from "../src/domain/blog/obsidian.ts"
import { findFile, openVault } from "../src/domain/blog/vault.ts"

const file = (path: string) => ({ path, sha: `sha-${path}` })
const vault = openVault([
  ".obsidian/app.json",
  ".site/README.md",
  "README.md",
  "Test note.md",
  "Notes/Café & Co.md",
  "Notes/Test note.md",
  "attachments/My photo.png"
].map(file))
const first = vault.notes.find(({ path }) => path === "Test note.md")
const parse = (source: string) => parseNote(source, first!, vault)
const blocks = (source: string) => Markdown.encodeDocument(parse(source).document).blocks

describe("vault", () => {
  it("publishes notes outside hidden folders under unique slugs", () => {
    expect(vault.notes.map(({ path, slug }) => [path, slug])).toEqual([
      ["README.md", "README"],
      ["Test note.md", "test-note"],
      ["Notes/Café & Co.md", "cafe-co"],
      ["Notes/Test note.md", "notes-test-note"]
    ])
  })

  it("finds files by relative path, vault path, then name", () => {
    expect(findFile(vault.notes, "Notes/a.md", "test note")?.path).toBe("Notes/Test note.md")
    expect(findFile(vault.notes, "a.md", "Test note")?.path).toBe("Test note.md")
    expect(findFile(vault.images, "Notes/a.md", "../attachments/My photo.png")?.path).toBe("attachments/My photo.png")
    expect(findFile(vault.images, "Notes/a.md", "my photo.png")?.path).toBe("attachments/My photo.png")
    expect(findFile(vault.images, "Notes/a.md", "photo.png")).toBeUndefined()
  })
})

describe("properties", () => {
  it("reads title and draft", () => {
    const note = parse("---\ntitle: Hello\ndraft: true\n---\nBody")
    expect(note).toMatchObject({ title: "Hello", isDraft: true })
    expect(note.document.blocks).toHaveLength(1)
  })

  it("falls back to the file name, and survives broken or missing properties", () => {
    expect(parse("Body")).toMatchObject({ title: "Test note", isDraft: false })
    expect(parse("---\n: [\n---\nBody")).toMatchObject({ title: "Test note", isDraft: false })
    expect(parse("---\n---\nBody").document.blocks).toHaveLength(1)
  })
})

describe("syntax", () => {
  it("links notes, headings and aliases, and leaves missing notes as text", () => {
    expect(blocks("[[Café & Co#Our Menu|menu]] [[Nope]] [md](Notes/Caf%C3%A9%20%26%20Co.md) [[#Here]]")).toMatchObject([
      {
        content: [
          { _tag: "Link", url: "/cafe-co#our-menu", content: [{ value: "menu" }] },
          { value: " " },
          { value: "Nope" },
          { value: " " },
          { _tag: "Link", url: "/cafe-co" },
          { value: " " },
          { _tag: "Link", url: "#here" }
        ]
      }
    ])
  })

  it.each([
    ["Test%20note.md", "/test-note"],
    ["./Test%20note.md#A%20part", "/test-note#a-part"],
    ["/Notes/Test%20note.md", "/notes-test-note"],
    ["/cafe-co", "/cafe-co"],
    ["README.md", "/"],
    ["/", "/"],
    ["https://a.b/c", "https://a.b/c"]
  ])("resolves the markdown link %s", (target, url) => {
    expect(blocks(`[x](${target})`)).toMatchObject([{ content: [{ _tag: "Link", url }] }])
  })

  it("points embeds and markdown images at cached media", () => {
    const url = "/media/sha-attachments/My photo.png/attachments/My%20photo.png"
    expect(blocks("![[My photo.png|300]] ![A cat](attachments/My%20photo.png) ![x](https://a.b/c.png)")).toMatchObject([
      {
        content: [
          { _tag: "Image", url, alt: "300" },
          { value: " " },
          { _tag: "Image", url, alt: "A cat" },
          { value: " " },
          { _tag: "Image", url: "https://a.b/c.png" }
        ]
      }
    ])
  })

  it("drops comments and block ids, and marks highlights", () => {
    expect(toMarkdown("a %%hidden\nstill%% b ==lit== ^id1")).toBe("a  b :Mark[lit]")
  })

  it("leaves code alone", () => {
    const code = "`[[a]]` ``==b==``\n\n```md\n[[c]] %%d%%\n```\n\n> ~~~\n> [[e]]\n> ~~~"
    expect(toMarkdown(code)).toBe(code)
    expect(toMarkdown("````\n```\n[[a]]\n```\n````\n[[b]]")).toBe("````\n```\n[[a]]\n```\n````\n[b](<b>)")
  })

  it("turns callouts into islands", () => {
    expect(blocks("> [!tip]- Look *here*\n> Body [[Test note]]\n\n> [!note]\n> Text\n\n> Quote")).toMatchObject([
      {
        _tag: "Island",
        attributes: { kind: "tip", title: "Look here", fold: "closed" },
        blocks: [{ content: [{ value: "Body " }, { url: "/test-note" }] }]
      },
      { _tag: "Island", attributes: { title: "Note", fold: "none" }, blocks: [{ _tag: "Paragraph" }] },
      { _tag: "Blockquote" }
    ])
  })
})
