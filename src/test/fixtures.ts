import type { GitHubIssue, GitHubUser } from '../lib/types'

export const now = Date.parse('2026-06-01T12:00:00Z')
export const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString()

export function makeUser(login = 'octocat'): GitHubUser {
  return {
    login,
    avatar_url: `https://avatars.githubusercontent.com/u/1?v=4`,
    html_url: `https://github.com/${login}`,
  }
}

export function makeIssue(overrides: Partial<GitHubIssue> = {}): GitHubIssue {
  const number = overrides.number ?? 1
  return {
    title: 'Improve keyboard navigation',
    html_url: `https://github.com/acme/widgets/issues/${number}`,
    repository_url: 'https://api.github.com/repos/acme/widgets',
    user: makeUser(),
    assignees: [],
    milestone: null,
    number,
    body: 'Some **description** of the problem.',
    created_at: daysAgo(10),
    updated_at: daysAgo(2),
    comments: 0,
    state: 'open',
    labels: [{ name: 'good first issue', color: '7057ff' }],
    ...overrides,
  }
}

export function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json', ...init.headers },
    ...init,
  })
}
