# IssueScout workspace instructions

Before making project changes, read [`PROJECT_CONTEXT.md`](../PROJECT_CONTEXT.md) for the product, architecture, deployment, and troubleshooting context.

- Keep the product name **IssueScout**. The app is bilingual (English/Turkish) and read-only.
- The public repository is `Winslowe/issue-scout`, and its deployment branch is `main`.
- Production runs on a Pterodactyl Node.js 22 Egg. Its Startup Command clones or fast-forwards the repository into `source/`, runs `npm ci`, builds with `npm run build`, and serves Vite Preview on `$SERVER_PORT`.
- The live hostname is `issue-scout.samurofps.com`. It must remain in Vite's exact `preview.allowedHosts` list.
- A push to `main` is deployed when the Pterodactyl server is restarted; do not imply that pushes deploy immediately.
- Keep secrets, GitHub tokens, and Cloudflare credentials out of the repository.
- Run `npm run lint`, `npm test`, and `npm run build` after code changes, and add or update tests in `src/**/*.test.ts(x)` for changed logic. Keep UI-free logic in `src/lib/` and UI in `src/components/`. Update `README.md` and `PROJECT_CONTEXT.md` when product or deployment behavior changes.
