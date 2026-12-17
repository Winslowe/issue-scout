import { describe, expect, it } from 'vitest'
import { makeIssue, makeUser } from '../test/fixtures'
import { isGitHubIssue, isGitHubSearchResponse, isGitHubUser } from './guards'

describe('isGitHubUser', () => {
  it('accepts a GitHub user', () => {
    expect(isGitHubUser(makeUser())).toBe(true)
  })

  it('rejects avatars and profile links on other hosts', () => {
    expect(isGitHubUser({ ...makeUser(), avatar_url: 'https://evil.example/a.png' })).toBe(false)
    expect(isGitHubUser({ ...makeUser(), html_url: 'javascript:alert(1)' })).toBe(false)
  })
})

describe('isGitHubIssue', () => {
  it('accepts a well-formed Issue', () => {
    expect(isGitHubIssue(makeIssue())).toBe(true)
  })

  it.each([
    ['a non-GitHub link', { html_url: 'https://evil.example/issue' }],
    ['a non-API repository URL', { repository_url: 'https://evil.example/repos/a/b' }],
    ['an invalid date', { updated_at: 'yesterday' }],
    ['an unknown state', { state: 'draft' }],
    ['malformed labels', { labels: [{ title: 'bug' }] }],
  ])('rejects %s', (_, overrides) => {
    expect(isGitHubIssue({ ...makeIssue(), ...overrides })).toBe(false)
  })
})

describe('isGitHubSearchResponse', () => {
  it('requires a count and valid items', () => {
    expect(isGitHubSearchResponse({ total_count: 1, items: [makeIssue()] })).toBe(true)
    expect(isGitHubSearchResponse({ total_count: -1, items: [] })).toBe(false)
    expect(isGitHubSearchResponse({ total_count: 1, items: [{}] })).toBe(false)
  })
})
