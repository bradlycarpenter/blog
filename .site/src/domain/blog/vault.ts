import { SITE_NAME } from "../../site.ts"
import { HOME_SLUG, slugify } from "./slug.ts"

export interface VaultFile {
  readonly path: string
  readonly sha: string
}

export interface Note extends VaultFile {
  readonly slug: string
  readonly name: string
}

export interface Vault {
  readonly notes: ReadonlyArray<Note>
  readonly images: ReadonlyArray<VaultFile>
}

const HOME = "readme.md"
const IMAGE = /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i
const NOTE = /\.md$/i

const basename = (path: string): string => path.slice(path.lastIndexOf("/") + 1)
const isHidden = (path: string): boolean => path.split("/").some((segment) => segment.startsWith("."))

export const openVault = (files: ReadonlyArray<VaultFile>): Vault => {
  const visible = files.filter(({ path }) => !isHidden(path))
  const taken = new Set<string>()
  const notes = visible
    .filter(({ path }) => NOTE.test(path))
    .toSorted((a, b) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path))
    .flatMap(({ path, sha }): ReadonlyArray<Note> => {
      if (path.toLowerCase() === HOME) return [{ path, sha, slug: HOME_SLUG, name: SITE_NAME }]
      const withoutExtension = path.replace(NOTE, "")
      const name = basename(withoutExtension)
      const slug = [slugify(name), slugify(withoutExtension)].find((slug) => slug !== "" && !taken.has(slug))
      if (slug === undefined) return []
      taken.add(slug)
      return [{ path, sha, slug, name }]
    })
  return { notes, images: visible.filter(({ path }) => IMAGE.test(path)) }
}

const joinPath = (from: string, target: string): string => {
  const parts = from.split("/").slice(0, -1)
  for (const segment of target.split("/")) {
    if (segment === "..") parts.pop()
    else if (segment !== "." && segment !== "") parts.push(segment)
  }
  return parts.join("/")
}

export const findFile = <File extends VaultFile>(
  files: ReadonlyArray<File>,
  from: string,
  target: string
): File | undefined => {
  const wanted = target.toLowerCase().replace(/^\//, "")
  const matches = (path: string) => (file: File) => {
    const candidate = file.path.toLowerCase()
    return candidate === path || candidate === `${path}.md`
  }
  return files.find(matches(joinPath(from.toLowerCase(), wanted))) ??
    files.find(matches(wanted)) ??
    files.find((file) => {
      const candidate = `/${file.path.toLowerCase()}`
      return candidate.endsWith(`/${wanted}`) || candidate.endsWith(`/${wanted}.md`)
    })
}
