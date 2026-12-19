import { describe, expect, it } from 'vitest'
import { daysAgo, makeIssue, makeUser, now } from '../test/fixtures'
import {
  getContrastRatio,
  getIssueLabelStyle,
  getIssueSignals,
  getLabelColors,
  getLinkedPullRequests,
  getRepositoryName,
  getSimilarIssues,
  sortIssuesByFit,
} from './issues'

describe('getIssueSignals', () => {
  it('flags a fresh beginner Issue without an assignee', () => {
    expect(getIssueSignals(makeIssue(), now)).toEqual(['beginner', 'unassigned'])
  })

  it('flags assigned, help wanted and stale Issues', () => {
    const issue = makeIssue({
      labels: [{ name: 'Help Wanted' }],
      assignees: [makeUser('dev')],
      updated_at: daysAgo(120),
    })
    expect(getIssueSignals(issue, now)).toEqual(['helpWanted', 'assigned', 'stale'])
  })

  it('flags closed Issues and missing labels', () => {
    expect(getIssueSignals(makeIssue({ state: 'closed', labels: [] }), now)).toEqual([
      'closed',
      'noLabels',
    ])
  })
})

describe('sortIssuesByFit', () => {
  const beginner = makeIssue({ number: 1, title: 'beginner' })
  const bug = makeIssue({ number: 2, title: 'bug', labels: [{ name: 'bug' }] })
  const closed = makeIssue({ number: 3, title: 'closed', state: 'closed' })
  const assigned = makeIssue({ number: 4, title: 'assigned', assignees: [makeUser('x')] })

  it('puts beginner Issues first for beginners and closed ones last', () => {
    const sorted = sortIssuesByFit([closed, bug, assigned, beginner], {
      preferredLanguage: '',
      experienceLevel: 'beginner',
    }, now)
    expect(sorted.map((issue) => issue.title)).toEqual(['beginner', 'assigned', 'bug', 'closed'])
  })

  it('prefers bugs for experienced contributors', () => {
    const sorted = sortIssuesByFit([beginner, bug], {
      preferredLanguage: '',
      experienceLevel: 'experienced',
    }, now)
    expect(sorted[0].title).toBe('bug')
  })

  it('does not mutate the input', () => {
    const input = [bug, beginner]
    sortIssuesByFit(input, { preferredLanguage: '', experienceLevel: 'beginner' }, now)
    expect(input).toEqual([bug, beginner])
  })
})

describe('getSimilarIssues', () => {
  it('ranks by shared title words, labels and repository and skips the Issue itself', () => {
    const issue = makeIssue({ number: 1, title: 'Keyboard navigation in dropdown menu' })
    const similar = makeIssue({ number: 2, title: 'Dropdown keyboard focus is lost' })
    const unrelated = makeIssue({
      number: 3,
      title: 'Update license year',
      labels: [],
      repository_url: 'https://api.github.com/repos/other/project',
    })
    const closed = makeIssue({ number: 4, title: 'Keyboard dropdown', state: 'closed' })
    expect(getSimilarIssues(issue, [issue, unrelated, similar, closed])).toEqual([similar])
  })
})

describe('getIssueLabelStyle', () => {
  const rgb = (hex: string) =>
    [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16)) as [number, number, number]

  it('only uses valid 6-digit hex colors', () => {
    expect(getIssueLabelStyle('red; background: url(x)')).toEqual({})
    expect(getIssueLabelStyle('fff')).toEqual({})
    expect(getIssueLabelStyle(undefined)).toEqual({})
  })

  const colors = ['5319e7', '0052cc', '000000', '7057ff', 'd73a4a', 'ffffff', 'fbca04', '0e8a16', 'c2e0c6']
  for (const theme of ['dark', 'light'] as const) {
    it.each(colors)(`keeps label text readable for #%s on the ${theme} theme (WCAG AA)`, (color) => {
      const label = getLabelColors(color, theme)
      expect(getContrastRatio(rgb(label.color), rgb(label.backgroundColor))).toBeGreaterThanOrEqual(4.5)
    })
  }

  it('passes both themes as CSS variables', () => {
    const style = getIssueLabelStyle('7057ff') as Record<string, string>
    expect(style['--label-color']).toBe(getLabelColors('7057ff', 'dark').color)
    expect(style['--label-bg-light']).toBe(getLabelColors('7057ff', 'light').backgroundColor)
  })
})

describe('getRepositoryName', () => {
  it('returns owner/repo from an API URL', () => {
    expect(getRepositoryName('https://api.github.com/repos/acme/widgets')).toBe('acme/widgets')
  })
})

describe('getLinkedPullRequests', () => {
  const event = (number: number, htmlUrl: string, pullRequest = true) => ({
    event: 'cross-referenced',
    source: {
      issue: {
        number,
        title: `PR ${number}`,
        html_url: htmlUrl,
        state: 'open',
        ...(pullRequest ? { pull_request: {} } : {}),
      },
    },
  })

  it('keeps cross-referenced pull requests, deduplicated', () => {
    const result = getLinkedPullRequests([
      event(5, 'https://github.com/acme/widgets/pull/5'),
      event(5, 'https://github.com/acme/widgets/pull/5'),
      { event: 'labeled' },
      event(6, 'https://github.com/acme/widgets/issues/6', false),
    ])
    expect(result).toEqual([
      { number: 5, title: 'PR 5', html_url: 'https://github.com/acme/widgets/pull/5', state: 'open' },
    ])
  })

  it('ignores links that do not point at github.com', () => {
    expect(getLinkedPullRequests([event(7, 'javascript:alert(1)')])).toEqual([])
  })

  it('rejects a non-array response', () => {
    expect(getLinkedPullRequests({ message: 'Not Found' })).toBeNull()
  })
})
