import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { IssueAuthor } from './GitHubProfileLink'
import { formatAbsoluteTime, formatRelativeTime } from '../lib/format'
import type { Copy } from '../lib/i18n'
import { transformMarkdownUrl } from '../lib/markdown'
import type { GitHubIssueComment, Locale } from '../lib/types'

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

export function IssueComments({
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
