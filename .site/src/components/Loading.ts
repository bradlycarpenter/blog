import * as stylex from "@stylexjs/stylex"
import type { Html } from "effect/ui/html"
import { loading, page } from "../styles/shared.ts"
import { Mark } from "./symbols.ts"
import { UpLink } from "./UpLink.ts"

export const Loading = <Msg,>(h: Html.H<Msg>, { isHome }: { readonly isHome: boolean }) =>
  h.div.attrs(stylex.attrs(page.column)).children(
    !isHome && UpLink(h),
    h.p.attrs(stylex.attrs(loading.line)).attrs({ role: "status", "aria-label": "Loading" }).children(
      Mark(h, "# "),
      h.span.attrs(stylex.attrs(loading.cursor)).attr("aria-hidden", "true")
    )
  )
