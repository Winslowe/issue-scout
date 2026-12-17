import { useEffect, useRef, useState } from 'react'
import {
  fetchGitHubResponse,
  getNextPageUrl,
  getSearchError,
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
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; pullRequests: GitHubPullRequestSummary[]; partial: boolean }

const maxTimelinePages = 5

export function LinkedWork({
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
      const events: unknown[] = []
      let nextUrl: string | null = url
      let pagesRead = 0
      try {
        // Busy Issues have more than 100 timeline events, so follow the
        // pagination, but cap it to protect the hourly API quota.
        while (nextUrl && pagesRead < maxTimelinePages) {
          const response = await fetchGitHubResponse(nextUrl, {
            headers: { Accept: 'application/vnd.github+json' },
            signal: controller.signal,
          })
          if (!response.ok) {
            if (pagesRead > 0) break
            throw new Error(await getSearchError(response, localeRef.current))
          }

          const result: unknown = await response.json()
          if (!Array.isArray(result)) {
            throw new Error(copy[localeRef.current].invalidResponse)
          }
          events.push(...result)
          pagesRead += 1
          nextUrl = getNextPageUrl(response.headers.get('link'))
        }

        const pullRequests = getLinkedPullRequests(events)
        if (!pullRequests) {
          throw new Error(copy[localeRef.current].invalidResponse)
        }
        setState({ status: 'ready', pullRequests, partial: nextUrl !== null })
      } catch (caughtError) {
        if (controller.signal.aborted) return
        if (pagesRead > 0) {
          setState({
            status: 'ready',
            pullRequests: getLinkedPullRequests(events) ?? [],
            partial: true,
          })
          return
        }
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
        <p className="linked-work-empty">
          {state.partial ? t.timelinePartial : t.noLinkedPullRequests}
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
      {state.status === 'ready' &&
        state.partial &&
        state.pullRequests.length > 0 && (
          <p className="linked-work-empty">{t.timelinePartial}</p>
        )}
    </section>
  )
}
