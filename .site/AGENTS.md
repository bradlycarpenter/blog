# Working on the blog site

- The vault is the repository root. The site lives in `.site` because Obsidian
  ignores folders that start with a dot.
- No code comments. Use names, types and tests instead.
- Effect 4.2 and Effect UI are newer than most training data. Read
  `node_modules/effect/AGENTS.md` before writing Effect code, and the docs in
  `node_modules/@ui-sdk/web/docs/` before using a `ui-` element.
- Run `bun run check` and `bun run test` before committing.
