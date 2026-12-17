import { useEffect, useRef, useState } from 'react'
import {
  fetchGitHubResponse,
  getNextPageUrl,
  getSearchError,
  hasFreshCache,
  isCoreQuotaLow,
  timelineApiCacheTime,
} from '../lib/github-api'
import { type Copy, copy } from '../lib/i18n'
import { getLinkedPullRequests } from '../lib/issues'
import type { GitHubPullRequestSummary, Locale } from '../lib/types'

interface LinkedWorkProps {
  owner: string
  repository: string
  issueNumber: number
  locale: Locale
  t: Copy
}

type LinkedWorkState =
  | { status: 'deferred' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      pullRequests: GitHubPullRequestSummary[]
      // The next timeline page, when the history is longer than one page.
      nextUrl: string | null
      loadingMore: boolean
      moreError: string
    }

function getTimelineUrl(owner: string, repository: string, issueNumber: number) {
  const repositoryPath = `${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`
  return `https://api.github.com/repos/${repositoryPath}/issues/${issueNumber}/timeline?per_page=100`
}

export function LinkedWork({
  owner,
  repository,
  issueNumber,
  locale,
  t,
}: LinkedWorkProps) {
  const [state, setState] = useState<LinkedWorkState>(() =>
    isCoreQuotaLow() && !hasFreshCache(getTimelineUrl(owner, repository, issueNumber))
      ? { status: 'deferred' }
      : { status: 'loading' },
  )
  const [retryCount, setRetryCount] = useState(0)
  const localeRef = useRef(locale)
  const events = useRef<unknown[]>([])
  const moreRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    localeRef.current = locale
  }, [locale])

  const getErrorMessage = (caughtError: unknown) => {
    const currentCopy = copy[localeRef.current]
    return caughtError instanceof TypeError
      ? currentCopy.networkError
      : caughtError instanceof SyntaxError
        ? currentCopy.invalidResponse
        : caughtError instanceof Error
          ? caughtError.message
          : currentCopy.timelineError
  }

  // Fetches one timeline page and adds its events to the ones read so far.
  const readPage = async (url: string, signal: AbortSignal) => {
    const response = await fetchGitHubResponse(
      url,
      { headers: { Accept: 'application/vnd.github+json' }, signal },
      timelineApiCacheTime,
    )
    if (!response.ok) {
      throw new Error(await getSearchError(response, localeRef.current))
    }
    const result: unknown = await response.json()
    if (!Array.isArray(result)) {
      throw new Error(copy[localeRef.current].invalidResponse)
    }
    const allEvents = [...events.current, ...result]
    const pullRequests = getLinkedPullRequests(allEvents)
    if (!pullRequests) {
      throw new Error(copy[localeRef.current].invalidResponse)
    }
    events.current = allEvents
    return {
      pullRequests,
      nextUrl: getNextPageUrl(response.headers.get('link')),
    }
  }

  const isDeferred = state.status === 'deferred'

  useEffect(() => {
    if (isDeferred) return
    const controller = new AbortController()
    events.current = []

    // Only the first page loads by itself: one request covers almost every
    // Issue, and the rest of a long history is fetched on request.
    readPage(getTimelineUrl(owner, repository, issueNumber), controller.signal)
      .then(({ pullRequests, nextUrl }) => {
        setState({
          status: 'ready',
          pullRequests,
          nextUrl,
          loadingMore: false,
          moreError: '',
        })
      })
      .catch((caughtError: unknown) => {
        if (controller.signal.aborted) return
        setState({ status: 'error', message: getErrorMessage(caughtError) })
      })

    return () => {
      controller.abort()
      moreRequest.current?.abort()
      moreRequest.current = null
    }
    // readPage and getErrorMessage only read refs.
  }, [owner, repository, issueNumber, retryCount, isDeferred])

  const loadMore = () => {
    if (state.status !== 'ready' || !state.nextUrl || state.loadingMore) return
    const controller = new AbortController()
    moreRequest.current = controller
    setState({ ...state, loadingMore: true, moreError: '' })
    readPage(state.nextUrl, controller.signal)
      .then(({ pullRequests, nextUrl }) => {
        setState({
          status: 'ready',
          pullRequests,
          nextUrl,
          loadingMore: false,
          moreError: '',
        })
      })
      .catch((caughtError: unknown) => {
        if (controller.signal.aborted) return
        setState((current) =>
          current.status === 'ready'
            ? {
                ...current,
                loadingMore: false,
                moreError: getErrorMessage(caughtError),
              }
            : current,
        )
      })
      .finally(() => {
        if (moreRequest.current === controller) moreRequest.current = null
      })
  }

  return (
    <section className="linked-work-card">
      <h2><span className="heading-emoji" aria-hidden="true">🔗</span>{t.relatedWork}</h2>
      {state.status === 'deferred' ? (
        <div className="optional-deferred">
          <p>{t.optionalDeferred}</p>
          <button type="button" onClick={() => setState({ status: 'loading' })}>
            {t.optionalLoad}
          </button>
        </div>
      ) : state.status === 'loading' ? (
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
      ) : (
        <>
          {state.pullRequests.length === 0 ? (
            <p className="linked-work-empty">
              {state.nextUrl ? t.timelinePartial : t.noLinkedPullRequests}
            </p>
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
          {state.nextUrl && (
            <div className="linked-work-more">
              {state.pullRequests.length > 0 && (
                <p className="linked-work-empty">{t.timelinePartial}</p>
              )}
              {state.moreError && <p role="alert">{state.moreError}</p>}
              <button
                type="button"
                onClick={loadMore}
                disabled={state.loadingMore}
                aria-busy={state.loadingMore}
              >
                {state.loadingMore && (
                  <span className="loading-spinner" aria-hidden="true" />
                )}
                {t.timelineLoadMore}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
