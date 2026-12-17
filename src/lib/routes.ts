import { githubResponseCache } from './github-api'
import { isGitHubIssue, isRecord } from './guards'
import { getRepositoryName } from './issues'
import type { GitHubIssue, IssueRoute } from './types'

export function issueMatchesRoute(issue: GitHubIssue, route: IssueRoute) {
  return (
    issue.number === route.number &&
    getRepositoryName(issue.repository_url).toLowerCase() ===
      `${route.owner}/${route.repository}`.toLowerCase()
  )
}

export function findCachedIssueForRoute(route: IssueRoute) {
  for (const [key, cached] of githubResponseCache) {
    if (!key.startsWith('GET:https://api.github.com/search/issues?')) continue

    try {
      const result: unknown = JSON.parse(cached.body)
      if (!isRecord(result) || !Array.isArray(result.items)) continue
      const issue = result.items.find(
        (item): item is GitHubIssue =>
          isGitHubIssue(item) && issueMatchesRoute(item, route),
      )
      if (issue) return issue
    } catch {
      continue
    }
  }
  return null
}

export function hasStaleCachedIssueForRoute(route: IssueRoute) {
  for (const [key, cached] of githubResponseCache) {
    if (!key.startsWith('GET:https://api.github.com/search/issues?')) continue
    if (cached.expiresAt > Date.now()) continue

    try {
      const result: unknown = JSON.parse(cached.body)
      if (
        isRecord(result) &&
        Array.isArray(result.items) &&
        result.items.some(
          (item) => isGitHubIssue(item) && issueMatchesRoute(item, route),
        )
      ) {
        return true
      }
    } catch {
      continue
    }
  }
  return false
}

export function parseIssueHash(hash: string): IssueRoute | null {
  const match = hash.match(/^#\/issue\/([^/]+)\/([^/]+)\/(\d+)$/)
  if (!match) return null

  try {
    const owner = decodeURIComponent(match[1])
    const repository = decodeURIComponent(match[2])
    const number = Number(match[3])

    // Only accept names GitHub itself allows, so a crafted link cannot turn
    // "..", slashes or other characters into a different API path.
    if (
      !gitHubOwnerPattern.test(owner) ||
      !gitHubRepositoryPattern.test(repository) ||
      repository === '.' ||
      repository === '..' ||
      !Number.isSafeInteger(number) ||
      number < 1
    ) {
      return null
    }

    return { owner, repository, number }
  } catch {
    return null
  }
}

export const gitHubOwnerPattern = /^[a-z\d](?:[a-z\d-]{0,38})$/i

export const gitHubRepositoryPattern = /^[\w.-]{1,100}$/
