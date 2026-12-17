import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { BackToTop } from './components/BackToTop'
import { FiltersSidebar } from './components/FiltersSidebar'
import { GuideSection } from './components/GuideSection'
import { IssueCard } from './components/IssueCard'
import { SearchHero } from './components/SearchHero'
import { TokenSettings } from './components/TokenSettings'
import { IssueDetail } from './components/IssueDetail'
import {
  areFiltersEqual,
  buildGitHubQuery,
  countActiveFilters,
  initialFilters,
  readFiltersFromUrl,
  writeFiltersToUrl,
} from './lib/filters'
import { formatAbsoluteTime, formatRelativeTime } from './lib/format'
import {
  announceStaleCacheUse,
  commentsPageSize,
  defaultApiCacheTime,
  fetchGitHubResponse,
  getSearchError,
  latestRateLimits,
  resetRateLimits,
  maxSearchResults,
  pageSize,
  showingStaleCache,
  subscribeToRateLimit,
  subscribeToStaleCache,
} from './lib/github-api'
import {
  isGitHubIssue,
  isGitHubIssueCommentResponse,
  isGitHubSearchResponse,
  isRecord,
} from './lib/guards'
import { copy } from './lib/i18n'
import { getGitHubToken, subscribeToGitHubToken } from './lib/github-token'
import {
  getRepositoryName,
  getSimilarIssues,
  sortIssuesByFit,
} from './lib/issues'
import { getIssueExcerpt } from './lib/markdown'
import {
  findCachedIssueForRoute,
  hasStaleCachedIssueForRoute,
  issueMatchesRoute,
  parseIssueHash,
} from './lib/routes'
import {
  maxSavedSearches,
  readLocale,
  readSavedIssues,
  readSavedSearches,
  readUserPreferences,
  savedIssuesStorageKey,
  savedSearchesStorageKey,
  storeLocale,
  userPreferencesStorageKey,
} from './lib/storage'
import type {
  GitHubCommentsPage,
  GitHubIssue,
  GitHubIssueComment,
  IssueFilters,
  IssueRoute,
  Locale,
  RateLimitSnapshot,
  SavedSearch,
  UserPreferences,
} from './lib/types'
import './App.css'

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
  const [tokenPanelOpen, setTokenPanelOpen] = useState(false)
  const [hasToken, setHasToken] = useState(() => Boolean(getGitHubToken()))
  useEffect(
    () =>
      subscribeToGitHubToken((state) => {
        setHasToken(Boolean(state.token))
        resetRateLimits()
      }),
    [],
  )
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

  const updateFilters = (changes: Partial<IssueFilters>) => {
    if (changes.query !== undefined) setQuery(changes.query)
    if (changes.repository !== undefined) setRepository(changes.repository)
    if (changes.language !== undefined) setLanguage(changes.language)
    if (changes.label !== undefined) setLabel(changes.label)
    if (changes.unassignedOnly !== undefined) setUnassignedOnly(changes.unassignedOnly)
    if (changes.hideStale !== undefined) setHideStale(changes.hideStale)
    if (changes.excludeLabels !== undefined) setExcludeLabels(changes.excludeLabels)
    if (changes.state !== undefined) setStateFilter(changes.state)
    if (changes.sort !== undefined) setSort(changes.sort)
    if (changes.order !== undefined) setOrder(changes.order)
  }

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

  // Remembers which card opened the detail page, so focus can return to it.
  const lastOpenedIssueUrl = useRef('')
  useEffect(() => {
    if (issueRoute || !lastOpenedIssueUrl.current) return
    const url = lastOpenedIssueUrl.current
    const frame = window.requestAnimationFrame(() => {
      const card = [...document.querySelectorAll<HTMLElement>('[data-issue-url]')].find(
        (element) => element.dataset.issueUrl === url,
      )
      card?.querySelector<HTMLButtonElement>('.issue-open-button')?.focus()
      lastOpenedIssueUrl.current = ''
    })
    return () => window.cancelAnimationFrame(frame)
  }, [issueRoute])

  const openIssue = (issue: GitHubIssue) => {
    lastOpenedIssueUrl.current = issue.html_url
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
          <TokenSettings
            t={t}
            open={tokenPanelOpen}
            onOpenChange={setTokenPanelOpen}
          />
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
            {!hasToken && (
              <button
                type="button"
                className="rate-limit-token-button"
                onClick={() => setTokenPanelOpen(true)}
              >
                <span aria-hidden="true">🔑</span>
                {t.rateLimitTokenHint}
              </button>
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
              <h1 className="visually-hidden">{t.loadingIssue}</h1>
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
                <h1 className="detail-state-title">{t.detailLoadError}</h1>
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
        <SearchHero
          t={t}
          query={query}
          activeLabel={label}
          isLoading={isLoading}
          onQueryChange={setQuery}
          onSubmit={handleSubmit}
          onQuickLabel={(item) => {
            setLabel(item)
            void searchIssues({ ...currentFilters, label: item })
          }}
        />

        <div className="browse-layout">
        <FiltersSidebar
          t={t}
          filters={currentFilters}
          experienceLevel={preferences.experienceLevel}
          activeFilterCount={activeFilterCount}
          hasPendingChanges={hasPendingChanges}
          hasSearched={hasSearched}
          isLoading={isLoading}
          numberFormat={numberFormat}
          savedSearches={savedSearchState.items}
          selectedSavedSearchId={selectedSavedSearchId}
          savedSearchName={savedSearchName}
          onFilterChange={updateFilters}
          onPreferencesChange={updatePreferences}
          onReset={resetFilters}
          onRunSavedSearch={runSavedSearch}
          onSelectSavedSearchId={setSelectedSavedSearchId}
          onSavedSearchNameChange={setSavedSearchName}
          onSaveSearch={saveSearch}
          onRemoveSavedSearch={removeSavedSearch}
        />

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
                  <IssueCard
                    key={issue.html_url}
                    issue={issue}
                    index={index}
                    isSaved={isIssueSaved(issue)}
                    locale={locale}
                    now={now}
                    t={t}
                    onToggleSaved={toggleSavedIssue}
                    onOpen={openIssue}
                  />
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

        <GuideSection t={t} />
          </>
        )}
      </main>

      <BackToTop label={t.backToTop} />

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
