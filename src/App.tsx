import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import './App.css'

interface GitHubLabel {
  name: string
  color?: string
}

interface GitHubUser {
  login: string
  avatar_url: string
  html_url: string
}

interface GitHubMilestone {
  title: string
  html_url: string
  due_on?: string | null
}

interface GitHubRepository {
  html_url: string
  description: string | null
  language: string | null
  stargazers_count: number
  updated_at: string
  default_branch: string
}

interface GitHubReactions {
  total_count: number
  '+1'?: number
  '-1'?: number
  laugh?: number
  hooray?: number
  confused?: number
  heart?: number
  rocket?: number
  eyes?: number
}

interface GitHubCommunityProfile {
  files?: {
    contributing?: { html_url?: string } | null
    readme?: { html_url?: string } | null
  } | null
}

interface GitHubIssue {
  title: string
  html_url: string
  repository_url: string
  user?: GitHubUser | null
  assignees?: GitHubUser[]
  milestone?: GitHubMilestone | null
  number: number
  body: string | null
  created_at: string
  updated_at: string
  comments: number
  reactions?: GitHubReactions
  state: 'open' | 'closed'
  labels: GitHubLabel[]
}

interface GitHubPullRequestSummary {
  number: number
  title: string
  html_url: string
  state: 'open' | 'closed'
}

interface GitHubIssueComment {
  id: number
  html_url: string
  user?: GitHubUser | null
  body: string | null
  created_at: string
  updated_at: string
}

interface GitHubCommentsPage {
  items: GitHubIssueComment[]
  hasNextPage: boolean
}

const commentsPageSize = 30

interface GitHubSearchResponse {
  total_count: number
  items: GitHubIssue[]
}

interface IssueFilters {
  query: string
  repository: string
  language: string
  label: string
  unassignedOnly: boolean
  hideStale: boolean
  excludeLabels: string
  state: 'open' | 'closed' | 'all'
  sort: 'updated' | 'created' | 'comments' | 'reactions' | 'fit'
  order: 'desc' | 'asc'
}

type ExperienceLevel = 'any' | 'beginner' | 'experienced'

interface UserPreferences {
  preferredLanguage: string
  experienceLevel: ExperienceLevel
}

interface SavedSearch {
  id: string
  name: string
  filters: IssueFilters
}

type StoredIssueFilters = Omit<
  IssueFilters,
  'unassignedOnly' | 'hideStale' | 'excludeLabels'
> &
  Partial<
    Pick<IssueFilters, 'unassignedOnly' | 'hideStale' | 'excludeLabels'>
  >

interface StoredSavedSearch {
  id: string
  name: string
  filters: StoredIssueFilters
}

interface ContributionChecklist {
  reviewIssue: boolean
  readGuidelines: boolean
  testChange: boolean
}

interface ContributionChecklistState {
  value: ContributionChecklist
  storageError: boolean
}

type Locale = 'tr' | 'en'

interface IssueRoute {
  owner: string
  repository: string
  number: number
}

type RateLimitResource = 'core' | 'search'

interface GitHubRateLimit {
  resource: RateLimitResource
  remaining: number
  limit: number
  resetAt: number
}

type RateLimitSnapshot = Partial<Record<RateLimitResource, GitHubRateLimit>>

interface CachedGitHubResponse {
  body: string
  status: number
  statusText: string
  headers: [string, string][]
  expiresAt: number
  staleUntil: number
}

const pageSize = 20
const maxSearchResults = 1000
const maxCachedResponses = 24
const maxCachedResponseBytes = 256_000
const defaultApiCacheTime = 30_000
const repositoryApiCacheTime = 5 * 60_000
const staleApiCacheTime = 6 * 60 * 60_000
const maxPersistedApiCacheSize = 400_000
const apiCacheStorageKey = 'katki-pusulasi:api-cache'
const rateLimitStorageKey = 'katki-pusulasi:rate-limit'
const githubResponseCache = new Map<string, CachedGitHubResponse>()
const rateLimitListeners = new Set<(rateLimits: RateLimitSnapshot) => void>()
const staleCacheListeners = new Set<(showingStaleCache: boolean) => void>()
let latestRateLimits: RateLimitSnapshot = {}
let showingStaleCache = false
let githubRequestQueue = Promise.resolve()

function isCachedGitHubResponse(value: unknown): value is CachedGitHubResponse {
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
    Number.isFinite(value.staleUntil)
  )
}

function restoreApiCache() {
  try {
    const serialized = window.sessionStorage.getItem(apiCacheStorageKey)
    if (!serialized || serialized.length > maxPersistedApiCacheSize) return

    const parsed: unknown = JSON.parse(serialized)
    if (!Array.isArray(parsed)) return

    for (const entry of parsed) {
      if (
        !Array.isArray(entry) ||
        entry.length !== 2 ||
        typeof entry[0] !== 'string' ||
        !isCachedGitHubResponse(entry[1]) ||
        entry[1].staleUntil <= Date.now()
      ) {
        continue
      }
      githubResponseCache.set(entry[0], entry[1])
    }
  } catch {
    githubResponseCache.clear()
  }
}

function persistApiCache() {
  const entries = [...githubResponseCache.entries()]
    .filter(([, cached]) => cached.staleUntil > Date.now())
    .slice(-12)
  let serialized = JSON.stringify(entries)

  while (serialized.length > maxPersistedApiCacheSize && entries.length > 0) {
    entries.shift()
    serialized = JSON.stringify(entries)
  }

  try {
    if (entries.length) {
      window.sessionStorage.setItem(apiCacheStorageKey, serialized)
    } else {
      window.sessionStorage.removeItem(apiCacheStorageKey)
    }
  } catch {}
}

function isStoredRateLimit(value: unknown): value is GitHubRateLimit {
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

function restoreRateLimit() {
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

function getRateLimitResource(url: string): RateLimitResource {
  return url.startsWith('https://api.github.com/search/') ? 'search' : 'core'
}

function updateRateLimitFromResponse(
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

function publishRateLimit(updatedRateLimit: GitHubRateLimit) {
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

function subscribeToRateLimit(
  listener: (rateLimits: RateLimitSnapshot) => void,
) {
  rateLimitListeners.add(listener)
  listener(latestRateLimits)
  return () => {
    rateLimitListeners.delete(listener)
  }
}

function announceStaleCacheUse() {
  showingStaleCache = true
  staleCacheListeners.forEach((listener) => listener(true))
}

function clearStaleCacheNotice() {
  if (!showingStaleCache) return
  showingStaleCache = false
  staleCacheListeners.forEach((listener) => listener(false))
}

function subscribeToStaleCache(
  listener: (showingStaleCache: boolean) => void,
) {
  staleCacheListeners.add(listener)
  listener(showingStaleCache)
  return () => {
    staleCacheListeners.delete(listener)
  }
}

function responseFromCache(cached: CachedGitHubResponse, isStale: boolean) {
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

function getRateLimitResponse(resource: RateLimitResource) {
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

function isRateLimitResponse(response: Response, body: string) {
  return (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get('x-ratelimit-remaining') === '0' ||
        body.toLowerCase().includes('rate limit')))
  )
}

function enqueueGitHubRequest<T>(request: () => Promise<T>) {
  const result = githubRequestQueue.then(request, request)
  githubRequestQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

async function fetchGitHubResponse(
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
      response = await fetch(url, init)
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
          staleUntil: Date.now() + staleApiCacheTime,
        })
        persistApiCache()
      }
    }

    return response
  })
}

const initialFilters: IssueFilters = {
  query: '',
  repository: '',
  language: '',
  label: 'good first issue',
  unassignedOnly: false,
  hideStale: false,
  excludeLabels: '',
  state: 'open',
  sort: 'updated',
  order: 'desc',
}

const savedIssuesStorageKey = 'katki-pusulasi:saved-issues'
const savedSearchesStorageKey = 'katki-pusulasi:saved-searches'
const userPreferencesStorageKey = 'katki-pusulasi:preferences'
const contributionChecklistStoragePrefix = 'katki-pusulasi:checklist:'
const maxSavedSearches = 10
const staleIssueThreshold = 90 * 24 * 60 * 60 * 1000

function readFiltersFromUrl(preferredLanguage = ''): IssueFilters {
  const params = new URLSearchParams(window.location.search)
  const state = params.get('state')
  const sort = params.get('sort')
  const order = params.get('order')

  return {
    query: clampUrlParam(params.get('q')) ?? initialFilters.query,
    repository: clampUrlParam(params.get('repo'), 140) ?? initialFilters.repository,
    language: params.has('language')
      ? clampUrlParam(params.get('language'), 40) ?? ''
      : preferredLanguage || initialFilters.language,
    label: params.has('label')
      ? clampUrlParam(params.get('label'), 50) ?? ''
      : initialFilters.label,
    unassignedOnly: params.get('unassigned') === '1',
    hideStale: params.get('hide-stale') === '1',
    excludeLabels: clampUrlParam(params.get('exclude-labels')) ?? '',
    state:
      state === 'open' || state === 'closed' || state === 'all'
        ? state
        : initialFilters.state,
    sort:
      sort === 'updated' ||
      sort === 'created' ||
      sort === 'comments' ||
      sort === 'reactions' ||
      sort === 'fit'
        ? sort
        : initialFilters.sort,
    order: order === 'asc' || order === 'desc' ? order : initialFilters.order,
  }
}

function writeFiltersToUrl(filters: IssueFilters) {
  const params = new URLSearchParams()
  const query = filters.query.trim()
  const repository = filters.repository.trim()
  const excludedLabels = filters.excludeLabels.trim()

  if (query) params.set('q', query)
  if (repository) params.set('repo', repository)
  // Language and label are always written: an empty value is meaningful
  // because their defaults (saved preference / "good first issue") differ.
  params.set('language', filters.language)
  params.set('label', filters.label)
  if (filters.unassignedOnly) params.set('unassigned', '1')
  if (filters.hideStale) params.set('hide-stale', '1')
  if (excludedLabels) params.set('exclude-labels', excludedLabels)
  if (filters.state !== initialFilters.state) params.set('state', filters.state)
  if (filters.sort !== initialFilters.sort) params.set('sort', filters.sort)
  if (filters.order !== initialFilters.order) params.set('order', filters.order)

  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}?${params.toString()}${window.location.hash}`,
  )
}

function countActiveFilters(filters: IssueFilters) {
  return [
    filters.repository.trim() !== '',
    filters.language !== '',
    filters.label !== '',
    filters.unassignedOnly,
    filters.hideStale,
    filters.excludeLabels.trim() !== '',
    filters.state !== initialFilters.state,
  ].filter(Boolean).length
}

function areFiltersEqual(left: IssueFilters, right: IssueFilters) {
  return (
    left.query.trim() === right.query.trim() &&
    left.repository.trim() === right.repository.trim() &&
    left.language === right.language &&
    left.label === right.label &&
    left.unassignedOnly === right.unassignedOnly &&
    left.hideStale === right.hideStale &&
    left.excludeLabels.trim() === right.excludeLabels.trim() &&
    left.state === right.state &&
    left.sort === right.sort &&
    (left.sort === 'fit' || left.order === right.order)
  )
}

const localeStorageKey = 'katki-pusulasi:locale'

function readLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(localeStorageKey)
    if (stored === 'tr' || stored === 'en') return stored
  } catch {
    // Fall through to the browser language.
  }
  return window.navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en'
}

function storeLocale(locale: Locale) {
  try {
    window.localStorage.setItem(localeStorageKey, locale)
  } catch {
    // The selected language still applies for this visit.
  }
}

const languages = [
  'C',
  'C#',
  'C++',
  'CSS',
  'Dart',
  'Go',
  'HTML',
  'Java',
  'JavaScript',
  'Kotlin',
  'PHP',
  'Python',
  'Ruby',
  'Rust',
  'Swift',
  'TypeScript',
]

const labels = [
  'good first issue',
  'help wanted',
  'bug',
  'documentation',
  'enhancement',
]

const labelEmoji: Record<string, string> = {
  'good first issue': '🌱',
  'help wanted': '🙋',
  bug: '🐛',
  documentation: '📝',
  enhancement: '✨',
}

const copy = {
  en: {
    pageTitle: 'IssueScout — GitHub Issue Discovery',
    brandLabel: 'IssueScout home',
    headerNote: 'GitHub Issues Explorer',
    eyebrow: 'OPEN SOURCE CONTRIBUTIONS',
    headlineFirst: 'Find your next',
    headlineSecond: 'open-source Issue.',
    description:
      'Discover open GitHub Issues, narrow them down by repository, language, label, and state, and pick the contribution that fits you.',
    searchLabel: 'Search Issues',
    searchPlaceholder: 'Issue title or keyword (e.g. accessibility)',
    filters: 'Filters',
    clearFilters: 'Clear filters',
    activeFilters: '{count} active',
    noActiveFilters: 'No filters applied',
    groupScope: 'Where to look',
    groupStatus: 'State & sorting',
    groupRefine: 'Refine results',
    unsavedChanges: 'You have changes that are not applied yet.',
    backToTop: 'Back to top',
    savedSearchesHint: 'Store the current search and reopen it later.',
    repository: 'Repository',
    repositoryPlaceholder: 'owner/repository',
    language: 'Language',
    anyLanguage: 'Any language',
    label: 'Label',
    anyLabel: 'Any label',
    state: 'State',
    open: 'Open',
    closed: 'Closed',
    anyState: 'Any state',
    sort: 'Sort',
    recentlyUpdated: 'Recently updated',
    newest: 'Newest',
    mostCommented: 'Most commented',
    mostReactions: 'Most reactions',
    bestMatch: 'Best match',
    experienceLevel: 'Experience level',
    anyExperience: 'Any experience',
    beginnerExperience: 'New contributor',
    experiencedExperience: 'Experienced contributor',
    personalizationNote: 'Recommendations use your language and experience preferences.',
    unassignedOnly: 'Unassigned only',
    hideStale: 'Hide Issues inactive for 90+ days',
    excludeLabels: 'Exclude labels',
    excludeLabelsPlaceholder: 'duplicate, wontfix',
    excludeLabelsHint: 'Comma-separated; use exact GitHub label names.',
    order: 'Order',
    descending: 'Descending',
    ascending: 'Ascending',
    search: 'Search',
    searching: 'Searching…',
    searchSyntax: 'Searches are powered by GitHub Issues.',
    resultsKicker: 'GITHUB SEARCH RESULTS',
    issues: 'Issues',
    savedIssues: 'Saved Issues',
    savedCount: 'saved',
    showSavedIssues: 'Saved',
    showSearchResults: 'Search results',
    saveIssue: 'Save Issue',
    removeSavedIssue: 'Remove from saved',
    noSavedIssues: 'You have not saved any Issues yet.',
    savedStorageError: 'Saved Issues could not be read or stored in this browser.',
    saveSearch: 'Save search',
    savedSearches: 'Saved searches',
    savedSearchPlaceholder: 'Name this search',
    savedSearchDefaultName: 'My search',
    removeSavedSearch: 'Remove saved search',
    noSavedSearches: 'No saved searches yet.',
    savedSearchLimit: 'You can save up to 10 searches.',
    selectSavedSearch: 'Choose a saved search',
    localStorageWarning: 'Some saved data could not be read or stored in this browser.',
    shareSearch: 'Copy search link',
    shareCopied: 'Search link copied.',
    shareCopyError: 'Could not copy the search link. Copy it from the address bar.',
    contributionSignals: 'Contribution signals',
    signalBeginner: 'Good first issue',
    signalHelpWanted: 'Help wanted',
    signalUnassigned: 'Unassigned',
    signalAssigned: 'Assigned',
    signalStale: 'Inactive for 90+ days',
    signalClosed: 'Closed',
    signalNoLabels: 'No labels',
    closedIssueAlert: 'This Issue is closed; check its discussion before starting.',
    staleIssueAlert: 'This Issue has not been updated in at least 90 days.',
    noLabelsAlert: 'No labels are available to explain the required skills.',
    repositoryContext: 'Repository',
    repositoryLoading: 'Loading repository details…',
    repositoryError: 'Could not load repository details.',
    repositoryLanguage: 'Primary language',
    languageUnknown: 'Not specified',
    repositoryStars: 'Stars',
    repositoryUpdated: 'Repository activity',
    repositoryReadme: 'README',
    repositoryContributing: 'Contribution guidelines',
    noRepositoryDescription: 'No repository description provided.',
    reactions: 'reactions',
    relatedWork: 'Linked work',
    similarIssues: 'Similar Issues',
    noSimilarIssues: 'No similar Issues are available in the loaded results.',
    activitySummary: 'Activity summary',
    lastActivity: 'Last updated',
    discussionSize: 'Discussion',
    commentsLoaded: '{loaded} of {total} comments loaded',
    latestLoadedComment: 'Latest loaded comment',
    timelineLoading: 'Checking linked Issues and Pull Requests…',
    timelineError: 'Could not check linked work.',
    noLinkedPullRequests: 'No linked Pull Requests found.',
    linkedPullRequest: 'Pull Request',
    openPullRequest: 'Open',
    closedPullRequest: 'Closed',
    assignedWarning: 'This Issue already has an assignee; coordinate before starting.',
    rateLimitWarning: 'Only {remaining} GitHub API requests remain before reset at {reset}.',
    rateLimitCountdown: 'GitHub API request limit reached. Try again {countdown}.',
    staleCacheNotice: 'At least one GitHub request could not be refreshed; saved data may be out of date.',
    resultsOf: 'of',
    results: 'results',
    query: 'Query',
    refresh: 'Refresh',
    loading: 'Searching GitHub Issues…',
    loadingIssue: 'Loading Issue details…',
    loadError: 'Could not load Issues',
    retry: 'Retry',
    noResults: 'No Issues found. Try changing the filters or search terms.',
    noDescription: 'No description provided.',
    updated: 'Updated',
    opened: 'Opened',
    openedBy: 'Opened by',
    commentedBy: 'Commented by',
    unknownAuthor: 'Unknown user',
    comment: 'comment',
    comments: 'comments',
    commentsHeading: 'Comments',
    conversationTitle: 'Conversation',
    conversationNote: 'Comments are read-only here. Open the Issue on GitHub to reply.',
    edited: 'edited',
    noComments: 'No comments yet.',
    emptyComment: 'This comment has no text.',
    commentsLoadError: 'Could not load the discussion.',
    loadingComments: 'Loading comments…',
    loadMoreComments: 'Load more comments',
    loadingMoreComments: 'Loading comments…',
    replyOnGitHub: 'Reply on GitHub',
    issueDetails: 'Issue details',
    assignees: 'Assignees',
    noAssignees: 'No one assigned',
    milestone: 'Milestone',
    noMilestone: 'No milestone',
    dueDate: 'Due',
    viewIssue: 'View details',
    loadMore: 'Load more Issues',
    loadingMore: 'Loading…',
    resultCap: 'GitHub Search only returns the first 1,000 results.',
    quickFilters: 'Quick filters',
    filterDescription: 'Narrow results by repository, language, label, and status.',
    applyFilters: 'Apply filters',
    supportKicker: 'CONTRIBUTION GUIDE',
    backToResults: 'Back to Issues',
    issueDescription: 'Issue description',
    needHelp: 'How can I contribute to this Issue?',
    helpIntro:
      'A few useful steps to take before you start working on this Issue.',
    helpStepOne: 'Review the description and existing discussion.',
    helpStepTwo: 'Check the repository contribution guide before coding.',
    helpStepThree: 'Test your change, then open a Pull Request.',
    contributionChecklistTitle: 'Your contribution checklist',
    checklistReview: 'Review the Issue and its discussion',
    checklistGuidelines: 'Read the repository contribution guide',
    checklistTest: 'Test your change before opening a Pull Request',
    checklistStorageError: 'Checklist progress could not be saved in this browser.',
    githubIssue: 'Open on GitHub',
    issueNotFound: 'This Issue could not be found. It may have been deleted or is private.',
    detailLoadError: 'Could not load this Issue.',
    draftLabel: 'Message to maintainers (draft)',
    draftPlaceholder:
      "Hi, I'd like to work on this Issue. My proposed approach is…",
    draftNote: 'This is only copied to your clipboard; it is not sent to GitHub.',
    copyDraft: 'Copy draft',
    draftCopied: 'Draft copied. Paste it into the GitHub discussion when ready.',
    copyDraftError: 'Clipboard unavailable. Select and copy the draft manually.',
    checklistKicker: 'CONTRIBUTION CHECKLIST',
    checklistTitle: 'Make your first contribution.',
    checklistDescription:
      'Every repository has its own process. Check its contribution guidelines before you start.',
    stepOneTitle: 'Read the Issue',
    stepOneDescription:
      'Review the requirements, discussion, and repository guidelines.',
    stepTwoTitle: 'Comment before you start',
    stepTwoDescription: 'Let maintainers know you plan to work on the Issue.',
    stepThreeTitle: 'Test and open a PR',
    stepThreeDescription:
      "Follow the project's contribution guide and verify your changes.",
    footer:
      'Issues are public. No comments or Pull Requests are submitted automatically.',
    languageToggle: 'Language',
    skipToContent: 'Skip to main content',
    invalidRepository: 'Repository must use the owner/repository format.',
    longQuery: 'GitHub search queries must be 256 characters or fewer.',
    unexpectedResponse: 'GitHub returned an unexpected response. Please try again.',
    networkError:
      'Could not reach GitHub. Check your internet connection and try again.',
    invalidResponse: 'GitHub returned an invalid response. Please try again later.',
    unexpectedError: 'An unexpected error occurred while loading Issues.',
    rateLimit: 'GitHub API request limit reached. Try again after {reset}.',
    invalidQuery:
      'GitHub could not parse this search query. Try fewer or simpler terms.',
    repositoryNotFound:
      'Repository not found or private. Check the owner/repository value and try again.',
    forbidden: 'GitHub denied this search request. Please try again later.',
    requestFailed: 'GitHub request failed',
    tryAgain: 'Please try again later.',
    unknownTime: 'time unknown',
    now: 'just now',
  },
  tr: {
    pageTitle: 'IssueScout — GitHub Issue Keşfi',
    brandLabel: 'IssueScout ana sayfa',
    headerNote: 'GitHub Issue gezgini',
    eyebrow: 'AÇIK KAYNAK KATKILARI',
    headlineFirst: 'Sıradaki katkını',
    headlineSecond: 'GitHub Issue’larında bul.',
    description:
      'Açık GitHub Issue’larını keşfet; repository, dil, label ve duruma göre daralt, sana uygun katkıyı seç.',
    searchLabel: 'Issue ara',
    searchPlaceholder: 'Issue başlığı veya anahtar kelime (örn. erişilebilirlik)',
    filters: 'Filtreler',
    clearFilters: 'Filtreleri temizle',
    activeFilters: '{count} aktif',
    noActiveFilters: 'Filtre uygulanmadı',
    groupScope: 'Nerede aransın',
    groupStatus: 'Durum ve sıralama',
    groupRefine: 'Sonuçları inceltin',
    unsavedChanges: 'Henüz uygulanmamış değişikliklerin var.',
    backToTop: 'Yukarı çık',
    savedSearchesHint: 'Mevcut aramayı kaydet, sonra tek tıkla tekrar aç.',
    repository: 'Repository',
    repositoryPlaceholder: 'sahip/proje',
    language: 'Dil',
    anyLanguage: 'Tüm diller',
    label: 'Label',
    anyLabel: 'Tüm label’lar',
    state: 'Durum',
    open: 'Açık',
    closed: 'Kapalı',
    anyState: 'Tüm durumlar',
    sort: 'Sıralama',
    recentlyUpdated: 'Son güncellenen',
    newest: 'En yeni',
    mostCommented: 'En çok yorumlanan',
    mostReactions: 'En çok reaction alan',
    bestMatch: 'Sana en uygun',
    experienceLevel: 'Deneyim seviyesi',
    anyExperience: 'Fark etmez',
    beginnerExperience: 'Yeni katkıcı',
    experiencedExperience: 'Deneyimli katkıcı',
    personalizationNote: 'Öneriler dil ve deneyim tercihlerine göre sıralanır.',
    unassignedOnly: 'Yalnızca atanmamış',
    hideStale: '90+ gündür etkin olmayanları gizle',
    excludeLabels: 'Hariç tutulacak label’lar',
    excludeLabelsPlaceholder: 'duplicate, wontfix',
    excludeLabelsHint: 'Virgülle ayır; GitHub label adlarını birebir yaz.',
    order: 'Yön',
    descending: 'Azalan',
    ascending: 'Artan',
    search: 'Ara',
    searching: 'Aranıyor…',
    searchSyntax: 'Aramalar GitHub Issues üzerinden yapılır.',
    resultsKicker: 'GITHUB ARAMA SONUÇLARI',
    issues: 'Issues',
    savedIssues: 'Kaydedilen Issue’lar',
    savedCount: 'kaydedildi',
    showSavedIssues: 'Kaydedilenler',
    showSearchResults: 'Arama sonuçları',
    saveIssue: 'Issue’ı kaydet',
    removeSavedIssue: 'Kaydedilenlerden çıkar',
    noSavedIssues: 'Henüz kaydettiğin bir Issue yok.',
    savedStorageError: 'Kaydedilen Issue’lar bu tarayıcıda okunamadı veya saklanamadı.',
    saveSearch: 'Aramayı kaydet',
    savedSearches: 'Kaydedilmiş aramalar',
    savedSearchPlaceholder: 'Aramaya bir ad ver',
    savedSearchDefaultName: 'Aramam',
    removeSavedSearch: 'Kaydedilmiş aramayı sil',
    noSavedSearches: 'Henüz kaydedilmiş arama yok.',
    savedSearchLimit: 'En fazla 10 arama kaydedebilirsin.',
    selectSavedSearch: 'Kaydedilmiş arama seç',
    localStorageWarning: 'Bazı kayıtlar bu tarayıcıda okunamadı veya saklanamadı.',
    shareSearch: 'Arama bağlantısını kopyala',
    shareCopied: 'Arama bağlantısı kopyalandı.',
    shareCopyError: 'Bağlantı kopyalanamadı. Adres çubuğundan kopyalayabilirsin.',
    contributionSignals: 'Katkı sinyalleri',
    signalBeginner: 'İlk katkıya uygun',
    signalHelpWanted: 'Yardım aranıyor',
    signalUnassigned: 'Atanan yok',
    signalAssigned: 'Atanmış',
    signalStale: '90+ gündür etkinlik yok',
    signalClosed: 'Kapalı',
    signalNoLabels: 'Label eklenmemiş',
    closedIssueAlert: 'Bu Issue kapalı; başlamadan önce tartışmayı kontrol et.',
    staleIssueAlert: 'Bu Issue en az 90 gündür güncellenmemiş.',
    noLabelsAlert: 'Gerekli becerileri açıklayan bir label eklenmemiş.',
    repositoryContext: 'Repository',
    repositoryLoading: 'Repository bilgileri yükleniyor…',
    repositoryError: 'Repository bilgileri yüklenemedi.',
    repositoryLanguage: 'Ana dil',
    languageUnknown: 'Belirtilmemiş',
    repositoryStars: 'Star',
    repositoryUpdated: 'Repository etkinliği',
    repositoryReadme: 'README',
    repositoryContributing: 'Katkı rehberi',
    noRepositoryDescription: 'Repository açıklaması eklenmemiş.',
    reactions: 'reaction',
    relatedWork: 'Bağlantılı çalışmalar',
    similarIssues: 'Benzer Issues',
    noSimilarIssues: 'Yüklenen sonuçlarda benzer Issue bulunamadı.',
    activitySummary: 'Etkinlik özeti',
    lastActivity: 'Son güncelleme',
    discussionSize: 'Tartışma',
    commentsLoaded: '{loaded} / {total} yorum yüklendi',
    latestLoadedComment: 'Yüklenen son yorum',
    timelineLoading: 'Bağlantılı Issue ve Pull Request’ler kontrol ediliyor…',
    timelineError: 'Bağlantılı çalışmalar kontrol edilemedi.',
    noLinkedPullRequests: 'Bağlantılı Pull Request bulunamadı.',
    linkedPullRequest: 'Pull Request',
    openPullRequest: 'Açık',
    closedPullRequest: 'Kapalı',
    assignedWarning: 'Bu Issue atanmış; başlamadan önce koordinasyon kur.',
    rateLimitWarning: 'Sıfırlanmadan önce yalnızca {remaining} GitHub API isteği kaldı ({reset}).',
    rateLimitCountdown: 'GitHub API istek sınırına ulaşıldı. {countdown} tekrar dene.',
    staleCacheNotice: 'En az bir GitHub verisi yenilenemedi; kayıtlı veriler güncel olmayabilir.',
    resultsOf: '/',
    results: 'sonuç',
    query: 'Sorgu',
    refresh: 'Yenile',
    loading: 'GitHub Issues aranıyor…',
    loadingIssue: 'Issue detayları yükleniyor…',
    loadError: 'Issues yüklenemedi',
    retry: 'Tekrar dene',
    noResults: 'Issue bulunamadı. Filtreleri veya arama kelimelerini değiştir.',
    noDescription: 'Açıklama eklenmemiş.',
    updated: 'Güncellendi',
    opened: 'Açıldı',
    openedBy: 'Açan',
    commentedBy: 'Yorum yapan',
    unknownAuthor: 'Bilinmeyen kullanıcı',
    comment: 'yorum',
    comments: 'yorum',
    commentsHeading: 'Yorumlar',
    conversationTitle: 'Yorumlar ve yanıtlar',
    conversationNote: 'Yorumlar burada okunabilir. Yanıt vermek için Issue’ı GitHub’da aç.',
    edited: 'düzenlendi',
    noComments: 'Henüz yorum yok.',
    emptyComment: 'Bu yorumda metin yok.',
    commentsLoadError: 'Yorumlar yüklenemedi.',
    loadingComments: 'Yorumlar yükleniyor…',
    loadMoreComments: 'Daha fazla yorum yükle',
    loadingMoreComments: 'Yorumlar yükleniyor…',
    replyOnGitHub: 'GitHub’da yanıtla',
    issueDetails: 'Issue ayrıntıları',
    assignees: 'Atananlar',
    noAssignees: 'Atanan yok',
    milestone: 'Milestone',
    noMilestone: 'Milestone yok',
    dueDate: 'Son tarih',
    viewIssue: 'Detayları gör',
    loadMore: 'Daha fazla Issue yükle',
    loadingMore: 'Yükleniyor…',
    resultCap: 'GitHub Search en fazla ilk 1.000 sonucu döndürür.',
    quickFilters: 'Hızlı filtreler',
    filterDescription: 'Sonuçları repository, dil, label ve duruma göre daralt.',
    applyFilters: 'Filtreleri uygula',
    supportKicker: 'KATKI REHBERİ',
    backToResults: 'Issue listesine dön',
    issueDescription: 'Issue açıklaması',
    needHelp: 'Bu Issue’ya nasıl katkı verebilirim?',
    helpIntro:
      'Issue üzerinde çalışmaya başlamadan önce şu adımları izle.',
    helpStepOne: 'Açıklamayı ve mevcut tartışmayı incele.',
    helpStepTwo: 'Kod yazmadan önce repository katkı rehberini oku.',
    helpStepThree: 'Değişikliğini test et ve ardından Pull Request aç.',
    contributionChecklistTitle: 'Katkı kontrol listen',
    checklistReview: 'Issue’ı ve mevcut tartışmayı incele',
    checklistGuidelines: 'Repository katkı rehberini oku',
    checklistTest: 'Pull Request açmadan önce değişikliğini test et',
    checklistStorageError: 'Kontrol listesi bu tarayıcıya kaydedilemedi.',
    githubIssue: 'GitHub’da aç',
    issueNotFound: 'Bu Issue bulunamadı. Silinmiş veya private olabilir.',
    detailLoadError: 'Bu Issue yüklenemedi.',
    draftLabel: 'Maintainer’lara mesaj taslağı',
    draftPlaceholder:
      'Merhaba, bu Issue üzerinde çalışmak istiyorum. Önerdiğim yaklaşım…',
    draftNote: 'Bu metin yalnızca panoya kopyalanır; GitHub’a gönderilmez.',
    copyDraft: 'Taslağı kopyala',
    draftCopied: 'Taslak kopyalandı. Hazır olduğunda GitHub tartışmasına yapıştır.',
    copyDraftError: 'Panoya erişilemiyor. Taslağı seçip kendin kopyalayabilirsin.',
    checklistKicker: 'KATKI KONTROL LİSTESİ',
    checklistTitle: 'İlk katkını yap.',
    checklistDescription:
      'Her repository’nin süreci farklıdır. Başlamadan önce projenin katkı rehberini (CONTRIBUTING) kontrol et.',
    stepOneTitle: 'Issue’ı oku',
    stepOneDescription:
      'Beklentileri, tartışmayı ve repository yönergelerini incele.',
    stepTwoTitle: 'Başlamadan önce yorum yaz',
    stepTwoDescription:
      'Issue üzerinde çalışacağını maintainer’lara bildir.',
    stepThreeTitle: 'Test et ve PR aç',
    stepThreeDescription:
      'Projenin katkı rehberini izle ve değişikliklerini doğrula.',
    footer:
      'Issue’lar herkese açıktır. Senin adına comment veya Pull Request gönderilmez.',
    languageToggle: 'Dil',
    skipToContent: 'Ana içeriğe geç',
    invalidRepository: 'Repository biçimi sahip/proje olmalı.',
    longQuery: 'GitHub arama sorgusu en fazla 256 karakter olabilir.',
    unexpectedResponse: 'GitHub beklenmeyen bir yanıt gönderdi. Tekrar dene.',
    networkError:
      'GitHub’a ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.',
    invalidResponse: 'GitHub geçersiz bir yanıt gönderdi. Daha sonra tekrar dene.',
    unexpectedError: 'Issue’lar yüklenirken beklenmeyen bir hata oluştu.',
    rateLimit: 'GitHub API istek sınırına ulaşıldı. {reset} sonrasında tekrar dene.',
    invalidQuery:
      'GitHub bu arama sorgusunu çözemedi. Daha kısa veya basit bir sorgu dene.',
    repositoryNotFound:
      'Repository bulunamadı veya private. sahip/proje bilgisini kontrol et.',
    forbidden: 'GitHub bu aramaya izin vermedi. Daha sonra tekrar dene.',
    requestFailed: 'GitHub isteği başarısız oldu',
    tryAgain: 'Daha sonra tekrar dene.',
    unknownTime: 'zaman bilinmiyor',
    now: 'şimdi',
  },
} as const

type Copy = (typeof copy)[Locale]

function isGitHubUser(value: unknown): value is GitHubUser {
  return (
    isRecord(value) &&
    typeof value.login === 'string' &&
    typeof value.avatar_url === 'string' &&
    value.avatar_url.startsWith('https://avatars.githubusercontent.com/') &&
    typeof value.html_url === 'string' &&
    value.html_url.startsWith('https://github.com/')
  )
}

function isGitHubMilestone(value: unknown): value is GitHubMilestone {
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

function isGitHubIssueComment(value: unknown): value is GitHubIssueComment {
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

function isGitHubIssueCommentResponse(
  value: unknown,
): value is GitHubIssueComment[] {
  return Array.isArray(value) && value.every(isGitHubIssueComment)
}

function getLinkedPullRequests(value: unknown): GitHubPullRequestSummary[] | null {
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

interface IssueAuthorProps {
  user: GitHubUser | null | undefined
  t: Copy
  className?: string
  prefix?: string
}

interface GitHubProfileLinkProps {
  user: GitHubUser
  className?: string
}

function GitHubProfileLink({ user, className = '' }: GitHubProfileLinkProps) {
  return (
    <a
      className={`github-profile-link ${className}`}
      href={user.html_url}
      target="_blank"
      rel="noopener noreferrer"
    >
      <img src={user.avatar_url} alt="" loading="lazy" decoding="async" />
      <span>@{user.login}</span>
    </a>
  )
}

function IssueAuthor({
  user,
  t,
  className = '',
  prefix,
}: IssueAuthorProps) {
  return (
    <span className={`issue-author ${className}`}>
      {user ? (
        <>
          {(prefix || t.openedBy) && <span>{prefix || t.openedBy}</span>}
          <GitHubProfileLink user={user} />
        </>
      ) : (
        <span>{t.unknownAuthor}</span>
      )}
    </span>
  )
}

interface RepositoryContextProps {
  owner: string
  repository: string
  locale: Locale
  now: number
  t: Copy
}

type RepositoryContextState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      repository: GitHubRepository
      readmeUrl: string
      contributingUrl: string
    }

function getCommunityFileUrl(value: unknown) {
  return (
    isRecord(value) &&
    typeof value.html_url === 'string' &&
    value.html_url.startsWith('https://github.com/')
  )
    ? value.html_url
    : null
}

function RepositoryContext({
  owner,
  repository,
  locale,
  now,
  t,
}: RepositoryContextProps) {
  const [context, setContext] = useState<RepositoryContextState>({
    status: 'loading',
  })
  const [retryCount, setRetryCount] = useState(0)
  const localeRef = useRef(locale)

  useEffect(() => {
    localeRef.current = locale
  }, [locale])

  useEffect(() => {
    const controller = new AbortController()
    const repositoryPath = `${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`

    const loadContext = async () => {
      try {
        const [repositoryResponse, communityResponse] = await Promise.all([
          fetchGitHubResponse(
            `https://api.github.com/repos/${repositoryPath}`,
            {
              headers: { Accept: 'application/vnd.github+json' },
              signal: controller.signal,
            },
            repositoryApiCacheTime,
          ),
          fetchGitHubResponse(
            `https://api.github.com/repos/${repositoryPath}/community/profile`,
            {
              headers: { Accept: 'application/vnd.github+json' },
              signal: controller.signal,
            },
            repositoryApiCacheTime,
          ),
        ])

        if (!repositoryResponse.ok) {
          throw new Error(
            await getSearchError(repositoryResponse, localeRef.current),
          )
        }

        const repositoryResult: unknown = await repositoryResponse.json()
        if (!isGitHubRepository(repositoryResult)) {
          throw new Error(copy[localeRef.current].invalidResponse)
        }

        let communityProfile: GitHubCommunityProfile | null = null
        if (communityResponse.ok) {
          const profileResult: unknown = await communityResponse.json()
          if (!isGitHubCommunityProfile(profileResult)) {
            throw new Error(copy[localeRef.current].invalidResponse)
          }
          communityProfile = profileResult
        } else if (communityResponse.status !== 404) {
          throw new Error(
            await getSearchError(communityResponse, localeRef.current),
          )
        }

        const files = communityProfile?.files
        setContext({
          status: 'ready',
          repository: repositoryResult,
          readmeUrl:
            getCommunityFileUrl(files?.readme) ??
            `${repositoryResult.html_url}#readme`,
          contributingUrl:
            getCommunityFileUrl(files?.contributing) ??
            `${repositoryResult.html_url}/community`,
        })
      } catch (caughtError) {
        if (controller.signal.aborted) return
        const currentCopy = copy[localeRef.current]
        setContext({
          status: 'error',
          message:
            caughtError instanceof TypeError
              ? currentCopy.networkError
              : caughtError instanceof SyntaxError
                ? currentCopy.invalidResponse
                : caughtError instanceof Error
                  ? caughtError.message
                  : currentCopy.repositoryError,
        })
      }
    }

    void loadContext()
    return () => controller.abort()
  }, [owner, repository, retryCount])

  return (
    <section className="repository-context-card">
      <h2><span className="heading-emoji" aria-hidden="true">📦</span>{t.repositoryContext}</h2>
      {context.status === 'loading' ? (
        <p className="repository-context-state" role="status">
          <span className="loading-spinner" aria-hidden="true" />
          {t.repositoryLoading}
        </p>
      ) : context.status === 'error' ? (
        <div className="repository-context-error" role="alert">
          <p>{context.message}</p>
          <button
            type="button"
            onClick={() => {
              setContext({ status: 'loading' })
              setRetryCount((count) => count + 1)
            }}
          >
            {t.retry}
          </button>
        </div>
      ) : (
        <>
          <p className="repository-description">
            {context.repository.description || t.noRepositoryDescription}
          </p>
          <dl className="repository-stats">
            <div>
              <dt>{t.repositoryLanguage}</dt>
              <dd>{context.repository.language || t.languageUnknown}</dd>
            </div>
            <div>
              <dt>{t.repositoryStars}</dt>
              <dd>
                {new Intl.NumberFormat(locale).format(
                  context.repository.stargazers_count,
                )}
              </dd>
            </div>
            <div>
              <dt>{t.repositoryUpdated}</dt>
              <dd>
                {formatRelativeTime(context.repository.updated_at, locale, now)}
              </dd>
            </div>
          </dl>
          <div className="repository-guide-links">
            <a href={context.readmeUrl} target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">📘</span> {t.repositoryReadme}{' '}
              <span aria-hidden="true">↗</span>
            </a>
            <a
              href={context.contributingUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span aria-hidden="true">🤝</span> {t.repositoryContributing}{' '}
              <span aria-hidden="true">↗</span>
            </a>
          </div>
        </>
      )}
    </section>
  )
}

interface LinkedWorkProps {
  owner: string
  repository: string
  issueNumber: number
  locale: Locale
  t: Copy
}

type LinkedWorkState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; pullRequests: GitHubPullRequestSummary[] }

function LinkedWork({
  owner,
  repository,
  issueNumber,
  locale,
  t,
}: LinkedWorkProps) {
  const [state, setState] = useState<LinkedWorkState>({ status: 'loading' })
  const [retryCount, setRetryCount] = useState(0)
  const localeRef = useRef(locale)

  useEffect(() => {
    localeRef.current = locale
  }, [locale])

  useEffect(() => {
    const controller = new AbortController()
    const repositoryPath = `${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`
    const url = `https://api.github.com/repos/${repositoryPath}/issues/${issueNumber}/timeline?per_page=100`

    const loadLinkedWork = async () => {
      try {
        const response = await fetchGitHubResponse(
          url,
          {
            headers: { Accept: 'application/vnd.github+json' },
            signal: controller.signal,
          },
        )
        if (!response.ok) {
          throw new Error(await getSearchError(response, localeRef.current))
        }

        const result: unknown = await response.json()
        const pullRequests = getLinkedPullRequests(result)
        if (!pullRequests) {
          throw new Error(copy[localeRef.current].invalidResponse)
        }
        setState({ status: 'ready', pullRequests })
      } catch (caughtError) {
        if (controller.signal.aborted) return
        const currentCopy = copy[localeRef.current]
        setState({
          status: 'error',
          message:
            caughtError instanceof TypeError
              ? currentCopy.networkError
              : caughtError instanceof SyntaxError
                ? currentCopy.invalidResponse
                : caughtError instanceof Error
                  ? caughtError.message
                  : currentCopy.timelineError,
        })
      }
    }

    void loadLinkedWork()
    return () => controller.abort()
  }, [owner, repository, issueNumber, retryCount])

  return (
    <section className="linked-work-card">
      <h2><span className="heading-emoji" aria-hidden="true">🔗</span>{t.relatedWork}</h2>
      {state.status === 'loading' ? (
        <p className="repository-context-state" role="status">
          <span className="loading-spinner" aria-hidden="true" />
          {t.timelineLoading}
        </p>
      ) : state.status === 'error' ? (
        <div className="repository-context-error" role="alert">
          <p>{state.message}</p>
          <button
            type="button"
            onClick={() => {
              setState({ status: 'loading' })
              setRetryCount((count) => count + 1)
            }}
          >
            {t.retry}
          </button>
        </div>
      ) : state.pullRequests.length === 0 ? (
        <p className="linked-work-empty">{t.noLinkedPullRequests}</p>
      ) : (
        <ul className="linked-pr-list">
          {state.pullRequests.map((pullRequest) => (
            <li key={pullRequest.number}>
              <a
                href={pullRequest.html_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>#{pullRequest.number} {pullRequest.title}</span>
                <span
                  className={`linked-pr-state linked-pr-state-${pullRequest.state}`}
                >
                  {pullRequest.state === 'open'
                    ? t.openPullRequest
                    : t.closedPullRequest}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const relativeTimeUnits: {
  unit: Intl.RelativeTimeFormatUnit
  milliseconds: number
}[] = [
  { unit: 'year', milliseconds: 31_536_000_000 },
  { unit: 'month', milliseconds: 2_592_000_000 },
  { unit: 'week', milliseconds: 604_800_000 },
  { unit: 'day', milliseconds: 86_400_000 },
  { unit: 'hour', milliseconds: 3_600_000 },
  { unit: 'minute', milliseconds: 60_000 },
  { unit: 'second', milliseconds: 1_000 },
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isGitHubReactions(value: unknown): value is GitHubReactions {
  return (
    isRecord(value) &&
    typeof value.total_count === 'number' &&
    Number.isFinite(value.total_count)
  )
}

function isGitHubIssue(value: unknown): value is GitHubIssue {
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

function isGitHubRepository(value: unknown): value is GitHubRepository {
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

function isGitHubCommunityProfile(
  value: unknown,
): value is GitHubCommunityProfile {
  return (
    isRecord(value) &&
    (value.files === undefined ||
      value.files === null ||
      isRecord(value.files))
  )
}

interface SavedIssuesState {
  items: GitHubIssue[]
  storageError: boolean
}

interface SavedSearchesState {
  items: SavedSearch[]
  storageError: boolean
}

interface UserPreferencesState {
  value: UserPreferences
  storageError: boolean
}

function readSavedIssues(): SavedIssuesState {
  let serialized: string | null
  try {
    serialized = window.localStorage.getItem(savedIssuesStorageKey)
  } catch {
    return { items: [], storageError: true }
  }

  if (!serialized) return { items: [], storageError: false }

  try {
    const parsed: unknown = JSON.parse(serialized)
    if (!Array.isArray(parsed)) return { items: [], storageError: true }

    const items = parsed.filter(isGitHubIssue)
    return { items, storageError: items.length !== parsed.length }
  } catch {
    return { items: [], storageError: true }
  }
}

const defaultContributionChecklist: ContributionChecklist = {
  reviewIssue: false,
  readGuidelines: false,
  testChange: false,
}

function isContributionChecklist(
  value: unknown,
): value is ContributionChecklist {
  return (
    isRecord(value) &&
    typeof value.reviewIssue === 'boolean' &&
    typeof value.readGuidelines === 'boolean' &&
    typeof value.testChange === 'boolean'
  )
}

function readContributionChecklist(issueUrl: string): ContributionChecklistState {
  try {
    const serialized = window.localStorage.getItem(
      `${contributionChecklistStoragePrefix}${issueUrl}`,
    )
    if (!serialized) {
      return { value: defaultContributionChecklist, storageError: false }
    }

    const parsed: unknown = JSON.parse(serialized)
    if (!isContributionChecklist(parsed)) {
      return { value: defaultContributionChecklist, storageError: true }
    }

    return { value: parsed, storageError: false }
  } catch {
    return { value: defaultContributionChecklist, storageError: true }
  }
}

function isStoredIssueFilters(value: unknown): value is StoredIssueFilters {
  return (
    isRecord(value) &&
    typeof value.query === 'string' &&
    typeof value.repository === 'string' &&
    typeof value.language === 'string' &&
    typeof value.label === 'string' &&
    (value.unassignedOnly === undefined ||
      typeof value.unassignedOnly === 'boolean') &&
    (value.hideStale === undefined || typeof value.hideStale === 'boolean') &&
    (value.excludeLabels === undefined ||
      typeof value.excludeLabels === 'string') &&
    (value.state === 'open' || value.state === 'closed' || value.state === 'all') &&
    (value.sort === 'updated' ||
      value.sort === 'created' ||
      value.sort === 'comments' ||
      value.sort === 'reactions' ||
      value.sort === 'fit') &&
    (value.order === 'asc' || value.order === 'desc')
  )
}

function isSavedSearch(value: unknown): value is StoredSavedSearch {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    isStoredIssueFilters(value.filters)
  )
}

function normalizeStoredIssueFilters(
  filters: StoredIssueFilters,
): IssueFilters {
  return {
    ...filters,
    unassignedOnly: filters.unassignedOnly ?? false,
    hideStale: filters.hideStale ?? false,
    excludeLabels: filters.excludeLabels ?? '',
  }
}

function readSavedSearches(): SavedSearchesState {
  let serialized: string | null
  try {
    serialized = window.localStorage.getItem(savedSearchesStorageKey)
  } catch {
    return { items: [], storageError: true }
  }

  if (!serialized) return { items: [], storageError: false }

  try {
    const parsed: unknown = JSON.parse(serialized)
    if (!Array.isArray(parsed)) return { items: [], storageError: true }

    const storedItems = parsed
      .filter(isSavedSearch)
      .slice(0, maxSavedSearches)
    const items = storedItems.map((item) => ({
      ...item,
      filters: normalizeStoredIssueFilters(item.filters),
    }))
    return { items, storageError: storedItems.length !== parsed.length }
  } catch {
    return { items: [], storageError: true }
  }
}

const defaultUserPreferences: UserPreferences = {
  preferredLanguage: '',
  experienceLevel: 'any',
}

function readUserPreferences(): UserPreferencesState {
  let serialized: string | null
  try {
    serialized = window.localStorage.getItem(userPreferencesStorageKey)
  } catch {
    return { value: defaultUserPreferences, storageError: true }
  }

  if (!serialized) return { value: defaultUserPreferences, storageError: false }

  try {
    const parsed: unknown = JSON.parse(serialized)
    if (
      !isRecord(parsed) ||
      typeof parsed.preferredLanguage !== 'string' ||
      (parsed.experienceLevel !== 'any' &&
        parsed.experienceLevel !== 'beginner' &&
        parsed.experienceLevel !== 'experienced')
    ) {
      return { value: defaultUserPreferences, storageError: true }
    }

    return {
      value: {
        preferredLanguage: parsed.preferredLanguage,
        experienceLevel: parsed.experienceLevel,
      },
      storageError: false,
    }
  } catch {
    return { value: defaultUserPreferences, storageError: true }
  }
}

type IssueSignal =
  | 'beginner'
  | 'helpWanted'
  | 'unassigned'
  | 'assigned'
  | 'stale'
  | 'closed'
  | 'noLabels'

function getIssueSignals(issue: GitHubIssue, now: number): IssueSignal[] {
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

function getIssueSignalLabel(signal: IssueSignal, t: Copy) {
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

const signalEmoji: Record<IssueSignal, string> = {
  beginner: '🌱',
  helpWanted: '🙋',
  unassigned: '✅',
  assigned: '👤',
  stale: '💤',
  closed: '🔒',
  noLabels: '🏷️',
}

function sortIssuesByFit(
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

function getRecommendationScore(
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

function getSimilarIssues(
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

function getIssueLabelStyle(color?: string): CSSProperties {
  if (!color || !/^[\da-f]{6}$/i.test(color)) return {}

  const labelColor = `#${color}`
  return {
    borderColor: `color-mix(in srgb, ${labelColor} 45%, #30363d)`,
    color: `color-mix(in srgb, ${labelColor} 78%, white)`,
    backgroundColor: `color-mix(in srgb, ${labelColor} 16%, #161b22)`,
  }
}

function isGitHubSearchResponse(value: unknown): value is GitHubSearchResponse {
  return (
    isRecord(value) &&
    typeof value.total_count === 'number' &&
    Number.isFinite(value.total_count) &&
    value.total_count >= 0 &&
    Array.isArray(value.items) &&
    value.items.every(isGitHubIssue)
  )
}

function getRepositoryName(repositoryUrl: string) {
  return repositoryUrl.split('/').filter(Boolean).slice(-2).join('/')
}

function issueMatchesRoute(issue: GitHubIssue, route: IssueRoute) {
  return (
    issue.number === route.number &&
    getRepositoryName(issue.repository_url).toLowerCase() ===
      `${route.owner}/${route.repository}`.toLowerCase()
  )
}

function findCachedIssueForRoute(route: IssueRoute) {
  for (const [key, cached] of githubResponseCache) {
    if (!key.startsWith('GET:https://api.github.com/search/issues?')) continue

    try {
      const result: unknown = JSON.parse(cached.body)
      if (!isRecord(result) || !Array.isArray(result.items)) continue
      const issue = result.items.find(
        (item): item is GitHubIssue =>
          isGitHubIssue(item) && issueMatchesRoute(item, route),
      )
      if (issue) return issue
    } catch {
      continue
    }
  }
  return null
}

function hasStaleCachedIssueForRoute(route: IssueRoute) {
  for (const [key, cached] of githubResponseCache) {
    if (!key.startsWith('GET:https://api.github.com/search/issues?')) continue
    if (cached.expiresAt > Date.now()) continue

    try {
      const result: unknown = JSON.parse(cached.body)
      if (
        isRecord(result) &&
        Array.isArray(result.items) &&
        result.items.some(
          (item) => isGitHubIssue(item) && issueMatchesRoute(item, route),
        )
      ) {
        return true
      }
    } catch {
      continue
    }
  }
  return false
}

function getIssueExcerpt(markdown: string, limit = 220) {
  const text = markdown
    // Issue templates often contain HTML comments and tags; they are not
    // shown on GitHub, so they should not appear in the excerpt either.
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    // Markdown escapes such as \` or \* show the character itself.
    .replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>+\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  return text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text
}

function parseIssueHash(hash: string): IssueRoute | null {
  const match = hash.match(/^#\/issue\/([^/]+)\/([^/]+)\/(\d+)$/)
  if (!match) return null

  try {
    const owner = decodeURIComponent(match[1])
    const repository = decodeURIComponent(match[2])
    const number = Number(match[3])

    // Only accept names GitHub itself allows, so a crafted link cannot turn
    // "..", slashes or other characters into a different API path.
    if (
      !gitHubOwnerPattern.test(owner) ||
      !gitHubRepositoryPattern.test(repository) ||
      repository === '.' ||
      repository === '..' ||
      !Number.isSafeInteger(number) ||
      number < 1
    ) {
      return null
    }

    return { owner, repository, number }
  } catch {
    return null
  }
}

const gitHubOwnerPattern = /^[a-z\d](?:[a-z\d-]{0,38})$/i
const gitHubRepositoryPattern = /^[\w.-]{1,100}$/

const allowedMarkdownProtocols = new Set(['http:', 'https:', 'mailto:'])

// Resolves Markdown links against github.com and drops anything that is not
// http(s) or mailto, so rendered Issue text cannot point at script URLs or at
// paths on this site.
function transformMarkdownUrl(url: string) {
  try {
    const resolved = new URL(url, 'https://github.com/')
    return allowedMarkdownProtocols.has(resolved.protocol) ? resolved.href : ''
  } catch {
    return ''
  }
}

function clampUrlParam(value: string | null, maxLength = 200) {
  return value === null ? null : value.slice(0, maxLength)
}

function formatRelativeTime(date: string, locale: Locale, now: number) {
  const timestamp = Date.parse(date)
  if (Number.isNaN(timestamp)) return copy[locale].unknownTime

  const difference = now - timestamp
  const formatter = new Intl.RelativeTimeFormat(
    locale === 'tr' ? 'tr-TR' : 'en',
    { numeric: 'auto' },
  )

  if (Math.abs(difference) < 30_000) return copy[locale].now

  const unit =
    relativeTimeUnits.find(
      (candidate) => Math.abs(difference) >= candidate.milliseconds,
    ) ?? relativeTimeUnits[relativeTimeUnits.length - 1]

  return formatter.format(
    Math.round(-difference / unit.milliseconds),
    unit.unit,
  )
}

function formatAbsoluteTime(date: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(date))
}

function buildGitHubQuery(filters: IssueFilters) {
  const queryParts = [filters.query.trim()].filter(Boolean)

  queryParts.push('is:issue')
  if (filters.state !== 'all') queryParts.push(`is:${filters.state}`)
  if (filters.unassignedOnly) queryParts.push('no:assignee')
  if (filters.hideStale) {
    const updatedAfter = new Date(Date.now() - staleIssueThreshold)
      .toISOString()
      .slice(0, 10)
    queryParts.push(`updated:>${updatedAfter}`)
  }
  if (filters.repository) queryParts.push(`repo:${filters.repository}`)
  if (filters.language) queryParts.push(`language:${filters.language}`)
  const escapeLabel = (value: string) =>
    value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  if (filters.label) queryParts.push(`label:"${escapeLabel(filters.label)}"`)
  filters.excludeLabels
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .forEach((item) => {
      queryParts.push(`-label:"${escapeLabel(item)}"`)
    })

  return queryParts.join(' ')
}

async function getSearchError(response: Response, locale: Locale) {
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

interface IssueCommentsProps {
  issueUrl: string
  totalComments: number
  comments: GitHubIssueComment[]
  commentsLoading: boolean
  commentsLoadingMore: boolean
  commentsError: string
  canLoadMore: boolean
  locale: Locale
  now: number
  t: Copy
  onLoadMore: () => void
  onRetry: () => void
}

function IssueComments({
  issueUrl,
  totalComments,
  comments,
  commentsLoading,
  commentsLoadingMore,
  commentsError,
  canLoadMore,
  locale,
  now,
  t,
  onLoadMore,
  onRetry,
}: IssueCommentsProps) {
  return (
    <section className="conversation-section" aria-labelledby="conversation-title">
      <div className="conversation-heading">
        <div>
          <p className="section-kicker">{t.conversationTitle}</p>
          <h2 id="conversation-title"><span className="heading-emoji" aria-hidden="true">💬</span>{t.commentsHeading}</h2>
        </div>
        <span className="conversation-count">
          {totalComments} {totalComments === 1 ? t.comment : t.comments}
        </span>
      </div>
      <div className="conversation-tools">
        <p>{t.conversationNote}</p>
        <a
          href={issueUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="reply-on-github"
        >
          {t.replyOnGitHub}
          <span aria-hidden="true">↗</span>
        </a>
      </div>

      {commentsLoading && (
        <div className="comments-loading" role="status">
          <div className="loading-caption">
            <span className="loading-spinner" aria-hidden="true" />
            {t.loadingComments}
          </div>
          <div className="comment-skeleton" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>
      )}

      {commentsError && (
        <div className="comment-error" role="alert">
          <span>{commentsError}</span>
          <button type="button" onClick={onRetry}>
            {t.retry}
          </button>
        </div>
      )}

      {!commentsLoading && !commentsError && comments.length === 0 && (
        <div className="comments-empty">{t.noComments}</div>
      )}

      {comments.length > 0 && (
        <ol className="comment-list">
          {comments.map((comment) => (
            <li className="comment-item" key={comment.id}>
              <span className="comment-timeline-dot" aria-hidden="true" />
              <article className="comment-card">
                <header className="comment-header">
                  <IssueAuthor
                    user={comment.user}
                    t={t}
                    prefix={t.commentedBy}
                    className="comment-author"
                  />
                  <a
                    href={comment.html_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="comment-date"
                    title={`${t.opened} ${formatAbsoluteTime(comment.created_at, locale)}`}
                  >
                    {formatRelativeTime(comment.created_at, locale, now)}
                  </a>
                  {comment.updated_at !== comment.created_at && (
                    <span className="comment-edited">{t.edited}</span>
                  )}
                </header>
                <div className="comment-body">
                  {comment.body?.trim() ? (
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      urlTransform={transformMarkdownUrl}
                      components={{
                        a: ({ href, children }) => (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer nofollow ugc"
                          >
                            {children}
                          </a>
                        ),
                        img: ({ alt }) => (
                          <span className="blocked-image-label">
                            {alt || 'Image'}
                          </span>
                        ),
                      }}
                    >
                      {comment.body}
                    </ReactMarkdown>
                  ) : (
                    t.emptyComment
                  )}
                </div>
              </article>
            </li>
          ))}
        </ol>
      )}

      {!commentsError && canLoadMore && (
        <button
          className="load-comments-button"
          type="button"
          disabled={commentsLoadingMore}
          onClick={onLoadMore}
        >
          {commentsLoadingMore ? t.loadingMoreComments : t.loadMoreComments}
        </button>
      )}
    </section>
  )
}

interface IssueDetailProps {
  issue: GitHubIssue
  isSaved: boolean
  savedStorageError: boolean
  similarIssues: GitHubIssue[]
  comments: GitHubIssueComment[]
  onOpenIssue: (issue: GitHubIssue) => void
  onToggleSaved: (issue: GitHubIssue) => void
  commentsLoading: boolean
  commentsLoadingMore: boolean
  commentsError: string
  canLoadMoreComments: boolean
  locale: Locale
  now: number
  t: Copy
  onBack: () => void
  onLoadMoreComments: () => void
  onRetryComments: () => void
}

function IssueDetail({
  issue,
  isSaved,
  savedStorageError,
  similarIssues,
  comments,
  onOpenIssue,
  onToggleSaved,
  commentsLoading,
  commentsLoadingMore,
  commentsError,
  canLoadMoreComments,
  locale,
  now,
  t,
  onBack,
  onLoadMoreComments,
  onRetryComments,
}: IssueDetailProps) {
  const [draft, setDraft] = useState('')
  const [draftMessage, setDraftMessage] = useState<'copied' | 'failed' | ''>('')
  const [checklistState, setChecklistState] = useState(() =>
    readContributionChecklist(issue.html_url),
  )
  const signals = getIssueSignals(issue, now)
  const latestLoadedComment = comments.reduce<GitHubIssueComment | null>(
    (latest, comment) =>
      !latest || Date.parse(comment.created_at) > Date.parse(latest.created_at)
        ? comment
        : latest,
    null,
  )
  const [owner, repositoryName] = getRepositoryName(issue.repository_url).split('/')
  const alerts = signals.filter(
    (signal) => signal === 'closed' || signal === 'stale' || signal === 'noLabels',
  )

  const copyDraft = async () => {
    if (!draft.trim()) return

    try {
      await navigator.clipboard.writeText(draft.trim())
      setDraftMessage('copied')
    } catch {
      setDraftMessage('failed')
    }
  }

  const toggleChecklistItem = (key: keyof ContributionChecklist) => {
    const nextChecklist = {
      ...checklistState.value,
      [key]: !checklistState.value[key],
    }
    try {
      window.localStorage.setItem(
        `${contributionChecklistStoragePrefix}${issue.html_url}`,
        JSON.stringify(nextChecklist),
      )
      setChecklistState({ value: nextChecklist, storageError: false })
    } catch {
      setChecklistState({ value: nextChecklist, storageError: true })
    }
  }

  return (
    <section className="issue-detail-page">
      <button className="back-button" type="button" onClick={onBack}>
        <span aria-hidden="true">←</span>
        {t.backToResults}
      </button>

      <div className="detail-heading">
        <div className="detail-repository">
          <a
            href={`https://github.com/${owner}/${repositoryName}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {owner}/{repositoryName}
          </a>
          <span>/</span>
          <span>#{issue.number}</span>
          <span className={`state-pill state-${issue.state}`}>
            {issue.state === 'open' ? t.open : t.closed}
          </span>
        </div>
        <h1 className="detail-title">{issue.title}</h1>
        <IssueAuthor
          user={issue.user}
          t={t}
          className="detail-issue-author"
        />
        <div className="detail-time-list">
          <span
            className="time-chip time-chip-opened"
            title={`${t.opened} ${formatAbsoluteTime(issue.created_at, locale)}`}
          >
            <span className="time-chip-icon" aria-hidden="true">🕒</span>
            {t.opened} {formatRelativeTime(issue.created_at, locale, now)}
          </span>
          <span
            className="time-chip time-chip-updated"
            title={`${t.updated} ${formatAbsoluteTime(issue.updated_at, locale)}`}
          >
            <span className="time-chip-icon" aria-hidden="true">🔄</span>
            {t.updated} {formatRelativeTime(issue.updated_at, locale, now)}
          </span>
          <span className="time-chip time-chip-comments">
            <span aria-hidden="true">💬</span>
            {issue.comments} {issue.comments === 1 ? t.comment : t.comments}
          </span>
          {issue.reactions && issue.reactions.total_count > 0 && (
            <span className="time-chip time-chip-reactions">
              <span aria-hidden="true">❤️</span>{' '}
              {new Intl.NumberFormat(locale).format(
                issue.reactions.total_count,
              )}{' '}
              {t.reactions}
            </span>
          )}
        </div>
        <div className="detail-save-row">
          <button
            className={`save-issue-button${isSaved ? ' is-saved' : ''}`}
            type="button"
            onClick={() => onToggleSaved(issue)}
          >
            <span aria-hidden="true">{isSaved ? '⭐' : '☆'}</span>
            {isSaved ? t.removeSavedIssue : t.saveIssue}
          </button>
          {savedStorageError && (
            <p className="saved-storage-error" role="alert">
              {t.savedStorageError}
            </p>
          )}
        </div>
        {issue.labels.length > 0 && (
          <div className="label-list detail-labels">
            {issue.labels.map((item) => (
              <span
                className="issue-label"
                key={item.name}
                style={getIssueLabelStyle(item.color)}
              >
                {item.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {alerts.length > 0 && (
        <section className="issue-alerts" aria-label={t.contributionSignals}>
          <h2><span className="heading-emoji" aria-hidden="true">⚠️</span>{t.contributionSignals}</h2>
          <ul>
            {alerts.map((signal) => (
              <li
                className={`issue-alert issue-alert-${signal}`}
                key={signal}
              >
                {signal === 'closed'
                  ? t.closedIssueAlert
                  : signal === 'stale'
                    ? t.staleIssueAlert
                    : t.noLabelsAlert}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="detail-layout">
        <div className="detail-main-column">
          <article className="issue-content-card">
            <div className="detail-card-header">
              <span><span className="heading-emoji" aria-hidden="true">📄</span>{t.issueDescription}</span>
              <a
                href={issue.html_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.githubIssue} <span aria-hidden="true">↗</span>
              </a>
            </div>
            <div className="detail-body">
              {issue.body?.trim() ? (
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  urlTransform={transformMarkdownUrl}
                  components={{
                    a: ({ href, children }) => (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer nofollow ugc"
                      >
                        {children}
                      </a>
                    ),
                    img: ({ alt }) => (
                      <span className="blocked-image-label">
                        {alt || 'Image'}
                      </span>
                    ),
                  }}
                >
                  {issue.body}
                </ReactMarkdown>
              ) : (
                t.noDescription
              )}
            </div>
          </article>

          <IssueComments
            issueUrl={issue.html_url}
            totalComments={issue.comments}
            comments={comments}
            commentsLoading={commentsLoading}
            commentsLoadingMore={commentsLoadingMore}
            commentsError={commentsError}
            canLoadMore={canLoadMoreComments}
            locale={locale}
            now={now}
            t={t}
            onLoadMore={onLoadMoreComments}
            onRetry={onRetryComments}
          />
        </div>

        <aside className="detail-sidebar">
          <RepositoryContext
            owner={owner}
            repository={repositoryName}
            locale={locale}
            now={now}
            t={t}
          />
          <LinkedWork
            owner={owner}
            repository={repositoryName}
            issueNumber={issue.number}
            locale={locale}
            t={t}
          />
          <section className="activity-summary-card" aria-labelledby="activity-summary-title">
            <h2 id="activity-summary-title"><span className="heading-emoji" aria-hidden="true">📊</span>{t.activitySummary}</h2>
            <dl>
              <div>
                <dt>{t.lastActivity}</dt>
                <dd
                  title={formatAbsoluteTime(issue.updated_at, locale)}
                >
                  {formatRelativeTime(issue.updated_at, locale, now)}
                </dd>
              </div>
              <div>
                <dt>{t.discussionSize}</dt>
                <dd>
                  {t.commentsLoaded
                    .replace('{loaded}', String(comments.length))
                    .replace('{total}', String(issue.comments))}
                </dd>
              </div>
              {latestLoadedComment && (
                <div>
                  <dt>{t.latestLoadedComment}</dt>
                  <dd>
                    @{latestLoadedComment.user?.login ?? t.unknownAuthor} ·{' '}
                    {formatRelativeTime(
                      latestLoadedComment.created_at,
                      locale,
                      now,
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </section>
          <section className="similar-issues-card" aria-labelledby="similar-issues-title">
            <h2 id="similar-issues-title"><span className="heading-emoji" aria-hidden="true">🧩</span>{t.similarIssues}</h2>
            {similarIssues.length ? (
              <ul>
                {similarIssues.map((similarIssue) => (
                  <li key={similarIssue.html_url}>
                    <button
                      type="button"
                      onClick={() => onOpenIssue(similarIssue)}
                    >
                      <span>
                        {getRepositoryName(similarIssue.repository_url)} #
                        {similarIssue.number}
                      </span>
                      <strong>{similarIssue.title}</strong>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{t.noSimilarIssues}</p>
            )}
          </section>
          <section className="issue-context-card">
            <h2><span className="heading-emoji" aria-hidden="true">📌</span>{t.issueDetails}</h2>
            <div className="issue-context-row">
              <span className="context-label">{t.assignees}</span>
              {issue.assignees?.length ? (
                <div className="assignee-list">
                  {issue.assignees.map((assignee) => (
                    <GitHubProfileLink
                      user={assignee}
                      key={assignee.login}
                    />
                  ))}
                </div>
              ) : (
                <span className="context-empty">{t.noAssignees}</span>
              )}
            </div>
            <div className="issue-context-row">
              <span className="context-label">{t.milestone}</span>
              {issue.milestone ? (
                <div className="milestone-detail">
                  <a
                    className="milestone-link"
                    href={issue.milestone.html_url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {issue.milestone.title}
                  </a>
                  {issue.milestone.due_on && (
                    <time
                      className="context-empty"
                      dateTime={issue.milestone.due_on}
                      title={formatAbsoluteTime(issue.milestone.due_on, locale)}
                    >
                      {t.dueDate}: {formatRelativeTime(issue.milestone.due_on, locale, now)}
                    </time>
                  )}
                </div>
              ) : (
                <span className="context-empty">{t.noMilestone}</span>
              )}
            </div>
          </section>

          <section className="support-card">
            <div className="support-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 3.5 14.2 9l5.8 2-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2L12 3.5Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" fill="currentColor" />
              </svg>
            </div>
            <p className="support-kicker">{t.supportKicker}</p>
            <h2><span className="heading-emoji" aria-hidden="true">🤝</span>{t.needHelp}</h2>
            <p className="support-description">{t.helpIntro}</p>
            <fieldset className="contribution-checklist">
              <legend>{t.contributionChecklistTitle}</legend>
              <label>
                <input
                  type="checkbox"
                  checked={checklistState.value.reviewIssue}
                  onChange={() => toggleChecklistItem('reviewIssue')}
                />
                <span>{t.checklistReview}</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={checklistState.value.readGuidelines}
                  onChange={() => toggleChecklistItem('readGuidelines')}
                />
                <span>{t.checklistGuidelines}</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={checklistState.value.testChange}
                  onChange={() => toggleChecklistItem('testChange')}
                />
                <span>{t.checklistTest}</span>
              </label>
            </fieldset>
            {checklistState.storageError && (
              <p className="checklist-storage-error" role="alert">
                {t.checklistStorageError}
              </p>
            )}

            <label className="draft-label" htmlFor="comment-draft">
              {t.draftLabel}
            </label>
            <textarea
              id="comment-draft"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                setDraftMessage('')
              }}
              placeholder={t.draftPlaceholder}
              rows={4}
            />
            <p className="draft-note">{t.draftNote}</p>
            <button
              className="copy-draft-button"
              type="button"
              disabled={!draft.trim()}
              onClick={() => void copyDraft()}
            >
              <span aria-hidden="true">📋</span> {t.copyDraft}
            </button>
            {draftMessage && (
              <p className="draft-status" role="status">
                {draftMessage === 'copied' ? t.draftCopied : t.copyDraftError}
              </p>
            )}
          </section>
        </aside>
      </div>
    </section>
  )
}

function App() {
  const [locale, setLocaleState] = useState<Locale>(readLocale)
  const setLocale = (nextLocale: Locale) => {
    setLocaleState(nextLocale)
    storeLocale(nextLocale)
  }
  const t = copy[locale]
  const [rateLimits, setRateLimits] = useState<RateLimitSnapshot>(
    () => latestRateLimits,
  )
  const [showingCachedData, setShowingCachedData] = useState(
    () => showingStaleCache,
  )
  const [preferencesState, setPreferencesState] =
    useState(readUserPreferences)
  const preferences = preferencesState.value
  const preferencesRef = useRef(preferences)
  const [initialUrlFilters] = useState(() =>
    readFiltersFromUrl(preferences.preferredLanguage),
  )
  const [query, setQuery] = useState(initialUrlFilters.query)
  const [repository, setRepository] = useState(initialUrlFilters.repository)
  const [language, setLanguage] = useState(initialUrlFilters.language)
  const [label, setLabel] = useState(initialUrlFilters.label)
  const [unassignedOnly, setUnassignedOnly] = useState(
    initialUrlFilters.unassignedOnly,
  )
  const [hideStale, setHideStale] = useState(initialUrlFilters.hideStale)
  const [excludeLabels, setExcludeLabels] = useState(
    initialUrlFilters.excludeLabels,
  )
  const [stateFilter, setStateFilter] = useState<IssueFilters['state']>(
    initialUrlFilters.state,
  )
  const [sort, setSort] = useState<IssueFilters['sort']>(initialUrlFilters.sort)
  const [order, setOrder] = useState<IssueFilters['order']>(initialUrlFilters.order)
  const [savedState, setSavedState] = useState(readSavedIssues)
  const initialIssueRoute = parseIssueHash(window.location.hash)
  const initialDetailIssue = initialIssueRoute
    ? savedState.items.find((issue) =>
        issueMatchesRoute(issue, initialIssueRoute),
      ) ?? findCachedIssueForRoute(initialIssueRoute)
    : null
  const [savedSearchState, setSavedSearchState] =
    useState(readSavedSearches)
  const [savedSearchName, setSavedSearchName] = useState('')
  const [selectedSavedSearchId, setSelectedSavedSearchId] = useState('')
  const [showSavedIssues, setShowSavedIssues] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [showBackToTop, setShowBackToTop] = useState(false)

  useEffect(() => {
    const updateBackToTop = () => setShowBackToTop(window.scrollY > 640)
    updateBackToTop()
    window.addEventListener('scroll', updateBackToTop, { passive: true })
    return () => window.removeEventListener('scroll', updateBackToTop)
  }, [])
  const [shareStatus, setShareStatus] = useState<'copied' | 'failed' | ''>('')
  const [issues, setIssues] = useState<GitHubIssue[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [loadedPages, setLoadedPages] = useState(0)
  const [searchedQuery, setSearchedQuery] = useState('')
  const [appliedFilters, setAppliedFilters] = useState(initialUrlFilters)
  const [failedPage, setFailedPage] = useState<number | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [issueRoute, setIssueRoute] = useState<IssueRoute | null>(
    initialIssueRoute,
  )
  const [detailIssue, setDetailIssue] = useState<GitHubIssue | null>(
    initialDetailIssue,
  )
  const [detailLoading, setDetailLoading] = useState(
    initialIssueRoute !== null && initialDetailIssue === null,
  )
  const [detailError, setDetailError] = useState('')
  const [detailReloadCounter, setDetailReloadCounter] = useState(0)
  const [issueComments, setIssueComments] = useState<GitHubIssueComment[]>([])
  const [commentsLoading, setCommentsLoading] = useState(
    initialIssueRoute !== null &&
      (initialDetailIssue === null || initialDetailIssue.comments > 0),
  )
  const [commentsLoadingMore, setCommentsLoadingMore] = useState(false)
  const [commentsError, setCommentsError] = useState('')
  const [commentsPage, setCommentsPage] = useState(0)
  const [hasMoreComments, setHasMoreComments] = useState(false)
  const [commentsReloadCounter, setCommentsReloadCounter] = useState(0)
  const activeRequest = useRef<AbortController | null>(null)
  const commentsRequest = useRef<AbortController | null>(null)
  const didAutoSearch = useRef(false)
  const issueHistoryDepth = useRef(0)
  const localeRef = useRef(locale)

  useEffect(() => subscribeToRateLimit(setRateLimits), [])
  useEffect(() => subscribeToStaleCache(setShowingCachedData), [])
  useEffect(() => {
    if (
      issueRoute &&
      detailIssue &&
      issueMatchesRoute(detailIssue, issueRoute) &&
      hasStaleCachedIssueForRoute(issueRoute)
    ) {
      announceStaleCacheUse()
    }
  }, [issueRoute, detailIssue])

  const fetchCommentsPage = useCallback(
    async (
      route: IssueRoute,
      page: number,
      signal: AbortSignal,
    ): Promise<GitHubCommentsPage> => {
      const params = new URLSearchParams({
        per_page: String(commentsPageSize),
        page: String(page),
      })
      const response = await fetchGitHubResponse(
        `https://api.github.com/repos/${encodeURIComponent(route.owner)}/${encodeURIComponent(route.repository)}/issues/${route.number}/comments?${params.toString()}`,
        {
          headers: { Accept: 'application/vnd.github+json' },
          signal,
        },
      )

      if (!response.ok) {
        throw new Error(await getSearchError(response, localeRef.current))
      }

      const result: unknown = await response.json()
      if (!isGitHubIssueCommentResponse(result)) {
        throw new Error(copy[localeRef.current].invalidResponse)
      }
      const links = response.headers.get('Link')
      return {
        items: result,
        hasNextPage: links
          ? links.split(',').some((link) => /;\s*rel="next"/.test(link))
          : result.length === commentsPageSize,
      }
    },
    [],
  )

  const searchIssues = useCallback(
    async (filters: IssueFilters, page = 1, forceRefresh = false) => {
      const currentCopy = copy[locale]
      const normalizedRepository = filters.repository
        .trim()
        .replace(/^https?:\/\/github\.com\//i, '')
        .replace(/\.git$/i, '')
        .split('/')
        .filter(Boolean)
        .slice(0, 2)
        .join('/')

      if (
        page === 1 &&
        normalizedRepository &&
        !/^[\w.-]+\/[\w.-]+$/.test(normalizedRepository)
      ) {
        activeRequest.current?.abort()
        activeRequest.current = null
        setIsLoading(false)
        setIsLoadingMore(false)
        setIssues([])
        setTotalCount(0)
        setLoadedPages(0)
        setFailedPage(null)
        setHasSearched(true)
        setError(currentCopy.invalidRepository)
        return
      }

      const applied = { ...filters, repository: normalizedRepository }
      const githubQuery = buildGitHubQuery(applied)

      if (page === 1 && githubQuery.length > 256) {
        activeRequest.current?.abort()
        activeRequest.current = null
        setIsLoading(false)
        setIsLoadingMore(false)
        setIssues([])
        setTotalCount(0)
        setLoadedPages(0)
        setFailedPage(null)
        setHasSearched(true)
        setError(currentCopy.longQuery)
        return
      }

      if (page === 1) {
        writeFiltersToUrl(applied)
        setShareStatus('')
        setShowSavedIssues(false)
      }

      activeRequest.current?.abort()
      const controller = new AbortController()
      activeRequest.current = controller
      setError('')
      setFailedPage(null)
      setHasSearched(true)

      if (page === 1) {
        setIsLoading(true)
        setIsLoadingMore(false)
        setIssues([])
        setTotalCount(0)
        setLoadedPages(0)
        setAppliedFilters(applied)
        setSearchedQuery(githubQuery)
      } else {
        setIsLoadingMore(true)
      }

      const params = new URLSearchParams({
        q: githubQuery,
        per_page: String(pageSize),
        page: String(page),
        sort: filters.sort === 'fit' ? 'updated' : filters.sort,
        order: filters.sort === 'fit' ? 'desc' : filters.order,
      })

      try {
        const response = await fetchGitHubResponse(
          `https://api.github.com/search/issues?${params.toString()}`,
          {
            headers: { Accept: 'application/vnd.github+json' },
            signal: controller.signal,
          },
          defaultApiCacheTime,
          forceRefresh,
        )

        if (!response.ok) {
          throw new Error(await getSearchError(response, locale))
        }

        const result: unknown = await response.json()
        if (!isGitHubSearchResponse(result)) {
          throw new Error(currentCopy.unexpectedResponse)
        }

        setIssues((currentIssues) => {
          if (page === 1) return result.items

          const existingUrls = new Set(
            currentIssues.map((issue) => issue.html_url),
          )
          return [
            ...currentIssues,
            ...result.items.filter(
              (issue) => !existingUrls.has(issue.html_url),
            ),
          ]
        })
        setTotalCount(result.total_count)
        setLoadedPages(page)
      } catch (caughtError) {
        if (controller.signal.aborted) return

        if (page === 1) {
          setIssues([])
          setTotalCount(0)
          setLoadedPages(0)
        }
        setFailedPage(page)
        setError(
          caughtError instanceof TypeError
            ? currentCopy.networkError
            : caughtError instanceof SyntaxError
              ? currentCopy.invalidResponse
              : caughtError instanceof Error
                ? caughtError.message
                : currentCopy.unexpectedError,
        )
      } finally {
        if (activeRequest.current === controller) {
          activeRequest.current = null
          setIsLoading(false)
          setIsLoadingMore(false)
        }
      }
    },
    [locale],
  )

  useEffect(() => {
    document.documentElement.lang = locale
    document.title =
      issueRoute && detailIssue
        ? `${detailIssue.title} · ${getRepositoryName(detailIssue.repository_url)} #${detailIssue.number} | IssueScout`
        : copy[locale].pageTitle
    localeRef.current = locale
  }, [locale, issueRoute, detailIssue])

  useEffect(() => {
    const handleHashChange = () => {
      const nextRoute = parseIssueHash(window.location.hash)
      const cachedIssue = nextRoute
        ? [
            detailIssue,
            ...issues,
            ...savedState.items,
            findCachedIssueForRoute(nextRoute),
          ].find(
            (issue): issue is GitHubIssue =>
              issue !== null &&
              issue !== undefined &&
              issueMatchesRoute(issue, nextRoute),
          ) ?? null
        : null
      commentsRequest.current?.abort()
      commentsRequest.current = null
      const historyState: unknown = window.history.state
      issueHistoryDepth.current =
        nextRoute &&
        isRecord(historyState) &&
        typeof historyState.issueDepth === 'number'
          ? historyState.issueDepth
          : 0
      setIssueRoute(nextRoute)
      setDetailIssue(cachedIssue)
      setDetailLoading(nextRoute !== null && cachedIssue === null)
      setDetailError('')
      setDetailReloadCounter(0)
      setIssueComments([])
      setCommentsLoading(
        nextRoute !== null && (cachedIssue === null || cachedIssue.comments > 0),
      )
      setCommentsLoadingMore(false)
      setCommentsError('')
      setCommentsPage(0)
      setHasMoreComments(false)
      if (!nextRoute && !hasSearched) void searchIssues(initialUrlFilters)
    }

    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [
    detailIssue,
    hasSearched,
    initialUrlFilters,
    issues,
    savedState.items,
    searchIssues,
  ])

  useEffect(() => {
    if (!issueRoute) return
    // Saved Issues only keep a short plain-text excerpt and may be outdated,
    // so they are shown immediately but always refreshed from GitHub.
    if (
      detailReloadCounter === 0 &&
      detailIssue &&
      issueMatchesRoute(detailIssue, issueRoute) &&
      !savedState.items.includes(detailIssue)
    ) {
      return
    }

    const controller = new AbortController()

    const loadIssue = async () => {
      try {
        const response = await fetchGitHubResponse(
          `https://api.github.com/repos/${encodeURIComponent(issueRoute.owner)}/${encodeURIComponent(issueRoute.repository)}/issues/${issueRoute.number}`,
          {
            headers: { Accept: 'application/vnd.github+json' },
            signal: controller.signal,
          },
        )

        if (!response.ok) {
          if (response.status === 404) {
            throw new Error(copy[localeRef.current].issueNotFound)
          }
          throw new Error(
            await getSearchError(response, localeRef.current),
          )
        }

        const result: unknown = await response.json()
        if (!isGitHubIssue(result)) {
          throw new Error(copy[localeRef.current].unexpectedResponse)
        }
        setDetailIssue(result)
        setDetailReloadCounter(0)
        setCommentsLoading(result.comments > 0)
        if (result.comments === 0) setIssueComments([])
      } catch (caughtError) {
        if (controller.signal.aborted) return
        const currentCopy = copy[localeRef.current]
        setCommentsLoading(false)
        setDetailError(
          caughtError instanceof TypeError
            ? currentCopy.networkError
            : caughtError instanceof SyntaxError
              ? currentCopy.invalidResponse
              : caughtError instanceof Error
                ? caughtError.message
                : currentCopy.unexpectedError,
        )
      } finally {
        if (!controller.signal.aborted) setDetailLoading(false)
      }
    }

    void loadIssue()
    return () => controller.abort()
  }, [issueRoute, detailIssue, detailReloadCounter, savedState.items])

  useEffect(() => {
    if (!issueRoute || !detailIssue || detailIssue.comments === 0) return

    const controller = new AbortController()
    commentsRequest.current?.abort()
    commentsRequest.current = controller

    const loadComments = async () => {
      try {
        const result = await fetchCommentsPage(issueRoute, 1, controller.signal)
        setIssueComments(result.items)
        setCommentsPage(1)
        setHasMoreComments(result.hasNextPage)
        setCommentsError('')
      } catch (caughtError) {
        if (controller.signal.aborted) return
        const currentCopy = copy[localeRef.current]
        setCommentsError(
          caughtError instanceof TypeError
            ? currentCopy.networkError
            : caughtError instanceof SyntaxError
              ? currentCopy.invalidResponse
              : caughtError instanceof Error
                ? caughtError.message
                : currentCopy.commentsLoadError,
        )
      } finally {
        if (!controller.signal.aborted) {
          if (commentsRequest.current === controller) {
            commentsRequest.current = null
          }
          setCommentsLoading(false)
        }
      }
    }

    void loadComments()
    return () => {
      controller.abort()
      if (commentsRequest.current === controller) {
        commentsRequest.current = null
      }
    }
  }, [
    issueRoute,
    detailIssue,
    commentsReloadCounter,
    fetchCommentsPage,
  ])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (didAutoSearch.current) return
    didAutoSearch.current = true
    if (parseIssueHash(window.location.hash)) return
    // The initial search must populate results after the app mounts.
    // oxlint-disable-next-line react/set-state-in-effect
    void searchIssues(initialUrlFilters)
  }, [initialUrlFilters, searchIssues])

  const currentFilters: IssueFilters = {
    query,
    repository,
    language,
    label,
    unassignedOnly,
    hideStale,
    excludeLabels,
    state: stateFilter,
    sort,
    order,
  }

  const isIssueSaved = (issue: GitHubIssue) =>
    savedState.items.some((savedIssue) => savedIssue.html_url === issue.html_url)

  const toggleSavedIssue = (issue: GitHubIssue) => {
    const alreadySaved = isIssueSaved(issue)
    const nextItems = alreadySaved
      ? savedState.items.filter(
          (savedIssue) => savedIssue.html_url !== issue.html_url,
        )
      : [
          {
            ...issue,
            body: issue.body ? getIssueExcerpt(issue.body, 420) : null,
          },
          ...savedState.items,
        ]

    try {
      window.localStorage.setItem(
        savedIssuesStorageKey,
        JSON.stringify(nextItems),
      )
      setSavedState({ items: nextItems, storageError: false })
    } catch {
      setSavedState((current) => ({ ...current, storageError: true }))
    }
  }

  const updatePreferences = (updates: Partial<UserPreferences>) => {
    const nextPreferences = { ...preferencesRef.current, ...updates }
    preferencesRef.current = nextPreferences
    try {
      window.localStorage.setItem(
        userPreferencesStorageKey,
        JSON.stringify(nextPreferences),
      )
      setPreferencesState({ value: nextPreferences, storageError: false })
    } catch {
      setPreferencesState({ value: nextPreferences, storageError: true })
    }
  }

  const saveSearch = () => {
    if (!hasSearched || savedSearchState.items.length >= maxSavedSearches) return

    const savedSearch: SavedSearch = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: savedSearchName.trim() || t.savedSearchDefaultName,
      filters: appliedFilters,
    }
    const nextItems = [savedSearch, ...savedSearchState.items]

    try {
      window.localStorage.setItem(
        savedSearchesStorageKey,
        JSON.stringify(nextItems),
      )
      setSavedSearchState({ items: nextItems, storageError: false })
      setSelectedSavedSearchId(savedSearch.id)
      setSavedSearchName('')
    } catch {
      setSavedSearchState((current) => ({ ...current, storageError: true }))
    }
  }

  const runSavedSearch = (savedSearch: SavedSearch) => {
    setSelectedSavedSearchId(savedSearch.id)
    setQuery(savedSearch.filters.query)
    setRepository(savedSearch.filters.repository)
    setLanguage(savedSearch.filters.language)
    setLabel(savedSearch.filters.label)
    setUnassignedOnly(savedSearch.filters.unassignedOnly)
    setHideStale(savedSearch.filters.hideStale)
    setExcludeLabels(savedSearch.filters.excludeLabels)
    setStateFilter(savedSearch.filters.state)
    setSort(savedSearch.filters.sort)
    setOrder(savedSearch.filters.order)
    void searchIssues(savedSearch.filters)
  }

  const removeSavedSearch = () => {
    const nextItems = savedSearchState.items.filter(
      (savedSearch) => savedSearch.id !== selectedSavedSearchId,
    )
    try {
      window.localStorage.setItem(
        savedSearchesStorageKey,
        JSON.stringify(nextItems),
      )
      setSavedSearchState({ items: nextItems, storageError: false })
      setSelectedSavedSearchId('')
    } catch {
      setSavedSearchState((current) => ({ ...current, storageError: true }))
    }
  }

  const copySearchLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setShareStatus('copied')
    } catch {
      setShareStatus('failed')
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void searchIssues(currentFilters)
  }

  const resetFilters = () => {
    const clearedFilters = {
      ...initialFilters,
      language: '',
      label: '',
      unassignedOnly: false,
      hideStale: false,
      excludeLabels: '',
    }
    updatePreferences({ preferredLanguage: '' })
    setSelectedSavedSearchId('')
    setQuery(initialFilters.query)
    setRepository(initialFilters.repository)
    setLanguage(initialFilters.language)
    setLabel('')
    setUnassignedOnly(false)
    setHideStale(false)
    setExcludeLabels('')
    setStateFilter(initialFilters.state)
    setSort(initialFilters.sort)
    setOrder(initialFilters.order)
    void searchIssues(clearedFilters)
  }

  const openIssue = (issue: GitHubIssue) => {
    const [owner, repositoryName] = getRepositoryName(issue.repository_url).split('/')
    if (!owner || !repositoryName) {
      setError(t.issueNotFound)
      return
    }

    // Update the route together with the Issue so the detail effects never
    // see the new Issue paired with the previous route.
    setIssueRoute({ owner, repository: repositoryName, number: issue.number })
    setDetailIssue(issue)
    setDetailLoading(false)
    setDetailError('')
    setDetailReloadCounter(0)
    commentsRequest.current?.abort()
    commentsRequest.current = null
    setIssueComments([])
    setCommentsLoading(issue.comments > 0)
    setCommentsLoadingMore(false)
    setCommentsError('')
    setCommentsPage(0)
    setHasMoreComments(false)
    const nextDepth = issueHistoryDepth.current + 1
    issueHistoryDepth.current = nextDepth
    window.location.hash = `#/issue/${encodeURIComponent(owner)}/${encodeURIComponent(repositoryName)}/${issue.number}`
    window.history.replaceState(
      { issueDepth: nextDepth },
      '',
      window.location.href,
    )
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    })
  }

  const closeIssue = () => {
    commentsRequest.current?.abort()
    commentsRequest.current = null
    if (issueHistoryDepth.current > 0) {
      // Return through history so the browser Back button keeps working;
      // the hashchange handler resets the detail state.
      const depth = issueHistoryDepth.current
      issueHistoryDepth.current = 0
      window.history.go(-depth)
      return
    }
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}`,
    )
    setIssueRoute(null)
    setDetailIssue(null)
    setDetailLoading(false)
    setDetailError('')
    setIssueComments([])
    setCommentsLoading(false)
    setCommentsLoadingMore(false)
    setCommentsError('')
    setCommentsPage(0)
    setHasMoreComments(false)
    if (!hasSearched) void searchIssues(initialUrlFilters)
  }

  const loadMoreComments = async () => {
    if (!issueRoute || commentsLoadingMore) return

    const nextPage = commentsPage + 1
    const controller = new AbortController()
    commentsRequest.current?.abort()
    commentsRequest.current = controller
    setCommentsLoadingMore(true)
    setCommentsError('')

    try {
      const result = await fetchCommentsPage(
        issueRoute,
        nextPage,
        controller.signal,
      )
      setIssueComments((currentComments) => {
        const existingIds = new Set(currentComments.map((comment) => comment.id))
        return [
          ...currentComments,
          ...result.items.filter((comment) => !existingIds.has(comment.id)),
        ]
      })
      setCommentsPage(nextPage)
      setHasMoreComments(result.hasNextPage)
    } catch (caughtError) {
      if (controller.signal.aborted) return
      const currentCopy = copy[localeRef.current]
      setCommentsError(
        caughtError instanceof TypeError
          ? currentCopy.networkError
          : caughtError instanceof SyntaxError
            ? currentCopy.invalidResponse
            : caughtError instanceof Error
              ? caughtError.message
              : currentCopy.commentsLoadError,
      )
    } finally {
      if (commentsRequest.current === controller) {
        commentsRequest.current = null
        setCommentsLoadingMore(false)
      }
    }
  }

  const retryComments = () => {
    setCommentsError('')
    if (commentsPage === 0) {
      setCommentsLoading(true)
      setCommentsReloadCounter((count) => count + 1)
      return
    }
    void loadMoreComments()
  }

  const numberFormat = new Intl.NumberFormat(locale === 'tr' ? 'tr-TR' : 'en-US')
  // The search quota is only 10 requests a minute, so warn about it only
  // once it is exhausted; warn about the hourly core quota a little earlier.
  const rateLimit =
    [rateLimits.search, rateLimits.core].find(
      (item) => item && item.remaining <= 0 && item.resetAt > now,
    ) ??
    (rateLimits.core &&
    rateLimits.core.remaining <= 10 &&
    rateLimits.core.resetAt > now
      ? rateLimits.core
      : undefined)
  const visibleResultLimit = Math.min(totalCount, maxSearchResults)
  const canLoadMore =
    loadedPages * pageSize < visibleResultLimit &&
    !isLoading &&
    !isLoadingMore &&
    !showSavedIssues &&
    !error
  const visibleIssues = showSavedIssues
    ? savedState.items
    : appliedFilters.sort === 'fit'
      ? sortIssuesByFit(issues, preferences, now)
      : issues
  const activeFilterCount = countActiveFilters(currentFilters)
  const hasPendingChanges =
    hasSearched && !areFiltersEqual(currentFilters, appliedFilters)
  const canLoadMoreComments = Boolean(
    detailIssue &&
      hasMoreComments &&
      !commentsLoading &&
      !commentsLoadingMore,
  )

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        {t.skipToContent}
      </a>
      <header className="topbar">
        <a className="brand" href="/" aria-label={t.brandLabel}>
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="M8 5.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM8 12.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM11 8.5h5a3 3 0 0 1 0 6h-5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <span>IssueScout</span>
        </a>
        <div className="header-tools">
          <span className="topbar-note">
            <span className="status-dot" />
            {t.headerNote}
          </span>
          <div className="locale-switch" role="group" aria-label={t.languageToggle}>
            <button
              type="button"
              className={locale === 'tr' ? 'active' : ''}
              aria-pressed={locale === 'tr'}
              onClick={() => setLocale('tr')}
            >
              TR
            </button>
            <button
              type="button"
              className={locale === 'en' ? 'active' : ''}
              aria-pressed={locale === 'en'}
              onClick={() => setLocale('en')}
            >
              EN
            </button>
          </div>
        </div>
      </header>

      {rateLimit && (
          <p className="api-rate-warning" role="status">
            <span aria-hidden="true">⏳</span>
            {rateLimit.remaining === 0
              ? t.rateLimitCountdown.replace(
                  '{countdown}',
                  formatRelativeTime(
                    new Date(rateLimit.resetAt).toISOString(),
                    locale,
                    now,
                  ),
                )
              : t.rateLimitWarning
                  .replace(
                    '{remaining}',
                    numberFormat.format(rateLimit.remaining),
                  )
                  .replace(
                    '{reset}',
                    formatAbsoluteTime(
                      new Date(rateLimit.resetAt).toISOString(),
                      locale,
                    ),
                  )}
          </p>
        )}

      {showingCachedData && (
        <p className="cached-data-notice" role="status">
          <span aria-hidden="true">🗂️</span>
          {t.staleCacheNotice}
        </p>
      )}

      <main id="main-content">
        {issueRoute ? (
          detailLoading ? (
            <section className="detail-state-panel">
              <button className="back-button" type="button" onClick={closeIssue}>
                <span aria-hidden="true">←</span>
                {t.backToResults}
              </button>
              <div className="detail-skeleton" role="status">
                <div className="loading-caption">
                  <span className="loading-spinner" aria-hidden="true" />
                  {t.loadingIssue}
                </div>
                <div className="skeleton-title" aria-hidden="true" />
                <div className="skeleton-meta" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="skeleton-detail-grid" aria-hidden="true">
                  <div className="skeleton-panel">
                    <span className="skeleton-line skeleton-long" />
                    <span className="skeleton-line" />
                    <span className="skeleton-line skeleton-medium" />
                    <span className="skeleton-line" />
                    <span className="skeleton-line skeleton-short" />
                  </div>
                  <div className="skeleton-panel skeleton-aside">
                    <span className="skeleton-line skeleton-medium" />
                    <span className="skeleton-line" />
                    <span className="skeleton-line skeleton-short" />
                    <span className="skeleton-line skeleton-long" />
                  </div>
                </div>
              </div>
            </section>
          ) : detailError && !detailIssue ? (
            <section className="detail-state-panel">
              <button className="back-button" type="button" onClick={closeIssue}>
                <span aria-hidden="true">←</span>
                {t.backToResults}
              </button>
              <div className="message-panel error-panel" role="alert">
                <strong>{t.detailLoadError}</strong>
                <span>{detailError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setDetailError('')
                    setDetailLoading(true)
                    setDetailReloadCounter((count) => count + 1)
                  }}
                >
                  {t.retry}
                </button>
              </div>
            </section>
          ) : detailIssue ? (
            <IssueDetail
              key={detailIssue.html_url}
              issue={detailIssue}
              isSaved={isIssueSaved(detailIssue)}
              savedStorageError={savedState.storageError}
              similarIssues={getSimilarIssues(detailIssue, [
                ...issues,
                ...savedState.items,
              ])}
              onToggleSaved={toggleSavedIssue}
              onOpenIssue={openIssue}
              comments={issueComments}
              commentsLoading={commentsLoading}
              commentsLoadingMore={commentsLoadingMore}
              commentsError={commentsError}
              canLoadMoreComments={canLoadMoreComments}
              locale={locale}
              now={now}
              t={t}
              onBack={closeIssue}
              onLoadMoreComments={() => void loadMoreComments()}
              onRetryComments={retryComments}
            />
          ) : null
        ) : (
          <>
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">
              <span className="eyebrow-line" />
              {t.eyebrow}
              <span aria-hidden="true">🌍</span>
            </p>
            <h1>
              {t.headlineFirst}
              <br />
              <span>{t.headlineSecond}</span>
            </h1>
            <p className="hero-description">{t.description}</p>

            <form
              id="issue-search-form"
              className="search-form"
              onSubmit={handleSubmit}
            >
              <label htmlFor="issue-search">{t.searchLabel}</label>
              <div className="search-control">
                <svg
                  className="search-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle
                    cx="10.8"
                    cy="10.8"
                    r="6.8"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                  <path
                    d="m16 16 4.2 4.2"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
                <input
                  id="issue-search"
                  type="search"
                  maxLength={200}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t.searchPlaceholder}
                  autoComplete="off"
                  disabled={isLoading}
                />
                <button className="search-button" type="submit" disabled={isLoading}>
                  {isLoading && (
                    <span className="button-spinner" aria-hidden="true" />
                  )}
                  {isLoading ? t.searching : t.search}
                  {!isLoading && <span aria-hidden="true">→</span>}
                </button>
              </div>
            </form>

            <div className="quick-filter-row" role="group" aria-label={t.quickFilters}>
              <span className="quick-filter-title">{t.quickFilters}</span>
              {labels.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={label === item ? 'selected' : ''}
                  aria-pressed={label === item}
                  disabled={isLoading}
                  onClick={() => {
                    const nextFilters = { ...currentFilters, label: item }
                    setLabel(item)
                    void searchIssues(nextFilters)
                  }}
                >
                  <span aria-hidden="true">{labelEmoji[item]}</span>
                  {item}
                </button>
              ))}
              <button
                type="button"
                className={label === '' ? 'selected' : ''}
                aria-pressed={label === ''}
                disabled={isLoading}
                onClick={() => {
                  const nextFilters = { ...currentFilters, label: '' }
                  setLabel('')
                  void searchIssues(nextFilters)
                }}
              >
                <span aria-hidden="true">🌐</span>
                {t.anyLabel}
              </button>
            </div>

            <p className="api-note">
              <span aria-hidden="true">💡</span>
              {t.searchSyntax}
            </p>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="art-card card-back">
              <span className="art-card-dot" />
              <span className="art-line line-short" />
              <span className="art-line" />
              <span className="art-line line-mid" />
            </div>
            <div className="art-card card-front">
              <div className="art-card-heading">
                <span className="issue-symbol">#</span>
                <span className="art-card-dot" />
              </div>
              <span className="art-line line-short" />
              <span className="art-line" />
              <span className="art-tag">good first issue</span>
            </div>
            <span className="art-sparkle sparkle-one">✳</span>
            <span className="art-sparkle sparkle-two">✳</span>
            <span className="art-plus">+</span>
          </div>
        </section>

        <div className="browse-layout">
        <aside
          className={`filters-sidebar${filtersOpen ? ' is-open' : ''}`}
          aria-labelledby="filters-title"
        >
          <button
            className="filters-mobile-toggle"
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="filters-panel"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <span className="filters-mobile-toggle-label">
              <span aria-hidden="true">🎯</span>
              {t.filters}
              {activeFilterCount > 0 && (
                <span className="filters-mobile-count">{activeFilterCount}</span>
              )}
            </span>
            <span className="filters-mobile-chevron" aria-hidden="true">
              ▾
            </span>
          </button>
          <div id="filters-panel" className="filters-panel">
            <header className="filters-heading">
              <div className="filters-title">
                <span className="filters-icon" aria-hidden="true">🎯</span>
                <div>
                  <h2 id="filters-title">{t.filters}</h2>
                  <span
                    key={activeFilterCount}
                    className={`active-filter-badge${activeFilterCount ? ' has-filters' : ''}`}
                    aria-live="polite"
                  >
                    {activeFilterCount
                      ? t.activeFilters.replace('{count}', String(activeFilterCount))
                      : t.noActiveFilters}
                  </span>
                </div>
              </div>
              <button
                className="clear-filters-button"
                type="button"
                onClick={resetFilters}
                disabled={isLoading}
              >
                <span aria-hidden="true">🧹</span>
                {t.clearFilters}
              </button>
            </header>
            <p className="filters-description">{t.filterDescription}</p>

            <div className="filter-groups">
              <fieldset className="filter-group">
                <legend>
                  <span aria-hidden="true">📦</span>
                  {t.groupScope}
                </legend>
                <div className="filter-group-fields">
                  <label className="filter-field filter-field-wide">
                    <span>{t.repository}</span>
                    <input
                      form="issue-search-form"
                      value={repository}
                      onChange={(event) => setRepository(event.target.value)}
                      maxLength={140}
                      placeholder={t.repositoryPlaceholder}
                      autoComplete="off"
                      spellCheck={false}
                      disabled={isLoading}
                    />
                  </label>
                  <label className="filter-field">
                    <span>{t.language}</span>
                    <select
                      form="issue-search-form"
                      value={language}
                      onChange={(event) => {
                        const preferredLanguage = event.target.value
                        setLanguage(preferredLanguage)
                        updatePreferences({ preferredLanguage })
                      }}
                      disabled={isLoading}
                    >
                      <option value="">{t.anyLanguage}</option>
                      {languages.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="filter-field">
                    <span>{t.label}</span>
                    <select
                      form="issue-search-form"
                      value={label}
                      onChange={(event) => setLabel(event.target.value)}
                      disabled={isLoading}
                    >
                      <option value="">{t.anyLabel}</option>
                      {labels.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </fieldset>

              <fieldset className="filter-group">
                <legend>
                  <span aria-hidden="true">🧭</span>
                  {t.groupStatus}
                </legend>
                <div className="filter-group-fields">
                  <label className="filter-field">
                    <span>{t.state}</span>
                    <select
                      form="issue-search-form"
                      value={stateFilter}
                      onChange={(event) =>
                        setStateFilter(event.target.value as IssueFilters['state'])
                      }
                      disabled={isLoading}
                    >
                      <option value="open">{t.open}</option>
                      <option value="closed">{t.closed}</option>
                      <option value="all">{t.anyState}</option>
                    </select>
                  </label>
                  <label className="filter-field">
                    <span>{t.experienceLevel}</span>
                    <select
                      value={preferences.experienceLevel}
                      onChange={(event) => {
                        const experienceLevel = event.target.value
                        if (
                          experienceLevel === 'any' ||
                          experienceLevel === 'beginner' ||
                          experienceLevel === 'experienced'
                        ) {
                          updatePreferences({ experienceLevel })
                        }
                      }}
                      disabled={isLoading}
                    >
                      <option value="any">{t.anyExperience}</option>
                      <option value="beginner">{t.beginnerExperience}</option>
                      <option value="experienced">{t.experiencedExperience}</option>
                    </select>
                  </label>
                  <label className="filter-field">
                    <span>{t.sort}</span>
                    <select
                      form="issue-search-form"
                      value={sort}
                      onChange={(event) => {
                        const nextSort = event.target.value as IssueFilters['sort']
                        setSort(nextSort)
                        if (nextSort === 'fit') setOrder('desc')
                      }}
                      disabled={isLoading}
                    >
                      <option value="updated">{t.recentlyUpdated}</option>
                      <option value="created">{t.newest}</option>
                      <option value="comments">{t.mostCommented}</option>
                      <option value="reactions">{t.mostReactions}</option>
                      <option value="fit">{t.bestMatch}</option>
                    </select>
                  </label>
                  <label className="filter-field">
                    <span>{t.order}</span>
                    <select
                      form="issue-search-form"
                      value={order}
                      onChange={(event) =>
                        setOrder(event.target.value as IssueFilters['order'])
                      }
                      disabled={isLoading || sort === 'fit'}
                    >
                      <option value="desc">{t.descending}</option>
                      <option value="asc">{t.ascending}</option>
                    </select>
                  </label>
                </div>
              </fieldset>

              <fieldset className="filter-group filter-group-refine">
                <legend>
                  <span aria-hidden="true">🧪</span>
                  {t.groupRefine}
                </legend>
                <div className="filter-group-fields">
                  <label className="filter-toggle">
                    <input
                      form="issue-search-form"
                      type="checkbox"
                      checked={unassignedOnly}
                      onChange={(event) => setUnassignedOnly(event.target.checked)}
                      disabled={isLoading}
                    />
                    <span className="filter-toggle-switch" aria-hidden="true" />
                    <span>{t.unassignedOnly}</span>
                  </label>
                  <label className="filter-toggle">
                    <input
                      form="issue-search-form"
                      type="checkbox"
                      checked={hideStale}
                      onChange={(event) => setHideStale(event.target.checked)}
                      disabled={isLoading}
                    />
                    <span className="filter-toggle-switch" aria-hidden="true" />
                    <span>{t.hideStale}</span>
                  </label>
                  <label className="filter-field">
                    <span>{t.excludeLabels}</span>
                    <input
                      form="issue-search-form"
                      type="text"
                      maxLength={200}
                      value={excludeLabels}
                      onChange={(event) => setExcludeLabels(event.target.value)}
                      placeholder={t.excludeLabelsPlaceholder}
                      aria-describedby="exclude-labels-hint"
                      spellCheck={false}
                      disabled={isLoading}
                    />
                    <small id="exclude-labels-hint" className="filter-field-hint">
                      {t.excludeLabelsHint}
                    </small>
                  </label>
                </div>
              </fieldset>
            </div>

            <details
              className="saved-search-panel"
              onToggle={(event) => {
                const panel = event.currentTarget
                if (panel.open) {
                  panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
                }
              }}
            >
              <summary className="saved-search-intro">
                <span className="saved-search-summary-title">
                  <span aria-hidden="true">🔖</span>
                  {t.savedSearches}
                  <span className="saved-search-total">
                    {numberFormat.format(savedSearchState.items.length)}/
                    {maxSavedSearches}
                  </span>
                </span>
                <span className="saved-search-chevron" aria-hidden="true">
                  ▾
                </span>
              </summary>
              <p className="saved-search-hint">{t.savedSearchesHint}</p>
              <div className="saved-search-toolbar">
                <select
                  value={selectedSavedSearchId}
                  aria-label={t.savedSearches}
                  onChange={(event) => {
                    const savedSearch = savedSearchState.items.find(
                      (item) => item.id === event.target.value,
                    )
                    if (savedSearch) runSavedSearch(savedSearch)
                    else setSelectedSavedSearchId('')
                  }}
                  disabled={!savedSearchState.items.length || isLoading}
                >
                  <option value="">
                    {savedSearchState.items.length
                      ? t.selectSavedSearch
                      : t.noSavedSearches}
                  </option>
                  {savedSearchState.items.map((savedSearch) => (
                    <option key={savedSearch.id} value={savedSearch.id}>
                      {savedSearch.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  maxLength={60}
                  value={savedSearchName}
                  onChange={(event) => setSavedSearchName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      saveSearch()
                    }
                  }}
                  placeholder={t.savedSearchPlaceholder}
                  aria-label={t.savedSearchPlaceholder}
                />
                <button
                  className="saved-search-save"
                  type="button"
                  onClick={saveSearch}
                  disabled={
                    !hasSearched ||
                    isLoading ||
                    savedSearchState.items.length >= maxSavedSearches
                  }
                >
                  <span aria-hidden="true">💾</span>
                  {t.saveSearch}
                </button>
                <button
                  className="saved-search-remove"
                  type="button"
                  onClick={removeSavedSearch}
                  disabled={!selectedSavedSearchId || isLoading}
                >
                  <span aria-hidden="true">🗑️</span>
                  {t.removeSavedSearch}
                </button>
              </div>
              {savedSearchState.items.length >= maxSavedSearches && (
                <p className="saved-search-limit">{t.savedSearchLimit}</p>
              )}
            </details>

            <div className="filter-footer">
              <p
                className={`filter-footer-note${hasPendingChanges ? ' is-pending' : ''}`}
                role="status"
              >
                <span aria-hidden="true">{hasPendingChanges ? '⚠️' : '💡'}</span>
                {hasPendingChanges ? t.unsavedChanges : t.personalizationNote}
              </p>
              <button
                className="filter-apply-button"
                form="issue-search-form"
                type="submit"
                disabled={isLoading}
              >
                {isLoading ? t.searching : t.applyFilters}
                {!isLoading && <span aria-hidden="true">→</span>}
              </button>
            </div>
          </div>
        </aside>

        <section className="results-section">
          <div className="results-heading">
            <div>
              <p className="section-kicker">{t.resultsKicker}</p>
              <h2>
                <span className="heading-emoji" aria-hidden="true">
                  {showSavedIssues ? '⭐' : '📋'}
                </span>
                {showSavedIssues ? t.savedIssues : t.issues}
              </h2>
            </div>
            <div className="results-actions">
              <button
                className={`saved-view-toggle${showSavedIssues ? ' active' : ''}`}
                type="button"
                aria-pressed={showSavedIssues}
                onClick={() => setShowSavedIssues((visible) => !visible)}
              >
                <span aria-hidden="true">⭐</span>
                {showSavedIssues ? t.showSearchResults : t.showSavedIssues}
                <span className="saved-view-count">
                  {numberFormat.format(savedState.items.length)}
                </span>
              </button>
              {!showSavedIssues && hasSearched && !isLoading && !error && (
                <>
                <span className="result-count">
                  {numberFormat.format(issues.length)} {t.resultsOf}{' '}
                  {numberFormat.format(totalCount)} {t.results}
                </span>
                <button
                  className="refresh-button"
                  type="button"
                  onClick={() => void searchIssues(appliedFilters, 1, true)}
                >
                  <span aria-hidden="true">🔄</span>
                  {t.refresh}
                </button>
                  <button
                    className="share-search-button"
                    type="button"
                    onClick={() => void copySearchLink()}
                  >
                    <span aria-hidden="true">🔗</span>
                    {t.shareSearch}
                  </button>
                </>
              )}
            </div>
          </div>

          {(savedState.storageError ||
            savedSearchState.storageError ||
            preferencesState.storageError) && (
            <p className="saved-storage-error" role="alert">
              {t.localStorageWarning}
            </p>
          )}
          {shareStatus && (
            <p className="share-search-status" role="status">
              {shareStatus === 'copied' ? t.shareCopied : t.shareCopyError}
            </p>
          )}

          {!showSavedIssues && searchedQuery && !error && (
            <p className="active-query">
              <span>{t.query}</span>
              <code>{searchedQuery}</code>
            </p>
          )}

          {!showSavedIssues && isLoading && (
            <div className="search-loading" role="status">
              <div className="loading-caption">
                <span className="loading-spinner" aria-hidden="true" />
                {t.loading}
              </div>
              <div className="search-skeleton-grid" aria-hidden="true">
                {Array.from({ length: 4 }, (_, index) => (
                  <div className="search-skeleton-card" key={index}>
                    <span className="skeleton-line skeleton-short" />
                    <span className="skeleton-line skeleton-long" />
                    <span className="skeleton-line" />
                    <span className="skeleton-line skeleton-medium" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {!showSavedIssues && error && (
            <div className="message-panel error-panel" role="alert">
              <strong>{t.loadError}</strong>
              <span>{error}</span>
              {failedPage !== null && (
                <button
                  type="button"
                  onClick={() => void searchIssues(appliedFilters, failedPage)}
                >
                  {t.retry}
                </button>
              )}
            </div>
          )}

          {showSavedIssues && visibleIssues.length === 0 && (
            <div className="message-panel empty-panel">
              <span aria-hidden="true">⭐</span>
              {t.noSavedIssues}
            </div>
          )}
          {!showSavedIssues &&
            hasSearched &&
            !isLoading &&
            !error &&
            issues.length === 0 && (
              <div className="message-panel empty-panel">
                <span aria-hidden="true">🔍</span>
                {t.noResults}
              </div>
            )}

          {visibleIssues.length > 0 && (showSavedIssues || !isLoading) && (
            <>
              <div className="issue-grid">
                {visibleIssues.map((issue, index) => (
                  <article
                    className="issue-card"
                    key={issue.html_url}
                    style={{ '--card-index': index % 30 } as CSSProperties}
                  >
                    <div className="issue-meta">
                      <a
                        className="repo-name"
                        title={getRepositoryName(issue.repository_url)}
                        href={`https://github.com/${getRepositoryName(issue.repository_url)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {getRepositoryName(issue.repository_url)}
                      </a>
                      <span className="issue-number">#{issue.number}</span>
                      <button
                        className={`save-issue-button${isIssueSaved(issue) ? ' is-saved' : ''}`}
                        type="button"
                        aria-label={`${isIssueSaved(issue) ? t.removeSavedIssue : t.saveIssue}: ${issue.title}`}
                        onClick={() => toggleSavedIssue(issue)}
                      >
                        <span aria-hidden="true">
                          {isIssueSaved(issue) ? '⭐' : '☆'}
                        </span>
                      </button>
                      <span
                        className={`state-pill state-${issue.state}`}
                        aria-label={`${t.state}: ${issue.state === 'open' ? t.open : t.closed}`}
                      >
                        {issue.state === 'open' ? t.open : t.closed}
                      </span>
                    </div>
                    <IssueAuthor
                      user={issue.user}
                      t={t}
                      className="issue-card-author"
                    />
                    <h3>{issue.title}</h3>
                    <p className="issue-description">
                      {issue.body?.trim()
                        ? getIssueExcerpt(issue.body)
                        : t.noDescription}
                    </p>
                    <div
                      className="issue-signals"
                      role="group"
                      aria-label={t.contributionSignals}
                    >
                      {getIssueSignals(issue, now).map((signal) => (
                        <span
                          className={`issue-signal issue-signal-${signal}`}
                          key={signal}
                        >
                          <span aria-hidden="true">{signalEmoji[signal]}</span>
                          {getIssueSignalLabel(signal, t)}
                        </span>
                      ))}
                    </div>
                    {issue.labels.length > 0 && (
                      <div className="label-list">
                        {issue.labels.slice(0, 4).map((item) => (
                          <span
                            className="issue-label"
                            key={item.name}
                            style={getIssueLabelStyle(item.color)}
                          >
                            {item.name}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="issue-footer">
                      <span
                        className="issue-times"
                        title={`${t.opened} ${formatAbsoluteTime(issue.created_at, locale)} · ${t.updated.toLowerCase()} ${formatAbsoluteTime(issue.updated_at, locale)}`}
                      >
                        <span className="time-chip time-chip-opened">
                          <span className="time-chip-icon" aria-hidden="true">
                            🕒
                          </span>
                          {t.opened} {formatRelativeTime(issue.created_at, locale, now)}
                        </span>
                        <span className="time-chip time-chip-updated">
                          <span className="time-chip-icon" aria-hidden="true">
                            🔄
                          </span>
                          {t.updated} {formatRelativeTime(issue.updated_at, locale, now)}
                        </span>
                        <span className="comment-count time-chip time-chip-comments">
                          <span aria-hidden="true">💬</span>
                          {issue.comments}{' '}
                          {issue.comments === 1 ? t.comment : t.comments}
                        </span>
                        {issue.reactions && issue.reactions.total_count > 0 && (
                          <span className="time-chip time-chip-reactions">
                            <span aria-hidden="true">❤️</span>{' '}
                            {new Intl.NumberFormat(locale).format(
                              issue.reactions.total_count,
                            )}{' '}
                            {t.reactions}
                          </span>
                        )}
                      </span>
                      <button
                        className="issue-open-button"
                        type="button"
                        onClick={() => openIssue(issue)}
                      >
                        {t.viewIssue} <span aria-hidden="true">→</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
              {canLoadMore && (
                <div className="load-more-wrap">
                  <button
                    className="load-more-button"
                    type="button"
                    disabled={isLoadingMore}
                    onClick={() => void searchIssues(appliedFilters, loadedPages + 1)}
                  >
                    {isLoadingMore ? t.loadingMore : t.loadMore}
                  </button>
                </div>
              )}
              {totalCount > maxSearchResults && (
                <p className="result-cap-note">{t.resultCap}</p>
              )}
            </>
          )}
        </section>
        </div>

        <section className="guide-section">
          <div className="guide-intro">
            <p className="section-kicker">{t.checklistKicker}</p>
            <h2>{t.checklistTitle}</h2>
            <p>{t.checklistDescription}</p>
          </div>
          <ol className="guide-steps">
            <li>
              <span className="step-number">01</span>
              <div>
                <h3><span className="heading-emoji" aria-hidden="true">📖</span>{t.stepOneTitle}</h3>
                <p>{t.stepOneDescription}</p>
              </div>
            </li>
            <li>
              <span className="step-number">02</span>
              <div>
                <h3><span className="heading-emoji" aria-hidden="true">💬</span>{t.stepTwoTitle}</h3>
                <p>{t.stepTwoDescription}</p>
              </div>
            </li>
            <li>
              <span className="step-number">03</span>
              <div>
                <h3><span className="heading-emoji" aria-hidden="true">🚀</span>{t.stepThreeTitle}</h3>
                <p>{t.stepThreeDescription}</p>
              </div>
            </li>
          </ol>
        </section>
          </>
        )}
      </main>

      <button
        className={`back-to-top${showBackToTop ? ' is-visible' : ''}`}
        type="button"
        aria-label={t.backToTop}
        tabIndex={showBackToTop ? 0 : -1}
        aria-hidden={!showBackToTop}
        onClick={() => {
          const reduceMotion = window.matchMedia(
            '(prefers-reduced-motion: reduce)',
          ).matches
          window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
        }}
      >
        <span aria-hidden="true">↑</span>
      </button>

      <footer className="footer">
        <span>IssueScout</span>
        <span>
          <span aria-hidden="true">🔒 </span>
          {t.footer}
        </span>
      </footer>
    </div>
  )
}

export default App
