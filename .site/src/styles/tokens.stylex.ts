import * as stylex from "@stylexjs/stylex"

const DARK = "@media (prefers-color-scheme: dark)"

export const color = stylex.defineVars({
  "--background": { default: "#faf4f2", [DARK]: "#222222" },
  "--text": { default: "#29242a", [DARK]: "#f7f1ff" },
  "--mark": { default: "#e14775", [DARK]: "#fc618d" },
  dim: { default: "#706b6e", [DARK]: "#8b888f" },
  link: { default: "#1c7a92", [DARK]: "#5ad4e6" },
  green: { default: "#269d69", [DARK]: "#7bd88f" },
  orange: { default: "#e16032", [DARK]: "#fd9353" },
  yellow: { default: "#cc7a0a", [DARK]: "#fce566" },
  purple: { default: "#7058be", [DARK]: "#948ae3" }
})

export const font = stylex.defineVars({
  "--mono": "\"JetBrains Mono\", ui-monospace, monospace"
})
