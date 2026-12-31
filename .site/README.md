# Blog site

Publishes the Obsidian notes in this repository. There is no database: a
Cloudflare Worker reads the notes and images from GitHub and caches the pages.

## Write

`README.md` at the root of the repository is the home page, shown exactly as
written. Link to other notes from it with markdown links or wikilinks:

```md
[Test note](Test%20note.md)
[[Test note]]
```

Every other `.md` file outside a hidden folder is a page, linked or not. All
properties are optional:

```yaml
---
title: Defaults to the file name
description: Shown by search engines
draft: true
---
```

## Run it

```sh
bun install
bun run dev      # http://localhost:5190, no Cloudflare account needed
bun run check
bun run test
```

## Deploy it

The site is served at https://bradcarpenter.dev. Pushing a change in `.site` to `master` deploys through
`.github/workflows/deploy.yml`. Repository secrets:

| Secret | Needed | For |
|---|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | yes | the account to deploy to |
| `CLOUDFLARE_API_TOKEN` | yes | edit access to Workers Scripts, Secrets Store and Account Settings, and to Workers Routes on the `bradcarpenter.dev` zone |
| `CONTENT_TOKEN` | in production | a fine-grained GitHub token with read-only Contents access to this repository. Without one, GitHub limits requests per IP address, and Cloudflare's addresses are shared, so uncached pages answer 503 |
| `WEBHOOK_SECRET` | recommended | publishing a note as soon as it is pushed |

The Worker gets its secrets when it is deployed, so after adding or changing one,
re-run the Deploy workflow from the Actions tab.

For the webhook, add one under the repository's Settings > Webhooks with the
payload URL `https://<site>/api/pushed`, content type `application/json`, the
same secret, and only the push event. Without it, a pushed note shows up after
about five minutes.

## When GitHub is slow or down

- Pages are cached by Cloudflare for up to about five minutes. The commit and file list are looked up at most
  about once a minute, and shared by the whole site.
- If GitHub refuses or fails, the last known commit keeps being served. A page
  nobody has opened before can still answer 503.
- If GitHub refuses `CONTENT_TOKEN`, the Worker tries again without it, which
  works while the repository is public.
- A browser that has to wait sees a loading state. Crawlers get the whole page.
- Every failure is logged as `GitHub unavailable`, with the status and the
  `x-ratelimit-remaining` and `retry-after` headers.
