# IssueScout — Maintainer Context

This document is the durable project handoff for future contributors and coding sessions. Keep it aligned with the actual deployment and repository whenever those change.

## Project identity

- **Name:** IssueScout
- **Repository:** <https://github.com/Winslowe/issue-scout>
- **Default branch:** `main`
- **Live demo:** <https://issue-scout.samurofps.com>
- **Purpose:** Help people discover public GitHub Issues and find an approachable open-source contribution.
- **Languages:** English and Turkish.

Use **IssueScout** consistently in the UI, page title, repository, and documentation. Keep the product name the same in both UI languages.

## Product behavior

- The frontend searches GitHub's public Issues API directly from the browser.
- No GitHub login, token, backend, or database is required. Users may optionally add their own GitHub token (🔑 in the top bar) to raise the API limits; see the security model.
- Issue detail pages are read-only. The app does not post comments, reactions, or pull requests.
- Search filters can be shared in the URL. Saved Issues, named searches, preferences, and contribution checklist state are stored in the user's browser.
- Browser storage keys retain their original prefix for backwards compatibility. Changing them requires a migration to preserve existing saved data.
- The app includes Issue search and filtering, fit-based sorting, Issue details and comments, linked pull requests, repository context, related Issues, saved searches, rate-limit handling, and responsive/accessibility support.
- The UI language follows the browser on the first visit (Turkish for `tr*`, otherwise English) and the user's TR/EN choice is stored afterwards.
- Unauthenticated GitHub API limits still apply. GitHub tracks the `search` quota (about 10/minute) and the `core` quota (60/hour) separately, and the app does too: reaching one does not block requests that use the other. Requests are queued and successful GET responses are cached in memory/session storage (search 2 min, timeline 5 min, others 30 s). Repository details and community profiles are cached for 24 h in localStorage (`katki-pusulasi:api-cache-long`, shared across tabs, only `GET:https://api.github.com/` keys are restored). The timeline loads one page automatically; more pages load on request. When no token is set and ≤10 core requests remain, `RepositoryContext` and `LinkedWork` wait for a click (`isCoreQuotaLow`). Conditional requests (ETag) were tested and still count against the unauthenticated quota, so they are not used; stale cached data must be identified as potentially out of date, and the notice clears after the next successful request.
- Linked pull requests read the first timeline page (100 events). If the `Link` header has a next page, the card says the history was only partly checked and offers a button that reads one more page per click.
- Theme: dark by default, light via `:root[data-theme='light']` in `src/index.css`, which only overrides CSS variables. Use variables, not raw colors, in `App.css` so both themes keep working. `public/theme-init.js` (a plain script, outside the bundle, allowed by `script-src 'self'`) applies the stored choice (`katki-pusulasi:theme`) or the system setting before the first paint; `src/lib/theme.ts` and `ThemeToggle` handle switching. Label colors are computed for both themes and passed as CSS variables.
- `IssueDetail` (with the Markdown renderer) is a lazy chunk loaded with `React.lazy`; `App.tsx` preloads it when the browser is idle. `DetailSkeleton` is the loading view for both the chunk and the Issue request.
- PWA: `public/manifest.webmanifest`, icons in `public/` and `public/sw.js`, registered in `src/main.tsx` in production builds only. The worker caches only same-origin files: the page network-first, `/assets/` cache-first (including lazy chunks found in the entry script), and drops assets of older releases. It never handles `api.github.com`, avatars or the token. Bump `cacheName` in `sw.js` if its caching rules change.
- `public/og-image.png` (1200×630) is the link preview image used by the Open Graph and Twitter tags in `index.html`. Regenerate it if the branding changes.
- Saved Issues keep only a short excerpt, so opening one always refreshes it from GitHub.
- The URL only carries non-default filters; `language` and `label` are always written because an empty value differs from their defaults.

## Technology and important files

- React 19, TypeScript, Vite, Vitest, and npm.
- `src/App.tsx`: app state, search, hash routing, the detail data loading, and the page layout.
- `src/components/`: UI pieces (`SearchHero`, `FiltersSidebar`, `IssueCard`, `IssueDetail`, `DetailSkeleton`, `IssueComments`, `LinkedWork`, `RepositoryContext`, `TokenSettings`, `ThemeToggle`, `GuideSection`, `BackToTop`).
- `src/lib/`: logic without UI. `github-api.ts` (request queue, cache, rate limits, auth header), `github-token.ts` (optional token storage), `theme.ts` (light/dark theme), `filters.ts` (URL ↔ filters, search query), `routes.ts` (hash routes), `markdown.ts`, `issues.ts` (signals, sorting, similar Issues, label colors), `storage.ts`, `guards.ts` (runtime type checks), `format.ts`, `i18n.ts` (all TR/EN copy), `types.ts`.
- `src/**/*.test.ts(x)` and `src/test/`: Vitest tests, setup, and fixtures.
- `src/App.css` and `src/index.css`: theme variables (dark and light), responsive layouts, and interaction styling.
- `index.html`: document title, favicon, manifest, theme script, SEO description, and Open Graph/Twitter tags.
- `vite.config.ts`: Vite configuration, including the production Preview hostname allowlist and the security headers (see below).
- `package.json` and `package-lock.json`: dependency manifest and reproducible npm install. Keep them synchronized.
- `README.md`: public English project overview, live link, screenshot, features, and run/deploy instructions.
- `public/issue-scout-home.png`: README homepage screenshot (1440×1900, English UI). Regenerate it after visible homepage changes.
- `public/favicon.svg`: IssueScout brand icon.
- `Dockerfile`, `docker-compose.yml`, `nginx.conf`, and `docker-entrypoint.sh`: optional Docker/Nginx deployment.

## Security model

- **Content Security Policy.** Scripts and styles may only load from the site itself. Images may come from the site, `data:` URLs and `avatars.githubusercontent.com`. Network requests may only go to the site and `api.github.com`. Framing is denied.
- **Where the policy is set.** It is defined in `vite.config.ts` and sent as headers by `vite preview`, which is what Pterodactyl runs. The same policy is copied into `nginx.conf` for Docker, and injected into the built `index.html` as a `<meta>` fallback. The meta tag is build-only because the dev server needs inline scripts. If you add a new external host (images, API, fonts), update both `vite.config.ts` and `nginx.conf`, or the browser will block it.
- **Response validation.** GitHub API responses and stored data pass runtime type guards. Rendered links must start with `https://github.com/`, and avatars must come from `https://avatars.githubusercontent.com/`.
- **Markdown rendering.** Issue and comment Markdown is rendered without raw HTML. Images are replaced by their alt text. Links are resolved against `github.com`, and only `http(s)`/`mailto` links are kept. Links open with `rel="noopener noreferrer nofollow ugc"`.
- **Hash routes.** `#/issue/owner/repo/number` routes only accept valid GitHub owner/repository names and a positive Issue number, so a crafted link cannot reach other API paths.
- **URL parameters.** Filter values from the URL are length-limited, like the matching inputs.
- **Optional GitHub token.** Only well-formed tokens (`ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, `github_pat_`) are accepted. The token lives in sessionStorage by default (gone when the tab closes), or in localStorage if the user ticks *Remember on this device*. `withGitHubAuth` attaches it only to requests whose origin is exactly `https://api.github.com`. On a 401 the token is removed and the request is retried without it. Changing the token resets the stored rate limits. The CSP above is what keeps other scripts from reading the token, so do not loosen `script-src`.
- **Timeline pagination.** The next-page URL from the `Link` header is only followed if its origin is `https://api.github.com`.

## Tests and CI

- `npm test` runs Vitest (jsdom). Unit tests cover filters/URL, hash routes, Markdown link filtering and excerpts, Issue signals/sorting/label contrast, type guards, the API client (cache, rate limits, token header, 401 retry, pagination) and token storage. `src/App.test.tsx` renders the app with a mocked `fetch` and checks search, quick filters, the token panel, Issue navigation and focus.
- `.github/workflows/ci.yml` runs lint, tests, build and `npm audit` on every push to `main` and every pull request.
- Before pushing: `npm run lint`, `npm test`, `npm run build`. For visible changes, also smoke-test in a browser at desktop and phone widths.

## Pterodactyl deployment

The live app runs on Pterodactyl with a **Node.js 22 Egg**. The public source is cloned into `source/` so existing files in the server root do not conflict. The Startup Command is:

```sh
if [ -d source/.git ]; then git -C source pull --ff-only; else git clone --depth 1 --branch main https://github.com/Winslowe/issue-scout.git source; fi && cd source && npm ci && npm run build && npm run preview -- --host 0.0.0.0 --port $SERVER_PORT
```

Operational requirements:

1. Assign an allocation to the Pterodactyl server; `$SERVER_PORT` must be the assigned port.
2. Keep the GitHub repository public so cloning needs no token.
3. Keep `package-lock.json` in the repository; `npm ci` exits with `EUSAGE` when it is missing.
4. Allow at least 1 GiB RAM for dependency installation and production builds.
5. After pushing code to `main`, **restart the Pterodactyl server**. The Startup Command fetches updates at startup; a push alone does not deploy immediately.

## Cloudflare and the live hostname

The public hostname is `issue-scout.samurofps.com`. `vite.config.ts` allows this exact hostname in `preview.allowedHosts`; this fixes Vite's `Blocked request. This host is not allowed` response without allowing arbitrary hosts.

If the hostname changes, update the exact allowlist entry, run the checks, push to `main`, and restart Pterodactyl. Cloudflare DNS/proxy or Tunnel configuration must route requests to the Pterodactyl allocation. Keep Tunnel tokens and other credentials out of Git; `.env` files are ignored.

## Common deployment failures

- **Vite says the host is not allowed:** verify the hostname exactly matches `preview.allowedHosts`, then push and restart the server.
- **`npm ci` reports no lockfile:** confirm the process has entered `source/` and that the latest `main` contains `package-lock.json`.
- **Old version still appears after a push:** restart the Pterodactyl server so it runs `git pull`.
- **Preview is unreachable:** confirm the app binds `0.0.0.0`, `$SERVER_PORT` matches the allocation, and Cloudflare's origin route reaches that port.
- **Build exits for memory:** increase the container limit to at least 1 GiB.
- **Server creation returns a Pterodactyl 500/Wings error:** this is a panel/node provisioning issue, not an IssueScout startup or React error; inspect the node's Wings logs and request ID.
- **GitHub results are temporarily unavailable:** check the GitHub API rate-limit message; unauthenticated requests are limited.

## Working agreement

- Keep changes focused and preserve the bilingual, read-only product behavior.
- Do not add credentials or GitHub tokens to frontend code or the repository.
- Update this document and `README.md` when deployment commands, hostnames, repository details, or architecture change.
- Run:

```sh
npm run lint
npm run build
```
