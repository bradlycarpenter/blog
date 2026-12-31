declare const BUILD_ID: string

declare module "cloudflare:workers" {
  export const env: import("../alchemy.run.ts").WebsiteEnv
  export const cache: {
    readonly purge: (options: { readonly tags: ReadonlyArray<string> }) => Promise<{ readonly success: boolean }>
  }
}
