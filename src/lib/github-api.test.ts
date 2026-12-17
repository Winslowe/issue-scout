import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse } from '../test/fixtures'
import {
  fetchGitHubResponse,
  getNextPageUrl,
  getRateLimitResource,
  githubResponseCache,
  hasFreshCache,
  isCoreQuotaLow,
  latestRateLimits,
  lowQuotaThreshold,
  persistentApiCacheStorageKey,
  publishRateLimit,
  repositoryApiCacheTime,
  resetRateLimits,
  restoreApiCache,
  withGitHubAuth,
} from './github-api'
import { clearGitHubToken, getGitHubToken, saveGitHubToken } from './github-token'

const token = `ghp_${'x9Y8'.repeat(9)}`
const apiUrl = 'https://api.github.com/repos/acme/widgets'

beforeEach(() => {
  githubResponseCache.clear()
  resetRateLimits()
})

afterEach(() => {
  clearGitHubToken()
  vi.unstubAllGlobals()
})

describe('getRateLimitResource', () => {
  it('separates the search and core quotas', () => {
    expect(getRateLimitResource('https://api.github.com/search/issues?q=x')).toBe('search')
    expect(getRateLimitResource(apiUrl)).toBe('core')
  })
})

describe('getNextPageUrl', () => {
  it('reads the next link', () => {
    expect(
      getNextPageUrl(
        '<https://api.github.com/repos/a/b/issues/1/timeline?page=2>; rel="next", <https://api.github.com/repos/a/b/issues/1/timeline?page=5>; rel="last"',
      ),
    ).toBe('https://api.github.com/repos/a/b/issues/1/timeline?page=2')
  })

  it('returns null without a next link', () => {
    expect(getNextPageUrl(null)).toBeNull()
    expect(getNextPageUrl('<https://api.github.com/x?page=1>; rel="prev"')).toBeNull()
  })

  it('refuses next links that leave the GitHub API', () => {
    expect(getNextPageUrl('<https://evil.example/steal>; rel="next"')).toBeNull()
    expect(getNextPageUrl('<https://api.github.com.evil.example/x>; rel="next"')).toBeNull()
  })
})

describe('isCoreQuotaLow', () => {
  const setRemaining = (remaining: number) =>
    publishRateLimit({
      resource: 'core',
      remaining,
      limit: 60,
      resetAt: Date.now() + 600_000,
    })

  it('is false until the quota is known and low', () => {
    expect(isCoreQuotaLow()).toBe(false)
    setRemaining(30)
    expect(isCoreQuotaLow()).toBe(false)
    setRemaining(lowQuotaThreshold)
    expect(isCoreQuotaLow()).toBe(true)
  })

  it('is false with a token', () => {
    setRemaining(2)
    saveGitHubToken(token, false)
    expect(isCoreQuotaLow()).toBe(false)
  })
})

describe('withGitHubAuth', () => {
  it('adds nothing without a token', () => {
    const init = { headers: { Accept: 'application/json' } }
    expect(withGitHubAuth(apiUrl, init)).toBe(init)
  })

  it('adds the token only for api.github.com', () => {
    saveGitHubToken(token, false)
    const authorized = new Headers(withGitHubAuth(apiUrl, {}).headers)
    expect(authorized.get('Authorization')).toBe(`Bearer ${token}`)

    for (const url of [
      'https://github.com/acme/widgets',
      'https://api.github.com.evil.example/repos',
      'http://api.github.com/repos/acme/widgets',
    ]) {
      expect(new Headers(withGitHubAuth(url, {}).headers).get('Authorization')).toBeNull()
    }
  })
})

describe('fetchGitHubResponse', () => {
  it('caches successful GET responses', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    await fetchGitHubResponse(apiUrl, {})
    const cached = await fetchGitHubResponse(apiUrl, {})
    expect(await cached.json()).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('records the rate limit from response headers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(
          {},
          {
            headers: {
              'x-ratelimit-resource': 'core',
              'x-ratelimit-remaining': '41',
              'x-ratelimit-limit': '60',
              'x-ratelimit-reset': '1900000000',
            },
          },
        ),
      ),
    )
    await fetchGitHubResponse(apiUrl, {})
    expect(latestRateLimits.core).toEqual({
      resource: 'core',
      remaining: 41,
      limit: 60,
      resetAt: 1_900_000_000_000,
    })
  })

  it('does not call GitHub once the quota is used up', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        { message: 'API rate limit exceeded' },
        {
          status: 403,
          headers: {
            'x-ratelimit-remaining': '0',
            'x-ratelimit-limit': '60',
            'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 600),
          },
        },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    expect((await fetchGitHubResponse(apiUrl, {})).status).toBe(403)
    const blocked = await fetchGitHubResponse(`${apiUrl}/issues`, {})
    expect(blocked.status).toBe(403)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('keeps long-lived responses in localStorage for other tabs', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ name: 'widgets' })))
    await fetchGitHubResponse(apiUrl, {}, repositoryApiCacheTime)
    await fetchGitHubResponse(`${apiUrl}/issues/1`, {})

    const stored = JSON.parse(
      window.localStorage.getItem(persistentApiCacheStorageKey) ?? '[]',
    ) as [string, unknown][]
    expect(stored.map(([key]) => key)).toEqual([`GET:${apiUrl}`])

    // A new tab starts with an empty memory cache and restores it.
    githubResponseCache.clear()
    window.sessionStorage.clear()
    restoreApiCache()
    const fetchMock = vi.fn(async () => jsonResponse({}))
    vi.stubGlobal('fetch', fetchMock)
    const cached = await fetchGitHubResponse(apiUrl, {}, repositoryApiCacheTime)
    expect(await cached.json()).toEqual({ name: 'widgets' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(hasFreshCache(apiUrl)).toBe(true)
    expect(hasFreshCache(`${apiUrl}/issues/1`)).toBe(false)
  })

  it('ignores tampered long-lived cache entries', () => {
    window.localStorage.setItem(
      persistentApiCacheStorageKey,
      JSON.stringify([
        ['GET:https://evil.example/x', { body: '{}', status: 200, statusText: '', headers: [], expiresAt: Date.now() + 1e6, staleUntil: Date.now() + 1e6, persistent: true }],
        [`GET:${apiUrl}`, { body: 5 }],
      ]),
    )
    restoreApiCache()
    expect(githubResponseCache.size).toBe(0)
  })

  it('drops a rejected token and retries without it', async () => {
    saveGitHubToken(token, false)
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      new Headers(init?.headers).has('Authorization')
        ? jsonResponse({ message: 'Bad credentials' }, { status: 401 })
        : jsonResponse({ ok: true }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const response = await fetchGitHubResponse(apiUrl, {})
    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(getGitHubToken()).toBe('')
  })
})
