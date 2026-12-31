import * as stylex from "@stylexjs/stylex"
import { color } from "./tokens.stylex.ts"

const PHONE = "@media (max-width: 600px)"
const BLOCK_GAP = 26

export const page = stylex.create({
  root: {
    boxSizing: "content-box",
    maxWidth: 640,
    marginInline: "auto",
    paddingBlock: { default: 112, [PHONE]: 48 },
    paddingInline: { default: 24, [PHONE]: 20 }
  },
  column: { display: "flex", flexDirection: "column", gap: BLOCK_GAP, overflowWrap: "anywhere" },
  up: { alignSelf: "flex-start", marginBlock: -8, paddingBlock: 8, color: { default: color.dim, ":hover": color["--mark"] } }
})

const appear = stylex.keyframes({ from: { opacity: 0 } })
const blink = stylex.keyframes({ "50%": { opacity: 0 } })

export const loading = stylex.create({
  line: { animationName: appear, animationDuration: "1ms", animationDelay: "150ms", animationFillMode: "backwards" },
  cursor: {
    display: "inline-block",
    width: "1ch",
    height: "1.2em",
    verticalAlign: "text-bottom",
    backgroundColor: color.dim,
    animationName: { default: blink, "@media (prefers-reduced-motion: reduce)": "none" },
    animationDuration: "1s",
    animationTimingFunction: "steps(1)",
    animationIterationCount: "infinite"
  }
})

export const symbol = stylex.create({
  mark: { color: color["--mark"] },
  dim: { color: color.dim }
})

export const row = stylex.create({
  root: { display: "flex", gap: "1ch" },
  marker: { flex: "none", whiteSpace: "pre" },
  body: { flex: 1, minWidth: 0 },
  quote: { display: "flex", flex: 1, flexDirection: "column", gap: BLOCK_GAP, minWidth: 0 }
})

export const list = stylex.create({
  bullets: { "--marker": "\"-\"" },
  ordered: (before: number) => ({ "--marker": "counter(item) \".\"", counterReset: `item ${before}` }),
  item: {
    counterIncrement: "item",
    "::before": { content: "var(--marker) / \"\"", flex: "none", color: color["--mark"] }
  }
})

export const prose = stylex.create({
  paragraph: { whiteSpace: "pre-line" },
  link: { color: { default: color.link, ":hover": color["--mark"] } },
  image: { display: "flex", flexDirection: "column", gap: 8, whiteSpace: "normal" },
  picture: { display: "block", width: "100%", height: "auto" },
  sizedPicture: { display: "block", maxWidth: "100%", height: "auto" },
  code: { overflowX: "auto", overflowWrap: "normal", whiteSpace: "pre", tabSize: 2 },
  fence: { display: "block", color: color.dim, userSelect: "none" },
  highlighted: { color: color.yellow },
  tableScroll: { overflowX: "auto", overflowWrap: "normal" },
  table: { borderCollapse: "collapse" },
  cell: {
    padding: 0,
    paddingInlineEnd: "1ch",
    textAlign: "start",
    verticalAlign: "top",
    "::before": { content: "\"| \" / \"\"", color: color.dim }
  },
  end: { textAlign: "end" },
  center: { textAlign: "center" }
})

export const callout = stylex.create({
  trigger: { display: "block", width: "100%", textAlign: "start" },
  panel: { display: "flex", flexDirection: "column", gap: BLOCK_GAP },
  root: { display: "block" }
})

export const token = stylex.create({
  plain: {},
  dim: { color: color.dim },
  keyword: { color: color["--mark"] },
  function: { color: color.green },
  type: { color: color.link },
  parameter: { color: color.orange },
  string: { color: color.yellow },
  constant: { color: color.purple }
})
