import { useEffect, useRef, useState } from 'react'
import { formatRelativeTime } from '../lib/format'
import {
  fetchGitHubResponse,
  getSearchError,
  repositoryApiCacheTime,
} from '../lib/github-api'
import {
  isGitHubCommunityProfile,
  isGitHubRepository,
  isRecord,
} from '../lib/guards'
import { type Copy, copy } from '../lib/i18n'
import type {
  GitHubCommunityProfile,
  GitHubRepository,
  Locale,
} from '../lib/types'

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

export function RepositoryContext({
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
