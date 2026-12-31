import * as stylex from "@stylexjs/stylex"
import type { Html } from "effect/ui/html"
import { page } from "../styles/shared.ts"
import { UpLink } from "./UpLink.ts"

export const Failed = <Msg,>(h: Html.H<Msg>, { isHome }: { readonly isHome: boolean }) =>
  h.div.attrs(stylex.attrs(page.column)).children(
    !isHome && UpLink(h),
    h.p.attr("role", "alert").children("GitHub can’t be reached right now. Try again in a minute.")
  )
