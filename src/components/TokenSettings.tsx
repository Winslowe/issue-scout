import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import {
  clearGitHubToken,
  getGitHubTokenState,
  saveGitHubToken,
  subscribeToGitHubToken,
  type GitHubTokenState,
} from '../lib/github-token'
import type { Copy } from '../lib/i18n'

interface TokenSettingsProps {
  t: Copy
  open: boolean
  onOpenChange: (open: boolean) => void
}

type TokenMessage =
  | ''
  | 'saved'
  | 'removed'
  | 'rejected'
  | 'invalid'
  | 'storage-error'

const createTokenUrl =
  'https://github.com/settings/personal-access-tokens/new?description=IssueScout&expires_in=90'

export function TokenSettings({ t, open, onOpenChange }: TokenSettingsProps) {
  const [tokenState, setTokenState] = useState<GitHubTokenState>(getGitHubTokenState)
  const [draft, setDraft] = useState('')
  const [remember, setRemember] = useState(tokenState.remembered)
  const [message, setMessage] = useState<TokenMessage>('')
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const hintId = useId()
  const hasToken = Boolean(tokenState.token)

  useEffect(
    () =>
      subscribeToGitHubToken((state, change) => {
        setTokenState(state)
        if (change === 'rejected') setMessage('rejected')
      }),
    [],
  )

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()

    const close = () => {
      onOpenChange(false)
      buttonRef.current?.focus()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) onOpenChange(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('pointerdown', handlePointerDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [open, onOpenChange])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = saveGitHubToken(draft, remember)
    if (result === 'ok') {
      setDraft('')
      setMessage('saved')
    } else {
      setMessage(result)
    }
  }

  const messageText: Record<Exclude<TokenMessage, ''>, string> = {
    saved: t.tokenSaved,
    removed: t.tokenRemoved,
    rejected: t.tokenRejected,
    invalid: t.tokenInvalidFormat,
    'storage-error': t.tokenStorageError,
  }
  const isError = message === 'invalid' || message === 'storage-error' || message === 'rejected'

  return (
    <div className="token-settings" ref={containerRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`token-button${hasToken ? ' is-active' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={hasToken ? t.tokenButtonActive : t.tokenButton}
        onClick={() => onOpenChange(!open)}
      >
        <span aria-hidden="true">🔑</span>
        <span className="token-button-label">
          {hasToken ? t.tokenButtonActive : t.tokenButton}
        </span>
      </button>

      {open && (
        <div
          className="token-panel"
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
        >
          <div className="token-panel-header">
            <h2 id={titleId}>
              <span aria-hidden="true">🔑</span>
              {t.tokenTitle}
            </h2>
            <button
              type="button"
              className="token-close"
              aria-label={t.close}
              onClick={() => {
                onOpenChange(false)
                buttonRef.current?.focus()
              }}
            >
              <span aria-hidden="true">✕</span>
            </button>
          </div>
          <p>{t.tokenDescription}</p>
          <p>
            {t.tokenHowTo}{' '}
            <a href={createTokenUrl} target="_blank" rel="noopener noreferrer">
              {t.tokenCreateLink} <span aria-hidden="true">↗</span>
            </a>
          </p>

          <form className="token-form" onSubmit={handleSubmit}>
            <label className="token-field">
              <span>{t.tokenLabel}</span>
              <input
                ref={inputRef}
                type="password"
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value)
                  setMessage('')
                }}
                placeholder={hasToken ? '••••••••••••' : t.tokenPlaceholder}
                autoComplete="off"
                spellCheck={false}
                maxLength={300}
              />
            </label>
            <label className="token-remember">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
                aria-describedby={hintId}
              />
              <span>{t.tokenRemember}</span>
            </label>
            <small id={hintId} className="token-hint">
              {t.tokenRememberHint}
            </small>
            <div className="token-actions">
              <button type="submit" className="token-save" disabled={!draft.trim()}>
                {t.tokenSave}
              </button>
              {hasToken && (
                <button
                  type="button"
                  className="token-remove"
                  onClick={() => {
                    clearGitHubToken('removed')
                    setMessage('removed')
                  }}
                >
                  {t.tokenRemove}
                </button>
              )}
            </div>
          </form>

          {message && (
            <p className={`token-message${isError ? ' is-error' : ''}`} role="status">
              {messageText[message]}
            </p>
          )}
          <p className="token-privacy">
            <span aria-hidden="true">🔒</span> {t.tokenPrivacy}
          </p>
        </div>
      )}
    </div>
  )
}
