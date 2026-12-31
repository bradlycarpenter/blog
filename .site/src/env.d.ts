declare const BUILD_ID: string

declare module "cloudflare:workers" {
  type ByTags = (options: { readonly tags: ReadonlyArray<string> }) => Promise<{ readonly success: boolean }>
  export const env: import("../alchemy.run.ts").WebsiteEnv
  export const cache: { readonly purge: ByTags; readonly invalidate: ByTags }
  export const exports: { readonly default?: { readonly fetch: (request: Request) => Promise<Response> } } | undefined
}
