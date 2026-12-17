import { type CSSProperties } from 'react'
import { isRecord } from './guards'
import type { Copy } from './i18n'
import type {
  GitHubIssue,
  GitHubPullRequestSummary,
  IssueSignal,
  UserPreferences,
} from './types'

export const staleIssueThreshold = 90 * 24 * 60 * 60 * 1000

export const labelEmoji: Record<string, string> = {
  'good first issue': '🌱',
  'help wanted': '🙋',
  bug: '🐛',
  documentation: '📝',
  enhancement: '✨',
}

export function getLinkedPullRequests(value: unknown): GitHubPullRequestSummary[] | null {
  if (!Array.isArray(value)) return null

  const pullRequests = new Map<number, GitHubPullRequestSummary>()
  value.forEach((event) => {
    if (!isRecord(event) || event.event !== 'cross-referenced') return
    if (!isRecord(event.source) || !isRecord(event.source.issue)) return

    const sourceIssue = event.source.issue
    if (
      !isRecord(sourceIssue.pull_request) ||
      typeof sourceIssue.number !== 'number' ||
      typeof sourceIssue.title !== 'string' ||
      typeof sourceIssue.html_url !== 'string' ||
      !sourceIssue.html_url.startsWith('https://github.com/') ||
      (sourceIssue.state !== 'open' && sourceIssue.state !== 'closed')
    ) {
      return
    }

    pullRequests.set(sourceIssue.number, {
      number: sourceIssue.number,
      title: sourceIssue.title,
      html_url: sourceIssue.html_url,
      state: sourceIssue.state,
    })
  })

  return [...pullRequests.values()]
}

export function getIssueSignals(issue: GitHubIssue, now: number): IssueSignal[] {
  const signals: IssueSignal[] = []
  const labelNames = new Set(
    issue.labels.map((item) => item.name.toLowerCase()),
  )

  if (issue.state === 'closed') {
    signals.push('closed')
  } else {
    if (labelNames.has('good first issue')) signals.push('beginner')
    if (labelNames.has('help wanted')) signals.push('helpWanted')
    signals.push(issue.assignees?.length ? 'assigned' : 'unassigned')
  }
  if (!issue.labels.length) signals.push('noLabels')

  const updatedAt = Date.parse(issue.updated_at)
  if (now - updatedAt >= staleIssueThreshold) signals.push('stale')

  return signals
}

export function getIssueSignalLabel(signal: IssueSignal, t: Copy) {
  const labelsBySignal: Record<IssueSignal, string> = {
    beginner: t.signalBeginner,
    helpWanted: t.signalHelpWanted,
    unassigned: t.signalUnassigned,
    assigned: t.signalAssigned,
    stale: t.signalStale,
    closed: t.signalClosed,
    noLabels: t.signalNoLabels,
  }
  return labelsBySignal[signal]
}

export const signalEmoji: Record<IssueSignal, string> = {
  beginner: '🌱',
  helpWanted: '🙋',
  unassigned: '✅',
  assigned: '👤',
  stale: '💤',
  closed: '🔒',
  noLabels: '🏷️',
}

export function sortIssuesByFit(
  issues: GitHubIssue[],
  preferences: UserPreferences,
  now: number,
) {
  return [...issues].sort(
    (left, right) =>
      getRecommendationScore(right, preferences, now) -
        getRecommendationScore(left, preferences, now) ||
      Date.parse(right.updated_at) - Date.parse(left.updated_at),
  )
}

export function getRecommendationScore(
  issue: GitHubIssue,
  preferences: UserPreferences,
  now: number,
) {
  if (issue.state === 'closed') return -1000

  const labelNames = new Set(
    issue.labels.map((item) => item.name.toLowerCase()),
  )
  let score = 0

  if (
    labelNames.has('good first issue') &&
    preferences.experienceLevel !== 'experienced'
  ) {
    score += preferences.experienceLevel === 'beginner' ? 5 : 3
  }
  if (
    labelNames.has('help wanted') &&
    preferences.experienceLevel !== 'experienced'
  ) {
    score += 2
  }
  if (
    preferences.experienceLevel === 'experienced' &&
    (labelNames.has('bug') || labelNames.has('enhancement'))
  ) {
    score += 3
  }
  if (!issue.assignees?.length) score += 1
  else score -= 2
  if (issue.comments > 0) score += 1
  if (now - Date.parse(issue.updated_at) >= staleIssueThreshold) score -= 4

  return score
}

export function getSimilarIssues(
  issue: GitHubIssue,
  candidates: GitHubIssue[],
): GitHubIssue[] {
  const stopWords = new Set([
    'and',
    'are',
    'for',
    'from',
    'have',
    'into',
    'issue',
    'that',
    'the',
    'this',
    'with',
    'bir',
    'ile',
    'icin',
    'için',
    've',
  ])
  const titleWords = new Set(
    issue.title
      .toLocaleLowerCase()
      .split(/[^a-z0-9çğıöşü]+/)
      .filter((word) => word.length > 2 && !stopWords.has(word)),
  )
  const issueLabels = new Set(issue.labels.map((item) => item.name.toLowerCase()))
  const issueRepository = getRepositoryName(issue.repository_url).toLowerCase()
  const uniqueCandidates = new Map(
    candidates.map((candidate) => [candidate.html_url, candidate]),
  )

  return [...uniqueCandidates.values()]
    .filter(
      (candidate) =>
        candidate.html_url !== issue.html_url && candidate.state === 'open',
    )
    .map((candidate) => {
      const candidateWords = new Set(
        candidate.title
          .toLocaleLowerCase()
          .split(/[^a-z0-9çğıöşü]+/)
          .filter((word) => word.length > 2 && !stopWords.has(word)),
      )
      const sharedWords = [...titleWords].filter((word) =>
        candidateWords.has(word),
      ).length
      const sharedLabels = candidate.labels.filter((item) =>
        issueLabels.has(item.name.toLowerCase()),
      ).length
      const sameRepository =
        getRepositoryName(candidate.repository_url).toLowerCase() ===
        issueRepository
      const score =
        sharedWords * 3 +
        Math.min(sharedLabels, 3) * 2 +
        (sameRepository ? 2 : 0)
      return { issue: candidate, score }
    })
    .filter((candidate) => candidate.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        Date.parse(right.issue.updated_at) - Date.parse(left.issue.updated_at),
    )
    .slice(0, 5)
    .map((candidate) => candidate.issue)
}

type Rgb = [number, number, number]

const parseHex = (hex: string): Rgb => [
  parseInt(hex.slice(0, 2), 16),
  parseInt(hex.slice(2, 4), 16),
  parseInt(hex.slice(4, 6), 16),
]
const mix = (from: Rgb, to: Rgb, amount: number): Rgb =>
  from.map((channel, index) => Math.round(channel + (to[index] - channel) * amount)) as Rgb
const toHex = (rgb: Rgb) => `#${rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`

function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function getContrastRatio(first: Rgb, second: Rgb) {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (light + 0.05) / (dark + 0.05)
}

const white: Rgb = [255, 255, 255]
const cardSurface = parseHex('161b22')
const borderColor = parseHex('30363d')

// Label colors are chosen by each repository, so dark ones (deep purple,
// navy, black) would be unreadable on the dark card. Keep the hue but lighten
// the text until it meets the WCAG AA contrast ratio of 4.5:1.
export function getIssueLabelStyle(color?: string): CSSProperties {
  if (!color || !/^[\da-f]{6}$/i.test(color)) return {}

  const labelColor = parseHex(color)
  const background = mix(cardSurface, labelColor, 0.16)
  let text = mix(labelColor, white, 0.22)
  for (let step = 0; step < 12 && getContrastRatio(text, background) < 4.6; step++) {
    text = mix(text, white, 0.15)
  }

  return {
    borderColor: toHex(mix(borderColor, labelColor, 0.45)),
    color: toHex(text),
    backgroundColor: toHex(background),
  }
}

export function getRepositoryName(repositoryUrl: string) {
  return repositoryUrl.split('/').filter(Boolean).slice(-2).join('/')
}
