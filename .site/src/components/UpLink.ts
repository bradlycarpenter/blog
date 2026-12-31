import * as stylex from "@stylexjs/stylex"
import type { Html } from "effect/ui/html"
import { AppRoute } from "../routes.ts"
import { page } from "../styles/shared.ts"

export const UpLink = <Msg,>(h: Html.H<Msg>) =>
  h.a.attrs(stylex.attrs(page.up)).attrs({ href: AppRoute.Index.href(), "aria-label": "All posts" }).children("../")
