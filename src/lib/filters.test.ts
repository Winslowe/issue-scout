import { describe, expect, it } from 'vitest'
import {
  areFiltersEqual,
  buildGitHubQuery,
  countActiveFilters,
  initialFilters,
  readFiltersFromUrl,
  writeFiltersToUrl,
} from './filters'
import type { IssueFilters } from './types'

const filters = (overrides: Partial<IssueFilters> = {}): IssueFilters => ({
  ...initialFilters,
  ...overrides,
})

describe('readFiltersFromUrl', () => {
  it('uses defaults and the preferred language when the URL is empty', () => {
    expect(readFiltersFromUrl('TypeScript')).toEqual(
      filters({ language: 'TypeScript' }),
    )
  })

  it('reads every supported parameter', () => {
    window.history.replaceState(
      null,
      '',
      '/?q=parser&repo=acme/widgets&language=Go&label=bug&unassigned=1&hide-stale=1&exclude-labels=wontfix&state=closed&sort=fit&order=asc',
    )
    expect(readFiltersFromUrl('Rust')).toEqual({
      query: 'parser',
      repository: 'acme/widgets',
      language: 'Go',
      label: 'bug',
      unassignedOnly: true,
      hideStale: true,
      excludeLabels: 'wontfix',
      state: 'closed',
      sort: 'fit',
      order: 'asc',
    })
  })

  it('keeps an explicitly empty language and label', () => {
    window.history.replaceState(null, '', '/?language=&label=')
    const result = readFiltersFromUrl('Rust')
    expect(result.language).toBe('')
    expect(result.label).toBe('')
  })

  it('falls back to defaults for unknown enum values', () => {
    window.history.replaceState(null, '', '/?state=deleted&sort=random&order=up')
    const result = readFiltersFromUrl()
    expect(result.state).toBe('open')
    expect(result.sort).toBe('updated')
    expect(result.order).toBe('desc')
  })

  it('limits the length of values taken from the URL', () => {
    window.history.replaceState(null, '', `/?q=${'a'.repeat(5000)}&repo=${'b'.repeat(500)}`)
    const result = readFiltersFromUrl()
    expect(result.query).toHaveLength(200)
    expect(result.repository).toHaveLength(140)
  })
})

describe('writeFiltersToUrl', () => {
  it('only writes non-default values, plus language and label', () => {
    writeFiltersToUrl(filters())
    expect(window.location.search).toBe('?language=&label=good+first+issue')
  })

  it('round-trips through readFiltersFromUrl', () => {
    const original = filters({
      query: 'docs',
      repository: 'acme/widgets',
      language: 'Python',
      label: '',
      unassignedOnly: true,
      excludeLabels: 'duplicate',
      state: 'all',
      sort: 'comments',
      order: 'asc',
    })
    writeFiltersToUrl(original)
    expect(readFiltersFromUrl('Rust')).toEqual(original)
  })

  it('keeps the hash route', () => {
    window.history.replaceState(null, '', '/#/issue/acme/widgets/1')
    writeFiltersToUrl(filters())
    expect(window.location.hash).toBe('#/issue/acme/widgets/1')
  })
})

describe('countActiveFilters', () => {
  it('counts the default label as one active filter', () => {
    expect(countActiveFilters(filters())).toBe(1)
  })

  it('counts each narrowing filter', () => {
    expect(
      countActiveFilters(
        filters({
          repository: 'acme/widgets',
          language: 'Go',
          label: '',
          unassignedOnly: true,
          hideStale: true,
          excludeLabels: ' ',
          state: 'closed',
        }),
      ),
    ).toBe(5)
  })
})

describe('areFiltersEqual', () => {
  it('ignores surrounding whitespace', () => {
    expect(areFiltersEqual(filters({ query: ' docs ' }), filters({ query: 'docs' }))).toBe(true)
  })

  it('ignores order when sorting by best match', () => {
    expect(
      areFiltersEqual(filters({ sort: 'fit', order: 'asc' }), filters({ sort: 'fit' })),
    ).toBe(true)
    expect(areFiltersEqual(filters({ order: 'asc' }), filters())).toBe(false)
  })
})

describe('buildGitHubQuery', () => {
  it('builds the default query', () => {
    expect(buildGitHubQuery(filters())).toBe('is:issue is:open label:"good first issue"')
  })

  it('omits the state for "all" and adds every qualifier', () => {
    expect(
      buildGitHubQuery(
        filters({
          query: 'parser',
          state: 'all',
          unassignedOnly: true,
          repository: 'acme/widgets',
          language: 'Go',
          label: 'bug',
          excludeLabels: 'wontfix, duplicate ,',
        }),
      ),
    ).toBe(
      'parser is:issue no:assignee repo:acme/widgets language:Go label:"bug" -label:"wontfix" -label:"duplicate"',
    )
  })

  it('escapes quotes and backslashes in labels', () => {
    expect(buildGitHubQuery(filters({ label: 'say "hi" \\o/' }))).toContain(
      'label:"say \\"hi\\" \\\\o/"',
    )
  })

  it('limits stale Issues with an updated date 90 days back', () => {
    expect(buildGitHubQuery(filters({ hideStale: true }))).toMatch(
      /updated:>\d{4}-\d{2}-\d{2}/,
    )
  })
})
