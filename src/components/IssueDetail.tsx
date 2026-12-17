import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { GitHubProfileLink, IssueAuthor } from './GitHubProfileLink'
import { IssueComments } from './IssueComments'
import { LinkedWork } from './LinkedWork'
import { RepositoryContext } from './RepositoryContext'
import { formatAbsoluteTime, formatRelativeTime } from '../lib/format'
import type { Copy } from '../lib/i18n'
import {
  getIssueLabelStyle,
  getIssueSignals,
  getRepositoryName,
} from '../lib/issues'
import { transformMarkdownUrl } from '../lib/markdown'
import {
  contributionChecklistStoragePrefix,
  readContributionChecklist,
} from '../lib/storage'
import type {
  ContributionChecklist,
  GitHubIssue,
  GitHubIssueComment,
  Locale,
} from '../lib/types'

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

export function IssueDetail({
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
  const titleRef = useRef<HTMLHeadingElement>(null)

  // Move focus to the new page's heading, so keyboard and screen reader
  // users start reading the Issue instead of staying on a removed button.
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true })
  }, [issue.html_url])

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
        <h1 className="detail-title" ref={titleRef} tabIndex={-1}>
          {issue.title}
        </h1>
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
            key={`${owner}/${repositoryName}`}
            owner={owner}
            repository={repositoryName}
            locale={locale}
            now={now}
            t={t}
          />
          <LinkedWork
            key={`${owner}/${repositoryName}#${issue.number}`}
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
