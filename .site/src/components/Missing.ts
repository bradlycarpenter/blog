import * as stylex from "@stylexjs/stylex"
import type { Html } from "effect/ui/html"
import { page } from "../styles/shared.ts"
import { UpLink } from "./UpLink.ts"

export const Missing = <Msg,>(h: Html.H<Msg>) =>
  h.div.attrs(stylex.attrs(page.column)).children(UpLink(h), h.p("Nothing here."))
