import type {
  GitHubCommunityProfile,
  GitHubIssue,
  GitHubIssueComment,
  GitHubMilestone,
  GitHubReactions,
  GitHubRepository,
  GitHubSearchResponse,
  GitHubUser,
} from './types'

export function isGitHubUser(value: unknown): value is GitHubUser {
  return (
    isRecord(value) &&
    typeof value.login === 'string' &&
    typeof value.avatar_url === 'string' &&
    value.avatar_url.startsWith('https://avatars.githubusercontent.com/') &&
    typeof value.html_url === 'string' &&
    value.html_url.startsWith('https://github.com/')
  )
}

export function isGitHubMilestone(value: unknown): value is GitHubMilestone {
  return (
    isRecord(value) &&
    typeof value.title === 'string' &&
    typeof value.html_url === 'string' &&
    value.html_url.startsWith('https://github.com/') &&
    (value.due_on === undefined ||
      value.due_on === null ||
      (typeof value.due_on === 'string' && !Number.isNaN(Date.parse(value.due_on))))
  )
}

export function isGitHubIssueComment(value: unknown): value is GitHubIssueComment {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.html_url === 'string' &&
    value.html_url.startsWith('https://github.com/') &&
    (value.user === null ||
      value.user === undefined ||
      isGitHubUser(value.user)) &&
    (typeof value.body === 'string' || value.body === null) &&
    typeof value.created_at === 'string' &&
    !Number.isNaN(Date.parse(value.created_at)) &&
    typeof value.updated_at === 'string' &&
    !Number.isNaN(Date.parse(value.updated_at))
  )
}

export function isGitHubIssueCommentResponse(
  value: unknown,
): value is GitHubIssueComment[] {
  return Array.isArray(value) && value.every(isGitHubIssueComment)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isGitHubReactions(value: unknown): value is GitHubReactions {
  return (
    isRecord(value) &&
    typeof value.total_count === 'number' &&
    Number.isFinite(value.total_count)
  )
}

export function isGitHubIssue(value: unknown): value is GitHubIssue {
  return (
    isRecord(value) &&
    typeof value.title === 'string' &&
    typeof value.html_url === 'string' &&
    value.html_url.startsWith('https://github.com/') &&
    typeof value.repository_url === 'string' &&
    value.repository_url.startsWith('https://api.github.com/repos/') &&
    (value.user === null ||
      value.user === undefined ||
      isGitHubUser(value.user)) &&
    (value.assignees === undefined ||
      (Array.isArray(value.assignees) &&
        value.assignees.every(isGitHubUser))) &&
    (value.milestone === undefined ||
      value.milestone === null ||
      isGitHubMilestone(value.milestone)) &&
    typeof value.number === 'number' &&
    (typeof value.body === 'string' || value.body === null) &&
    typeof value.created_at === 'string' &&
    !Number.isNaN(Date.parse(value.created_at)) &&
    typeof value.updated_at === 'string' &&
    !Number.isNaN(Date.parse(value.updated_at)) &&
    typeof value.comments === 'number' &&
    (value.reactions === undefined || isGitHubReactions(value.reactions)) &&
    (value.state === 'open' || value.state === 'closed') &&
    Array.isArray(value.labels) &&
    value.labels.every(
      (label) =>
        isRecord(label) &&
        typeof label.name === 'string' &&
        (label.color === undefined || typeof label.color === 'string'),
    )
  )
}

export function isGitHubRepository(value: unknown): value is GitHubRepository {
  return (
    isRecord(value) &&
    typeof value.html_url === 'string' &&
    value.html_url.startsWith('https://github.com/') &&
    (typeof value.description === 'string' || value.description === null) &&
    (typeof value.language === 'string' || value.language === null) &&
    typeof value.stargazers_count === 'number' &&
    Number.isFinite(value.stargazers_count) &&
    typeof value.updated_at === 'string' &&
    !Number.isNaN(Date.parse(value.updated_at)) &&
    typeof value.default_branch === 'string'
  )
}

export function isGitHubCommunityProfile(
  value: unknown,
): value is GitHubCommunityProfile {
  return (
    isRecord(value) &&
    (value.files === undefined ||
      value.files === null ||
      isRecord(value.files))
  )
}

export function isGitHubSearchResponse(value: unknown): value is GitHubSearchResponse {
  return (
    isRecord(value) &&
    typeof value.total_count === 'number' &&
    Number.isFinite(value.total_count) &&
    value.total_count >= 0 &&
    Array.isArray(value.items) &&
    value.items.every(isGitHubIssue)
  )
}
