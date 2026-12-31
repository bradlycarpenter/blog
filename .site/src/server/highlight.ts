import { refractor } from "refractor"
import type { CodeToken, TokenKind } from "../domain/blog/Post.ts"

const KINDS: Readonly<Record<string, TokenKind>> = {
  keyword: "keyword",
  operator: "keyword",
  tag: "keyword",
  selector: "keyword",
  atrule: "keyword",
  important: "keyword",
  function: "function",
  "function-variable": "function",
  "attr-name": "function",
  builtin: "type",
  "class-name": "type",
  property: "type",
  parameter: "parameter",
  variable: "parameter",
  string: "string",
  char: "string",
  "template-string": "string",
  "attr-value": "string",
  regex: "string",
  number: "constant",
  boolean: "constant",
  constant: "constant",
  symbol: "constant",
  comment: "dim",
  prolog: "dim",
  doctype: "dim",
  punctuation: "dim"
}

type Nodes = ReturnType<typeof refractor.highlight>["children"]

const flatten = (nodes: Nodes, inherited: TokenKind): ReadonlyArray<CodeToken> =>
  nodes.flatMap((node): ReadonlyArray<CodeToken> => {
    if (node.type === "text") return [{ kind: inherited, text: node.value }]
    if (node.type !== "element") return []
    const { className } = node.properties
    const kind = (Array.isArray(className) ? className : []).map((name) => KINDS[`${name}`]).find((kind) => kind)
    return flatten(node.children as Nodes, kind ?? inherited)
  })

export const highlight = (code: string, language: string): ReadonlyArray<CodeToken> =>
  refractor.registered(language)
    ? flatten(refractor.highlight(code, language).children, "plain").reduce<Array<CodeToken>>((merged, token) => {
      const last = merged.at(-1)
      if (last?.kind === token.kind) merged[merged.length - 1] = { kind: last.kind, text: last.text + token.text }
      else merged.push(token)
      return merged
    }, [])
    : [{ kind: "plain", text: code }]
