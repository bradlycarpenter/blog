import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import * as Effect from "effect/Effect"
import * as Redacted from "effect/Redacted"

const isLocal = process.env.LOCAL_STATE === "1"

export const Website = Cloudflare.Website.EffectUI("Website", {
  name: "blog",
  domain: isLocal ? null : "bradcarpenter.dev",
  cache: { enabled: true },
  env: {
    CONTENT_REPOSITORY: "bradlycarpenter/blog",
    CONTENT_BRANCH: "master",
    CONTENT_TOKEN: Redacted.make(process.env.CONTENT_TOKEN ?? ""),
    WEBHOOK_SECRET: Redacted.make(process.env.WEBHOOK_SECRET ?? "")
  },
  assets: { htmlHandling: "none" },
  dev: { port: 5190, strictPort: true }
})

export type WebsiteEnv = Cloudflare.InferEnv<typeof Website>

export default Alchemy.Stack(
  "Blog",
  {
    providers: Cloudflare.providers(),
    state: isLocal ? Alchemy.localState() : Cloudflare.state({ workerName: "blog-state" })
  },
  Effect.gen(function*() {
    const website = yield* Website
    return { url: website.url }
  })
)
