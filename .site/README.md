# Blog site

Publishes the Obsidian notes in this repository. There is no database: a
Cloudflare Worker reads the notes and images from GitHub and caches the pages.

## Write

Every `.md` file outside a hidden folder is a post, except the root `README.md`.
All properties are optional:

```yaml
---
title: Defaults to the file name
date: 2026-12-31
description: Shown by search engines
draft: true
---
```

Posts are sorted by `date`, newest first.

## Run it

```sh
bun install
bun run dev      # http://localhost:5190, no Cloudflare account needed
bun run check
bun run test
```

## Deploy it

Pushing a change in `.site` to `master` deploys through
`.github/workflows/deploy.yml`. Repository secrets:

| Secret | Needed | For |
|---|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | yes | the account to deploy to |
| `CLOUDFLARE_API_TOKEN` | yes | edit access to Workers Scripts, Secrets Store and Account Settings |
| `CONTENT_TOKEN` | recommended | a fine-grained GitHub token with read-only Contents access to this repository, for a higher rate limit |
| `WEBHOOK_SECRET` | recommended | publishing a note as soon as it is pushed |

For the webhook, add one under the repository's Settings > Webhooks with the
payload URL `https://<site>/api/pushed`, content type `application/json`, the
same secret, and only the push event. Without it, a pushed note shows up after
about five minutes.
