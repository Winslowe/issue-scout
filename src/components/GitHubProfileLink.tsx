import type { Copy } from '../lib/i18n'
import type { GitHubUser } from '../lib/types'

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

export function GitHubProfileLink({ user, className = '' }: GitHubProfileLinkProps) {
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

export function IssueAuthor({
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
