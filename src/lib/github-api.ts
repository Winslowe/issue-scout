import { formatAbsoluteTime } from './format'
import { clearGitHubToken, getGitHubToken } from './github-token'
import { isRecord } from './guards'
import { copy } from './i18n'
import type {
  CachedGitHubResponse,
  GitHubRateLimit,
  Locale,
  RateLimitResource,
  RateLimitSnapshot,
} from './types'

export const commentsPageSize = 30

export const pageSize = 20

export const maxSearchResults = 1000

export const maxCachedResponses = 48

export const maxCachedResponseBytes = 256_000

export const defaultApiCacheTime = 30_000

export const searchApiCacheTime = 2 * 60_000

export const timelineApiCacheTime = 5 * 60_000

// Repository details and community files rarely change, so they are kept for
// a day in localStorage and shared by every tab and visit.
export const repositoryApiCacheTime = 24 * 60 * 60_000

export const staleApiCacheTime = 6 * 60 * 60_000

export const maxPersistedApiCacheSize = 400_000

export const maxPersistentCacheEntries = 40

// Below this many core requests, optional sections wait for a click so the
// remaining quota goes to the Issue and its comments.
export const lowQuotaThreshold = 10

export const apiCacheStorageKey = 'katki-pusulasi:api-cache'

export const persistentApiCacheStorageKey = 'katki-pusulasi:api-cache-long'

export const rateLimitStorageKey = 'katki-pusulasi:rate-limit'

export const githubResponseCache = new Map<string, CachedGitHubResponse>()

export const rateLimitListeners = new Set<(rateLimits: RateLimitSnapshot) => void>()

export const staleCacheListeners = new Set<(showingStaleCache: boolean) => void>()

export let latestRateLimits: RateLimitSnapshot = {}

export let showingStaleCache = false

export let githubRequestQueue = Promise.resolve()

export function isCachedGitHubResponse(value: unknown): value is CachedGitHubResponse {
  return (
    isRecord(value) &&
    typeof value.body === 'string' &&
    value.body.length <= maxCachedResponseBytes &&
    typeof value.status === 'number' &&
    Number.isInteger(value.status) &&
    typeof value.statusText === 'string' &&
    Array.isArray(value.headers) &&
    value.headers.every(
      (header) =>
        Array.isArray(header) &&
        header.length === 2 &&
        typeof header[0] === 'string' &&
        typeof header[1] === 'string',
    ) &&
    typeof value.expiresAt === 'number' &&
    Number.isFinite(value.expiresAt) &&
    typeof value.staleUntil === 'number' &&
    Number.isFinite(value.staleUntil) &&
    (value.persistent === undefined || typeof value.persistent === 'boolean')
  )
}

function isApiCacheKey(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('GET:https://api.github.com/')
}

// Reading window.localStorage itself throws when storage is blocked.
function getStorage(kind: 'local' | 'session') {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage
  } catch {
    return null
  }
}

function restoreCacheFrom(
  storage: Storage | null,
  key: string,
  persistent: boolean,
) {
  if (!storage) return
  try {
    const serialized = storage.getItem(key)
    if (!serialized || serialized.length > maxPersistedApiCacheSize) return

    const parsed: unknown = JSON.parse(serialized)
    if (!Array.isArray(parsed)) return

    for (const entry of parsed) {
      if (
        !Array.isArray(entry) ||
        entry.length !== 2 ||
        !isApiCacheKey(entry[0]) ||
        !isCachedGitHubResponse(entry[1]) ||
        entry[1].staleUntil <= Date.now() ||
        Boolean(entry[1].persistent) !== persistent
      ) {
        continue
      }
      githubResponseCache.set(entry[0], entry[1])
    }
  } catch {}
}

export function restoreApiCache() {
  // Long-lived entries first, so a newer session copy wins.
  restoreCacheFrom(getStorage('local'), persistentApiCacheStorageKey, true)
  restoreCacheFrom(getStorage('session'), apiCacheStorageKey, false)
}

function writeCacheTo(
  storage: Storage | null,
  key: string,
  entries: [string, CachedGitHubResponse][],
) {
  if (!storage) return
  let serialized = JSON.stringify(entries)
  while (serialized.length > maxPersistedApiCacheSize && entries.length > 0) {
    entries.shift()
    serialized = JSON.stringify(entries)
  }
  try {
    if (entries.length) {
      storage.setItem(key, serialized)
    } else {
      storage.removeItem(key)
    }
  } catch {}
}

export function persistApiCache() {
  const live = [...githubResponseCache.entries()].filter(
    ([, cached]) => cached.staleUntil > Date.now(),
  )
  writeCacheTo(
    getStorage('session'),
    apiCacheStorageKey,
    live.filter(([, cached]) => !cached.persistent).slice(-12),
  )

  if (!live.some(([, cached]) => cached.persistent)) return
  const localStorage = getStorage('local')
  if (!localStorage) return

  // Keep long-lived entries other tabs saved too, not only this tab's.
  const persistent = new Map<string, CachedGitHubResponse>()
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(persistentApiCacheStorageKey) ?? '[]',
    )
    if (Array.isArray(stored)) {
      for (const entry of stored) {
        if (
          Array.isArray(entry) &&
          entry.length === 2 &&
          isApiCacheKey(entry[0]) &&
          isCachedGitHubResponse(entry[1]) &&
          entry[1].persistent &&
          entry[1].staleUntil > Date.now()
        ) {
          persistent.set(entry[0], entry[1])
        }
      }
    }
  } catch {}
  for (const [key, cached] of live) {
    if (!cached.persistent) continue
    persistent.delete(key)
    persistent.set(key, cached)
  }
  writeCacheTo(
    localStorage,
    persistentApiCacheStorageKey,
    [...persistent.entries()].slice(-maxPersistentCacheEntries),
  )
}

// True when a request for this URL would be answered from the cache.
export function hasFreshCache(url: string) {
  const cached = githubResponseCache.get(`GET:${url}`)
  return Boolean(cached && cached.expiresAt > Date.now())
}

// Without a token the hourly quota is small; when little of it is left,
// optional sections ask before spending it.
export function isCoreQuotaLow() {
  const core = latestRateLimits.core
  return Boolean(
    !getGitHubToken() &&
      core &&
      core.remaining <= lowQuotaThreshold &&
      core.resetAt > Date.now(),
  )
}

export function isStoredRateLimit(value: unknown): value is GitHubRateLimit {
  return (
    isRecord(value) &&
    (value.resource === 'core' || value.resource === 'search') &&
    typeof value.remaining === 'number' &&
    Number.isFinite(value.remaining) &&
    typeof value.limit === 'number' &&
    Number.isFinite(value.limit) &&
    typeof value.resetAt === 'number' &&
    Number.isFinite(value.resetAt) &&
    value.resetAt > Date.now()
  )
}

export function restoreRateLimit() {
  try {
    const serialized = window.sessionStorage.getItem(rateLimitStorageKey)
    if (!serialized) return
    const parsed: unknown = JSON.parse(serialized)
    if (!Array.isArray(parsed)) return
    for (const entry of parsed) {
      if (isStoredRateLimit(entry)) latestRateLimits[entry.resource] = entry
    }
  } catch {
    latestRateLimits = {}
  }
}

restoreApiCache()
restoreRateLimit()

export function getRateLimitResource(url: string): RateLimitResource {
  return url.startsWith('https://api.github.com/search/') ? 'search' : 'core'
}

export function updateRateLimitFromResponse(
  response: Response,
  fallbackResource: RateLimitResource,
) {
  const resourceHeader = response.headers.get('x-ratelimit-resource')
  const resource =
    resourceHeader === 'search' || resourceHeader === 'core'
      ? resourceHeader
      : fallbackResource
  const remainingHeader = response.headers.get('x-ratelimit-remaining')
  const limitHeader = response.headers.get('x-ratelimit-limit')
  const resetHeader = response.headers.get('x-ratelimit-reset')
  if (!remainingHeader || !limitHeader || !resetHeader) return

  const remaining = Number(remainingHeader)
  const limit = Number(limitHeader)
  const reset = Number(resetHeader)
  if (
    !Number.isFinite(remaining) ||
    !Number.isFinite(limit) ||
    !Number.isFinite(reset)
  ) {
    return
  }

  publishRateLimit({ resource, remaining, limit, resetAt: reset * 1000 })
}

export function publishRateLimit(updatedRateLimit: GitHubRateLimit) {
  latestRateLimits = {
    ...latestRateLimits,
    [updatedRateLimit.resource]: updatedRateLimit,
  }
  try {
    window.sessionStorage.setItem(
      rateLimitStorageKey,
      JSON.stringify(Object.values(latestRateLimits)),
    )
  } catch {}
  rateLimitListeners.forEach((listener) => listener(latestRateLimits))
}

// Limits differ with and without a token, so forget them when it changes.
export function resetRateLimits() {
  latestRateLimits = {}
  try {
    window.sessionStorage.removeItem(rateLimitStorageKey)
  } catch {}
  rateLimitListeners.forEach((listener) => listener(latestRateLimits))
}

export function withGitHubAuth(url: string, init: RequestInit): RequestInit {
  const token = getGitHubToken()
  if (!token) return init
  let origin = ''
  try {
    origin = new URL(url).origin
  } catch {
    return init
  }
  // Never send the token anywhere except the GitHub API.
  if (origin !== 'https://api.github.com') return init
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  return { ...init, headers }
}

export function subscribeToRateLimit(
  listener: (rateLimits: RateLimitSnapshot) => void,
) {
  rateLimitListeners.add(listener)
  listener(latestRateLimits)
  return () => {
    rateLimitListeners.delete(listener)
  }
}

export function announceStaleCacheUse() {
  showingStaleCache = true
  staleCacheListeners.forEach((listener) => listener(true))
}

export function clearStaleCacheNotice() {
  if (!showingStaleCache) return
  showingStaleCache = false
  staleCacheListeners.forEach((listener) => listener(false))
}

export function subscribeToStaleCache(
  listener: (showingStaleCache: boolean) => void,
) {
  staleCacheListeners.add(listener)
  listener(showingStaleCache)
  return () => {
    staleCacheListeners.delete(listener)
  }
}

export function responseFromCache(cached: CachedGitHubResponse, isStale: boolean) {
  const headers = new Headers(cached.headers)
  if (isStale) {
    headers.set('x-katki-cache', 'stale')
    announceStaleCacheUse()
  }
  return new Response(cached.body, {
    status: cached.status,
    statusText: cached.statusText,
    headers,
  })
}

export function getRateLimitResponse(resource: RateLimitResource) {
  const rateLimit = latestRateLimits[resource]
  return new Response(
    JSON.stringify({ message: 'API rate limit exceeded' }),
    {
      status: 403,
      statusText: 'Forbidden',
      headers: {
        'content-type': 'application/json',
        'x-ratelimit-remaining': '0',
        'x-ratelimit-limit': String(rateLimit?.limit ?? 60),
        'x-ratelimit-reset': String(
          Math.ceil((rateLimit?.resetAt ?? Date.now()) / 1000),
        ),
      },
    },
  )
}

export function isRateLimitResponse(response: Response, body: string) {
  return (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get('x-ratelimit-remaining') === '0' ||
        body.toLowerCase().includes('rate limit')))
  )
}

export function enqueueGitHubRequest<T>(request: () => Promise<T>) {
  const result = githubRequestQueue.then(request, request)
  githubRequestQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

export async function fetchGitHubResponse(
  url: string,
  init: RequestInit,
  cacheTime = defaultApiCacheTime,
  forceRefresh = false,
) {
  const method = (init.method ?? 'GET').toUpperCase()
  const cacheKey = `${method}:${url}`
  const cached = githubResponseCache.get(cacheKey)
  const now = Date.now()

  if (
    !forceRefresh &&
    method === 'GET' &&
    cached &&
    cached.expiresAt > now
  ) {
    githubResponseCache.delete(cacheKey)
    githubResponseCache.set(cacheKey, cached)
    return responseFromCache(cached, false)
  }

  return enqueueGitHubRequest(async () => {
    if (init.signal?.aborted) {
      throw new DOMException('The request was aborted.', 'AbortError')
    }

    const mostRecentCache = githubResponseCache.get(cacheKey)
    const requestTime = Date.now()
    if (
      !forceRefresh &&
      method === 'GET' &&
      mostRecentCache &&
      mostRecentCache.expiresAt > requestTime
    ) {
      return responseFromCache(mostRecentCache, false)
    }

    const hasStaleCache =
      method === 'GET' &&
      mostRecentCache !== undefined &&
      mostRecentCache.staleUntil > requestTime
    const resource = getRateLimitResource(url)
    const resourceLimit = latestRateLimits[resource]
    const rateLimitReached = Boolean(
      resourceLimit &&
        resourceLimit.remaining <= 0 &&
        resourceLimit.resetAt > requestTime,
    )
    if (rateLimitReached) {
      return hasStaleCache
        ? responseFromCache(mostRecentCache, true)
        : getRateLimitResponse(resource)
    }

    let response: Response
    try {
      const usedToken = Boolean(getGitHubToken())
      response = await fetch(url, withGitHubAuth(url, init))
      if (response.status === 401 && usedToken) {
        // An expired or revoked token: drop it and retry without one.
        clearGitHubToken('rejected')
        response = await fetch(url, init)
      }
    } catch (error) {
      if (init.signal?.aborted) throw error
      if (hasStaleCache) return responseFromCache(mostRecentCache, true)
      throw error
    }

    updateRateLimitFromResponse(response, resource)
    if (response.ok) clearStaleCacheNotice()

    if (method === 'GET' && !response.ok) {
      const errorBody = await response.clone().text()
      if (isRateLimitResponse(response, errorBody)) {
        const currentLimit = latestRateLimits[resource]
        if (response.status === 429 || currentLimit?.remaining !== 0) {
          // Secondary limits send retry-after, which is far shorter than the
          // primary-limit reset time, so prefer it when present.
          const retryAfter = Number(response.headers.get('retry-after'))
          const resetFromHeader = Number(
            response.headers.get('x-ratelimit-reset'),
          )
          publishRateLimit({
            resource,
            remaining: 0,
            limit:
              Number(response.headers.get('x-ratelimit-limit')) ||
              currentLimit?.limit ||
              60,
            resetAt:
              Number.isFinite(retryAfter) && retryAfter > 0
                ? Date.now() + retryAfter * 1000
                : Number.isFinite(resetFromHeader) && resetFromHeader > 0
                  ? resetFromHeader * 1000
                  : currentLimit?.resetAt ?? Date.now() + 60_000,
          })
        }
        if (hasStaleCache) return responseFromCache(mostRecentCache, true)
      }
    }

    if (method === 'GET' && response.ok && cacheTime > 0) {
      const body = await response.clone().text()
      if (new Blob([body]).size <= maxCachedResponseBytes) {
        if (githubResponseCache.size >= maxCachedResponses) {
          const oldestKey = githubResponseCache.keys().next().value
          if (oldestKey) githubResponseCache.delete(oldestKey)
        }
        githubResponseCache.delete(cacheKey)
        githubResponseCache.set(cacheKey, {
          body,
          status: response.status,
          statusText: response.statusText,
          headers: [...response.headers.entries()],
          expiresAt: Date.now() + cacheTime,
          staleUntil: Date.now() + Math.max(cacheTime, staleApiCacheTime),
          ...(cacheTime >= repositoryApiCacheTime ? { persistent: true } : {}),
        })
        persistApiCache()
      }
    }

    return response
  })
}

// Reads the rel="next" URL from a GitHub Link header. Only API URLs are
// accepted, so a tampered header cannot send the next request elsewhere.
export function getNextPageUrl(linkHeader: string | null) {
  if (!linkHeader) return null
  for (const part of linkHeader.split(',')) {
    const match = part.match(/<([^>]+)>\s*;\s*rel="([^"]+)"/)
    if (!match || !match[2].split(/\s+/).includes('next')) continue
    try {
      const url = new URL(match[1])
      return url.origin === 'https://api.github.com' ? url.href : null
    } catch {
      return null
    }
  }
  return null
}

export async function getSearchError(response: Response, locale: Locale) {
  const t = copy[locale]
  let apiMessage = ''
  let apiDetails = ''

  try {
    const problem: unknown = await response.json()
    if (isRecord(problem) && typeof problem.message === 'string') {
      apiMessage = problem.message
    }
    if (isRecord(problem) && Array.isArray(problem.errors)) {
      apiDetails = problem.errors
        .filter(
          (item): item is Record<string, unknown> =>
            isRecord(item) && typeof item.message === 'string',
        )
        .map((item) => item.message)
        .join(' ')
    }
  } catch {
    // Keep the HTTP status message when GitHub does not return JSON.
  }

  if (
    response.status === 403 &&
    (response.headers.get('x-ratelimit-remaining') === '0' ||
      apiMessage.toLowerCase().includes('rate limit'))
  ) {
    const reset = Number(response.headers.get('x-ratelimit-reset'))
    const resetText =
      Number.isFinite(reset) && reset > 0
        ? formatAbsoluteTime(new Date(reset * 1000).toISOString(), locale)
        : t.tryAgain
    return t.rateLimit.replace('{reset}', resetText)
  }

  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after'))
    const resetText =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? formatAbsoluteTime(
            new Date(Date.now() + retryAfter * 1000).toISOString(),
            locale,
          )
        : t.tryAgain
    return t.rateLimit.replace('{reset}', resetText)
  }

  if (response.status === 422) {
    if (
      `${apiMessage} ${apiDetails}`
        .toLowerCase()
        .includes('repositories cannot be searched')
    ) {
      return t.repositoryNotFound
    }
    return t.invalidQuery
  }

  if (response.status === 403) return t.forbidden

  return `${t.requestFailed} (HTTP ${response.status}). ${
    apiMessage || t.tryAgain
  }`
}
