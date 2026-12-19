import type { Copy } from '../lib/i18n'

interface DetailSkeletonProps {
  t: Copy
  onBack: () => void
}

// Shown while an Issue loads from GitHub, and while the detail view's own
// code (loaded on demand) downloads.
export function DetailSkeleton({ t, onBack }: DetailSkeletonProps) {
  return (
    <section className="detail-state-panel">
      <button className="back-button" type="button" onClick={onBack}>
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
  )
}
