# Petit Peuple: project rules

## Commit and push without asking

Once a piece of work is finished and checked, commit it and push it to `main` straight away, without asking for confirmation first.

- "Checked" means `npx tsc --noEmit`, `pnpm test` and `pnpm build` all pass.
- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:` for something new, `fix:` for a correction, `docs:`, `test:`, `ci:`, `chore:` otherwise. A push with a `feat:` or `fix:` commit publishes a new release (the Windows installer) through semantic-release.
- After pushing, follow the release pipeline to its end and report the result, failures included.
- This covers ordinary commits only. Force-pushes, history rewrites and anything else destructive still need an explicit request.

## README

Keep `README.md` clean, easy to read and visual: short, in French, built around screenshots and small tables, with the download link at the top. Rules, measured figures, sources and architecture go in `docs/REFERENCE.md`, not in the README. When a feature changes what the player sees, update the matching screenshot in `docs/`.

## Checks

- `pnpm test` runs the whole suite (about a minute); `pnpm pacing` and `pnpm pacing:long` measure the game's rhythm.
- `pnpm bench` compares LLMs on the same islands (`BENCH_URL`, `BENCH_MODELS`): every request is a real call, so it is never part of the checks.
- `server/*.ts` is run by plain `node` (type stripping): no syntax that needs a real compile step.
- The game has no runtime dependencies; icons are regenerated with `pnpm icons`.
