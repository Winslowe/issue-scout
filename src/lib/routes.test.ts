import { describe, expect, it } from 'vitest'
import { makeIssue } from '../test/fixtures'
import { issueMatchesRoute, parseIssueHash } from './routes'

describe('parseIssueHash', () => {
  it('parses a valid Issue route', () => {
    expect(parseIssueHash('#/issue/vitejs/vite/1')).toEqual({
      owner: 'vitejs',
      repository: 'vite',
      number: 1,
    })
  })

  it('accepts dots, dashes and underscores in repository names', () => {
    expect(parseIssueHash('#/issue/my-org/my.repo_name/42')?.repository).toBe(
      'my.repo_name',
    )
  })

  it.each([
    ['', 'empty hash'],
    ['#/issue/vitejs/vite', 'missing number'],
    ['#/issue/vitejs/vite/0', 'zero'],
    ['#/issue/vitejs/vite/1/extra', 'extra segment'],
    ['#/issue/../vite/1', 'dot-dot owner'],
    ['#/issue/vitejs/../1', 'dot-dot repository'],
    ['#/issue/vitejs/./1', 'dot repository'],
    ['#/issue/..%2F..%2Fusers/x/1', 'encoded slashes'],
    ['#/issue/-bad/vite/1', 'owner starting with a dash'],
    [`#/issue/${'a'.repeat(40)}/vite/1`, 'owner longer than 39 characters'],
    ['#/issue/vite%js/vite/1', 'malformed escape'],
    ['#/issue/vitejs/vite/99999999999999999999', 'unsafe integer'],
  ])('rejects %s (%s)', (hash) => {
    expect(parseIssueHash(hash)).toBeNull()
  })
})

describe('issueMatchesRoute', () => {
  it('matches case-insensitively by repository and number', () => {
    const issue = makeIssue({ number: 7 })
    expect(issueMatchesRoute(issue, { owner: 'ACME', repository: 'Widgets', number: 7 })).toBe(true)
    expect(issueMatchesRoute(issue, { owner: 'acme', repository: 'widgets', number: 8 })).toBe(false)
  })
})
