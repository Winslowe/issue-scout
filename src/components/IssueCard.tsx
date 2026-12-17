import type { CSSProperties } from 'react'
import { IssueAuthor } from './GitHubProfileLink'
import { formatAbsoluteTime, formatRelativeTime } from '../lib/format'
import type { Copy } from '../lib/i18n'
import {
  getIssueLabelStyle,
  getIssueSignalLabel,
  getIssueSignals,
  getRepositoryName,
  signalEmoji,
} from '../lib/issues'
import { getIssueExcerpt } from '../lib/markdown'
import type { GitHubIssue, Locale } from '../lib/types'

interface IssueCardProps {
  issue: GitHubIssue
  index: number
  isSaved: boolean
  locale: Locale
  now: number
  t: Copy
  onToggleSaved: (issue: GitHubIssue) => void
  onOpen: (issue: GitHubIssue) => void
}

export function IssueCard({
  issue,
  index,
  isSaved,
  locale,
  now,
  t,
  onToggleSaved,
  onOpen,
}: IssueCardProps) {
  return (
    <article
      className="issue-card"
      data-issue-url={issue.html_url}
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
          className={`save-issue-button${isSaved ? ' is-saved' : ''}`}
          type="button"
          aria-label={`${isSaved ? t.removeSavedIssue : t.saveIssue}: ${issue.title}`}
          onClick={() => onToggleSaved(issue)}
        >
          <span aria-hidden="true">
            {isSaved ? '⭐' : '☆'}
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
          onClick={() => onOpen(issue)}
        >
          {t.viewIssue} <span aria-hidden="true">→</span>
        </button>
      </div>
    </article>
  )
}
