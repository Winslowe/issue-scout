<div align="center">

# 🧭 IssueScout

### Find your next open-source contribution.

Discover beginner-friendly GitHub Issues, explore project context, and pick a contribution that fits your skills.

[![Live demo](https://img.shields.io/badge/Live-Demo-238636?style=for-the-badge)](https://issue-scout.samurofps.com)
[![GitHub stars](https://img.shields.io/github/stars/Winslowe/issue-scout?style=flat&logo=github)](https://github.com/Winslowe/issue-scout/stargazers)
[![GitHub issues](https://img.shields.io/github/issues/Winslowe/issue-scout?style=flat&logo=github)](https://github.com/Winslowe/issue-scout/issues)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)

**[Live demo](https://issue-scout.samurofps.com) · [Features](#-features) · [Quick start](#-quick-start) · [Troubleshooting](#-troubleshooting) · [Türkçe kurulum](#-türkçe-kurulum)**

</div>

<p align="center">
  <a href="https://issue-scout.samurofps.com">
    <img src="public/issue-scout-home.png" alt="IssueScout homepage with the Issue search, grouped filters, and the first search results" width="100%" />
  </a>
</p>

## 👋 What is IssueScout?

IssueScout is a web app that makes the first step into open source less intimidating. Search public GitHub Issues, narrow them down with practical filters, and read an Issue's discussion and repository context before you decide to work on it.

- 🌍 Available in **English and Turkish**.
- 🔒 **Read-only and login-free**: no GitHub account or token needed, and nothing is ever posted on your behalf.
- 💾 Your saved Issues, searches, and checklists stay **in your own browser**.

## ✨ Features

| | Feature | What it does |
| --- | --- | --- |
| 🔍 | **Issue search** | Searches all public GitHub Issues through the GitHub Search API. |
| 🎯 | **Grouped filters** | Repository, language, label, state, unassigned only, excluded labels, and hiding Issues inactive for 90+ days. |
| ⚡ | **Quick filters** | One-click chips for `good first issue`, `help wanted`, `bug`, `documentation`, and `enhancement`. |
| 🧭 | **Smart sorting** | Recently updated, newest, most commented, most reactions, or a local *best match* score based on your experience level. |
| 📄 | **Issue pages** | Markdown description, comments, linked pull requests, labels, milestone, assignees, and activity summary. |
| 📦 | **Repository context** | Project description, stars, activity, and links to the README and contribution guide. |
| 🧩 | **Similar Issues** | Related Issues from the current results, without extra API requests. |
| ⭐ | **Personal tools** | Save Issues, keep up to 10 named searches, and tick off a per-Issue contribution checklist. |
| 🔗 | **Shareable links** | Applied filters live in the URL, so you can share a search. |
| ⏳ | **Rate-limit friendly** | Requests are queued and cached; you get a clear notice when GitHub's limit is reached or data may be stale. |
| 🔑 | **Optional GitHub token** | Add your own token to raise the limits from 60 to 5,000 requests an hour. It is only sent to `api.github.com`. |
| 🌗 | **Light and dark theme** | Follows your system setting; the ☀️/🌙 button switches it and remembers your choice. |
| 📱 | **Installable app** | Add it to your phone or desktop like an app. It opens without a connection and shows your saved Issues. |
| 🚀 | **Fast first load** | The Issue page code loads separately, in the background, so the home page starts quickly. |
| ♿ | **Accessible & responsive** | Keyboard focus follows navigation, colors meet WCAG AA contrast in both themes, motion respects *reduce motion*, and layouts adapt to phones. |

## 🚀 Quick start

You only need **Node.js 22 or newer** (npm comes with it). No API key, no database, no configuration.

```sh
git clone https://github.com/Winslowe/issue-scout.git
cd issue-scout
npm ci
npm run dev
```

Then open **http://localhost:5173** in your browser. That's it. 🎉

### Step by step

<details>
<summary><b>New to Node.js or Git? Follow these steps.</b></summary>

1. **Install Node.js 22+** from [nodejs.org](https://nodejs.org/) (choose the LTS version), then check it in a terminal:

   ```sh
   node -v   # should print v22.x or newer
   npm -v
   ```

2. **Install Git** from [git-scm.com](https://git-scm.com/downloads) if `git --version` does not work.

3. **Download the project:**

   ```sh
   git clone https://github.com/Winslowe/issue-scout.git
   cd issue-scout
   ```

   No Git? Click **Code → Download ZIP** on GitHub, extract it, and open a terminal in the extracted folder.

4. **Install dependencies** (only needed once, or after pulling changes):

   ```sh
   npm ci
   ```

5. **Start the app:**

   ```sh
   npm run dev
   ```

   Open the `Local:` address shown in the terminal, usually **http://localhost:5173**. Press `Ctrl + C` to stop the server.

</details>

### Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the development server with hot reload at `http://localhost:5173`. |
| `npm run build` | Type-checks and creates an optimized production build in `dist/`. |
| `npm run preview` | Serves the production build locally at `http://localhost:4173`. |
| `npm run lint` | Runs the linter (oxlint). |
| `npm test` | Runs the unit and component tests (Vitest). Use `npm run test:watch` while developing. |

## 🐳 Run with Docker

```sh
docker build -t issue-scout .
docker run --rm -p 8080:8080 -e PORT=8080 issue-scout
```

Open **http://localhost:8080**. The image builds the app and serves it with Nginx; set `PORT` to whatever port your host expects. With Docker Compose: `docker compose up --build`.

## ☁️ Deploy to Pterodactyl

<details>
<summary><b>Show the Pterodactyl setup</b></summary>

IssueScout can pull its public source from GitHub on every server start. Use a **Node.js 22 Egg**, assign a port, and set the **Startup Command** to:

```sh
if [ -d source/.git ]; then git -C source pull --ff-only; else git clone --depth 1 --branch main https://github.com/Winslowe/issue-scout.git source; fi && cd source && npm ci && npm run build && npm run preview -- --host 0.0.0.0 --port $SERVER_PORT
```

- The first start clones the repository; later starts fast-forward `main`, install, build, and serve.
- **Restart the server after pushing changes**; a push alone does not redeploy.
- No GitHub token is needed because the repository is public. Allow at least **1 GiB RAM** for installs and builds.
- The live hostname is allowed in `preview.allowedHosts` in [`vite.config.ts`](vite.config.ts). If you use a different hostname, add it there.

</details>

## 🛠 Troubleshooting

| Problem | Fix |
| --- | --- |
| `npm ci` fails with an engine or syntax error | Your Node.js is too old. Install Node.js 22+ and run `node -v` to confirm. |
| `npm ci` says the lockfile is missing | Make sure you are inside the `issue-scout` folder (`cd issue-scout`). |
| Port 5173 is already in use | Vite picks the next free port automatically; use the address shown in the terminal. |
| "GitHub API request limit reached" | GitHub allows about 10 searches per minute without a login. Wait for the countdown shown in the app. |
| `Blocked request. This host is not allowed` on `npm run preview` | Add your hostname to `preview.allowedHosts` in `vite.config.ts`. |

## 🗂 Project structure

```text
issue-scout/
├─ public/              # Static files: icons, app manifest, service worker, theme script, preview images
├─ src/
│  ├─ App.tsx           # App state, search, routing and page layout
│  ├─ components/       # UI pieces: SearchHero, FiltersSidebar, IssueCard, IssueDetail, TokenSettings…
│  ├─ lib/              # Logic without UI: GitHub API client and cache, token, filters and URL,
│  │                    # routes, Markdown, storage, translations, type guards
│  ├─ test/             # Test setup and fixtures (tests sit next to the code as *.test.ts)
│  ├─ App.css           # Component styles and responsive layouts
│  ├─ index.css         # Theme tokens and global styles
│  └─ main.tsx          # React entry point
├─ index.html           # Page title and meta tags
├─ vite.config.ts       # Vite, Vitest and security headers (CSP)
├─ .github/workflows/   # CI: lint, test, build and audit on every push
├─ Dockerfile           # Production image with Nginx
└─ PROJECT_CONTEXT.md   # Maintainer and deployment notes
```

## 🔐 Privacy and API limits

IssueScout reads public GitHub data directly from your browser. Nothing is sent to a separate server, and no GitHub token is needed. Saved Issues, saved searches, preferences, language choice, and checklist progress are stored only in your browser's local storage. Without a token GitHub's unauthenticated limits apply (about 10 searches per minute and 60 other requests per hour), so the app queues and caches requests and tells you when results may be out of date.

To make the hourly quota last, the app saves requests where it can:

- Search results are reused for 2 minutes.
- Public repository details are kept in local storage for a day and shared across tabs.
- An Issue opened from the results is not downloaded again.
- Only the first 100 timeline events are checked for linked Pull Requests; older history loads on request.
- When fewer than 10 requests are left, the repository and linked-work sections wait for a click, so the Issue and its comments come first.

The installable app uses a service worker that caches only IssueScout's own files (the page, scripts, styles and icons), so it can open offline. GitHub API responses and your token never pass through it.

If you add your own token with the 🔑 button, it stays in this tab only (or in this browser if you tick *Remember on this device*) and is attached only to requests for `api.github.com`. A fine-grained token with read-only access to public repositories is enough. If GitHub rejects it, the app removes it automatically. A strict Content Security Policy lets the page talk only to `api.github.com` and load images only from GitHub avatars, and Issue text is rendered without raw HTML.

## 🤝 Contributing

Issues and pull requests are welcome! Please describe the problem or improvement, keep changes focused, and make sure these pass before opening a pull request:

```sh
npm run lint
npm test
npm run build
```

The same checks run automatically on GitHub Actions for every push and pull request.

Maintainer and deployment details are in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

## 👥 Contributors

| | Contributor | Role |
|:-:|---|---|
| <img src="https://github.com/Winslowe.png" width="48" alt="Winslowe"> | [**Winslowe**](https://github.com/Winslowe) | Creator and maintainer |
| <img src="https://github.com/claude.png" width="48" alt="Claude"> | [**Claude**](https://github.com/claude) | AI pair programmer: filter redesign, bug fixes, and docs |

## 🇹🇷 Türkçe kurulum

<details>
<summary><b>Kurulum adımlarını Türkçe göster</b></summary>

IssueScout, GitHub’daki açık Issue’ları aramanı, filtrelemeni ve sana uygun ilk katkıyı bulmanı sağlayan bir web uygulamasıdır. Giriş yapman ya da token oluşturman gerekmez.

1. [nodejs.org](https://nodejs.org/) adresinden **Node.js 22 veya üstünü** (LTS) kur. Terminalde `node -v` yazınca `v22` veya daha yeni bir sürüm görmelisin.
2. Projeyi indir:

   ```sh
   git clone https://github.com/Winslowe/issue-scout.git
   cd issue-scout
   ```

   Git yoksa GitHub’da **Code → Download ZIP** ile indirip klasörü aç.
3. Bağımlılıkları kur (bir kez yeterli):

   ```sh
   npm ci
   ```

4. Uygulamayı başlat:

   ```sh
   npm run dev
   ```

5. Tarayıcıda **http://localhost:5173** adresini aç. Sağ üstteki **TR / EN** düğmesiyle dili değiştirebilirsin. Durdurmak için terminalde `Ctrl + C`.

Docker ile çalıştırmak istersen: `docker build -t issue-scout .` ve ardından `docker run --rm -p 8080:8080 issue-scout`, sonra **http://localhost:8080**.

</details>
