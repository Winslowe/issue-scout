// An optional GitHub token raises the API limits (60/hour -> 5,000/hour).
// It is kept in sessionStorage by default, so it is forgotten when the tab
// closes; "remember" moves it to localStorage. It is only ever attached to
// requests for https://api.github.com (see fetchGitHubResponse).

export const gitHubTokenStorageKey = 'katki-pusulasi:github-token'

// Classic (ghp_), OAuth (gho_), user-to-server (ghu_), server-to-server (ghs_),
// refresh (ghr_) and fine-grained (github_pat_) tokens.
export const gitHubTokenPattern = /^(?:gh[pousr]_[A-Za-z0-9]{20,251}|github_pat_[A-Za-z0-9_]{20,244})$/

export type GitHubTokenChange = 'saved' | 'removed' | 'rejected'

export interface GitHubTokenState {
  token: string
  remembered: boolean
}

type TokenListener = (state: GitHubTokenState, change: GitHubTokenChange) => void

const tokenListeners = new Set<TokenListener>()
let tokenState: GitHubTokenState = readStoredGitHubToken()

export function isValidGitHubToken(token: string) {
  return gitHubTokenPattern.test(token)
}

export function readStoredGitHubToken(): GitHubTokenState {
  try {
    const sessionToken = window.sessionStorage.getItem(gitHubTokenStorageKey)
    if (sessionToken && isValidGitHubToken(sessionToken)) {
      return { token: sessionToken, remembered: false }
    }
    const localToken = window.localStorage.getItem(gitHubTokenStorageKey)
    if (localToken && isValidGitHubToken(localToken)) {
      return { token: localToken, remembered: true }
    }
  } catch {
    // Storage can be blocked; the app then simply runs without a token.
  }
  return { token: '', remembered: false }
}

export function getGitHubToken() {
  return tokenState.token
}

export function getGitHubTokenState() {
  return tokenState
}

function removeStoredToken() {
  try {
    window.sessionStorage.removeItem(gitHubTokenStorageKey)
  } catch {}
  try {
    window.localStorage.removeItem(gitHubTokenStorageKey)
  } catch {}
}

function publish(change: GitHubTokenChange) {
  tokenListeners.forEach((listener) => listener(tokenState, change))
}

/** Returns 'invalid' for a malformed token and 'storage-error' if it cannot be stored. */
export function saveGitHubToken(
  rawToken: string,
  remember: boolean,
): 'ok' | 'invalid' | 'storage-error' {
  const token = rawToken.trim()
  if (!isValidGitHubToken(token)) return 'invalid'

  removeStoredToken()
  try {
    const storage = remember ? window.localStorage : window.sessionStorage
    storage.setItem(gitHubTokenStorageKey, token)
  } catch {
    return 'storage-error'
  }

  tokenState = { token, remembered: remember }
  publish('saved')
  return 'ok'
}

export function clearGitHubToken(change: 'removed' | 'rejected' = 'removed') {
  removeStoredToken()
  if (!tokenState.token) return
  tokenState = { token: '', remembered: false }
  publish(change)
}

export function subscribeToGitHubToken(listener: TokenListener) {
  tokenListeners.add(listener)
  return () => {
    tokenListeners.delete(listener)
  }
}
