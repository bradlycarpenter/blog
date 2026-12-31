import * as stylex from "@stylexjs/stylex"
import type { Html } from "effect/ui/html"
import { row, symbol } from "../styles/shared.ts"

export const Mark = <Msg,>(h: Html.H<Msg>, text: string) =>
  h.span.attrs(stylex.attrs(symbol.mark)).attr("aria-hidden", "true").children(text)

export const Dim = <Msg,>(h: Html.H<Msg>, text: string) =>
  h.span.attrs(stylex.attrs(symbol.dim)).attr("aria-hidden", "true").children(text)

export const RowMarker = <Msg,>(h: Html.H<Msg>, text: string) =>
  h.span.attrs(stylex.attrs(row.marker, symbol.mark)).attr("aria-hidden", "true").children(text)
