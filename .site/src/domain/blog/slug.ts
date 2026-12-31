export const HOME_SLUG = "README"

export const slugify = (text: string): string =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")

export const isSlug = (text: string): boolean => text !== "" && slugify(text) === text
