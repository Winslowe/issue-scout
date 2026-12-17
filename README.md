<div align="center">

# IssueScout

### Find your next open-source contribution.

Discover beginner-friendly GitHub Issues, explore project context, and choose a contribution that fits your interests.

[![Live demo](https://img.shields.io/badge/Live-Demo-238636?style=for-the-badge)](https://issue-scout.samurofps.com)
[![GitHub stars](https://img.shields.io/github/stars/Winslowe/issue-scout?style=flat&logo=github)](https://github.com/Winslowe/issue-scout/stargazers)
[![GitHub issues](https://img.shields.io/github/issues/Winslowe/issue-scout?style=flat&logo=github)](https://github.com/Winslowe/issue-scout/issues)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)

**[Open the live demo](https://issue-scout.samurofps.com) · [Explore features](#features) · [Run locally](#run-locally) · [Maintainer guide](PROJECT_CONTEXT.md)**

</div>

<p align="center">
  <a href="https://issue-scout.samurofps.com">
    <img src="public/issue-scout-home.png" alt="IssueScout homepage showing the GitHub Issue search and filters" width="100%" />
  </a>
</p>

## What is IssueScout?

IssueScout is a bilingual web app for finding public GitHub Issues and making the first step into open source less intimidating. Search across GitHub, narrow results with practical filters, and inspect an Issue's discussion and repository context before deciding whether to contribute.

The interface is available in **English and Turkish**. IssueScout is read-only: it does not ask for a GitHub login and never posts comments, reactions, or pull requests on your behalf.

## Features

- **GitHub Issue discovery** — Search public Issues using GitHub's Search Issues API.
- **Detailed filters** — Narrow by repository, programming language, label, open/closed state, unassigned status, and excluded labels; hide long-inactive Issues.
- **Useful sorting** — Order by recent updates, creation date, comment activity, reactions, or a local best-match score.
- **In-app Issue pages** — Read the original Markdown description, comments, linked pull requests, author profiles, labels, milestones, and activity.
- **Repository context** — See project information and contribution guidance when GitHub makes it available.
- **Similar Issues** — Find related work in the current result set without an extra search request.
- **Personal tools** — Save Issues, keep named searches, and track a per-Issue contribution checklist in your browser.
- **Shareable searches** — Search filters are reflected in the URL so you can share a useful query.
- **Rate-limit resilience** — Queue API requests, retain a small session cache, and explain when cached data may be stale.
- **Responsive and accessible UI** — Keyboard focus styles, a skip link, reduced-motion support, and layouts for small screens.

## Live demo

**[https://issue-scout.samurofps.com](https://issue-scout.samurofps.com)**

The demo is hosted on Pterodactyl. Public GitHub API rate limits apply, so results can be temporarily limited during busy periods.

## Run locally

Requirements: **Node.js 22** and npm.

```sh
git clone https://github.com/Winslowe/issue-scout.git
cd issue-scout
npm ci
npm run dev
```

Create a production build and serve it locally:

```sh
npm run build
npm run preview -- --host 0.0.0.0 --port 4173
```

## Deploy to Pterodactyl

IssueScout can pull its public source from GitHub on each server start. Use a **Node.js 22 Egg**, assign a port, and set its **Startup Command** to:

```sh
if [ -d source/.git ]; then git -C source pull --ff-only; else git clone --depth 1 --branch main https://github.com/Winslowe/issue-scout.git source; fi && cd source && npm ci && npm run build && npm run preview -- --host 0.0.0.0 --port $SERVER_PORT
```

The first start clones the repository; later starts fast-forward `main`, install dependencies, build, and start the preview server. **Restart the Pterodactyl server after pushing changes** to deploy them. The repository is public, so no GitHub token is needed. Allow at least **1 GiB RAM** for installation and builds.

The live hostname is explicitly allowed for Vite Preview in [`vite.config.ts`](vite.config.ts). If you change the public hostname, update `preview.allowedHosts` to that exact hostname, push the change, and restart the server.

## Run with Docker

```sh
docker build -t issue-scout .
docker run --rm -p 8080:8080 -e PORT=8080 issue-scout
```

The image builds the app and serves the production files with Nginx. Set `PORT` to the port assigned by your hosting platform.

## Built with

- React 19 and TypeScript
- Vite
- GitHub REST API
- React Markdown and GitHub Flavored Markdown
- CSS with a dark, GitHub-inspired visual style

## Privacy and API limits

IssueScout reads public GitHub data directly from the browser. No GitHub token or account is required. Saved Issues, saved searches, preferences, and checklist progress are stored in the current browser only. GitHub's unauthenticated API rate limits apply; the app queues requests and may show cached results with a stale-data notice.

## Contributing

Issues and pull requests are welcome. Before opening a pull request, please describe the problem or improvement, keep changes focused, and run:

```sh
npm run lint
npm run build
```
