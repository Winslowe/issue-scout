import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearGitHubToken,
  getGitHubToken,
  gitHubTokenStorageKey,
  isValidGitHubToken,
  saveGitHubToken,
  subscribeToGitHubToken,
} from './github-token'

const classicToken = `ghp_${'a1B2'.repeat(9)}`
const fineGrainedToken = `github_pat_${'A1b2_'.repeat(16)}`

afterEach(() => clearGitHubToken())

describe('isValidGitHubToken', () => {
  it('accepts classic and fine-grained tokens', () => {
    expect(isValidGitHubToken(classicToken)).toBe(true)
    expect(isValidGitHubToken(fineGrainedToken)).toBe(true)
  })

  it.each(['', 'hunter2', `ghp_short`, `${classicToken}\nX-Injected: 1`, `Bearer ${classicToken}`])(
    'rejects %j',
    (token) => {
      expect(isValidGitHubToken(token)).toBe(false)
    },
  )
})

describe('saveGitHubToken', () => {
  it('keeps the token in sessionStorage by default', () => {
    expect(saveGitHubToken(`  ${classicToken}  `, false)).toBe('ok')
    expect(getGitHubToken()).toBe(classicToken)
    expect(window.sessionStorage.getItem(gitHubTokenStorageKey)).toBe(classicToken)
    expect(window.localStorage.getItem(gitHubTokenStorageKey)).toBeNull()
  })

  it('moves the token to localStorage when remembered', () => {
    saveGitHubToken(classicToken, false)
    saveGitHubToken(fineGrainedToken, true)
    expect(window.localStorage.getItem(gitHubTokenStorageKey)).toBe(fineGrainedToken)
    expect(window.sessionStorage.getItem(gitHubTokenStorageKey)).toBeNull()
  })

  it('refuses a malformed token and keeps nothing', () => {
    expect(saveGitHubToken('not-a-token', true)).toBe('invalid')
    expect(getGitHubToken()).toBe('')
    expect(window.localStorage.getItem(gitHubTokenStorageKey)).toBeNull()
  })

  it('notifies listeners about changes', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToGitHubToken(listener)
    saveGitHubToken(classicToken, false)
    clearGitHubToken('rejected')
    unsubscribe()
    expect(listener.mock.calls.map(([, change]) => change)).toEqual(['saved', 'rejected'])
    expect(window.sessionStorage.getItem(gitHubTokenStorageKey)).toBeNull()
  })
})
