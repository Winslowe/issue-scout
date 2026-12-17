import type { FormEvent } from 'react'
import { labels, type Copy } from '../lib/i18n'
import { labelEmoji } from '../lib/issues'

interface SearchHeroProps {
  t: Copy
  query: string
  activeLabel: string
  isLoading: boolean
  onQueryChange: (query: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onQuickLabel: (label: string) => void
}

export function SearchHero({
  t,
  query,
  activeLabel,
  isLoading,
  onQueryChange,
  onSubmit,
  onQuickLabel,
}: SearchHeroProps) {
  return (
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
          onSubmit={onSubmit}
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
              onChange={(event) => onQueryChange(event.target.value)}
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
              className={activeLabel === item ? 'selected' : ''}
              aria-pressed={activeLabel === item}
              disabled={isLoading}
              onClick={() => onQuickLabel(item)}
            >
              <span aria-hidden="true">{labelEmoji[item]}</span>
              {item}
            </button>
          ))}
          <button
            type="button"
            className={activeLabel === '' ? 'selected' : ''}
            aria-pressed={activeLabel === ''}
            disabled={isLoading}
            onClick={() => onQuickLabel('')}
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
  )
}
