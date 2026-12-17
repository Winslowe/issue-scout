import { useState } from 'react'
import { labels, languages, type Copy } from '../lib/i18n'
import { maxSavedSearches } from '../lib/storage'
import type {
  ExperienceLevel,
  IssueFilters,
  SavedSearch,
  UserPreferences,
} from '../lib/types'

interface FiltersSidebarProps {
  t: Copy
  filters: IssueFilters
  experienceLevel: ExperienceLevel
  activeFilterCount: number
  hasPendingChanges: boolean
  hasSearched: boolean
  isLoading: boolean
  numberFormat: Intl.NumberFormat
  savedSearches: SavedSearch[]
  selectedSavedSearchId: string
  savedSearchName: string
  onFilterChange: (changes: Partial<IssueFilters>) => void
  onPreferencesChange: (changes: Partial<UserPreferences>) => void
  onReset: () => void
  onRunSavedSearch: (savedSearch: SavedSearch) => void
  onSelectSavedSearchId: (id: string) => void
  onSavedSearchNameChange: (name: string) => void
  onSaveSearch: () => void
  onRemoveSavedSearch: () => void
}

// The filter fields belong to the search form in the hero (form="issue-search-form"),
// so pressing Enter or "Apply" anywhere submits the same search.
export function FiltersSidebar({
  t,
  filters,
  experienceLevel,
  activeFilterCount,
  hasPendingChanges,
  hasSearched,
  isLoading,
  numberFormat,
  savedSearches,
  selectedSavedSearchId,
  savedSearchName,
  onFilterChange,
  onPreferencesChange,
  onReset,
  onRunSavedSearch,
  onSelectSavedSearchId,
  onSavedSearchNameChange,
  onSaveSearch,
  onRemoveSavedSearch,
}: FiltersSidebarProps) {
  const [filtersOpen, setFiltersOpen] = useState(false)

  return (
    <aside
      className={`filters-sidebar${filtersOpen ? ' is-open' : ''}`}
      aria-labelledby="filters-title"
    >
      <button
        className="filters-mobile-toggle"
        type="button"
        aria-expanded={filtersOpen}
        aria-controls="filters-panel"
        onClick={() => setFiltersOpen((open) => !open)}
      >
        <span className="filters-mobile-toggle-label">
          <span aria-hidden="true">🎯</span>
          {t.filters}
          {activeFilterCount > 0 && (
            <span className="filters-mobile-count">{activeFilterCount}</span>
          )}
        </span>
        <span className="filters-mobile-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      <div id="filters-panel" className="filters-panel">
        <header className="filters-heading">
          <div className="filters-title">
            <span className="filters-icon" aria-hidden="true">🎯</span>
            <div>
              <h2 id="filters-title">{t.filters}</h2>
              <span
                key={activeFilterCount}
                className={`active-filter-badge${activeFilterCount ? ' has-filters' : ''}`}
                aria-live="polite"
              >
                {activeFilterCount
                  ? t.activeFilters.replace('{count}', String(activeFilterCount))
                  : t.noActiveFilters}
              </span>
            </div>
          </div>
          <button
            className="clear-filters-button"
            type="button"
            onClick={onReset}
            disabled={isLoading}
          >
            <span aria-hidden="true">🧹</span>
            {t.clearFilters}
          </button>
        </header>
        <p className="filters-description">{t.filterDescription}</p>

        <div className="filter-groups">
          <fieldset className="filter-group">
            <legend>
              <span aria-hidden="true">📦</span>
              {t.groupScope}
            </legend>
            <div className="filter-group-fields">
              <label className="filter-field filter-field-wide">
                <span>{t.repository}</span>
                <input
                  form="issue-search-form"
                  value={filters.repository}
                  onChange={(event) => onFilterChange({ repository: event.target.value })}
                  maxLength={140}
                  placeholder={t.repositoryPlaceholder}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={isLoading}
                />
              </label>
              <label className="filter-field">
                <span>{t.language}</span>
                <select
                  form="issue-search-form"
                  value={filters.language}
                  onChange={(event) => {
                    const preferredLanguage = event.target.value
                    onFilterChange({ language: preferredLanguage })
                    onPreferencesChange({ preferredLanguage })
                  }}
                  disabled={isLoading}
                >
                  <option value="">{t.anyLanguage}</option>
                  {languages.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <label className="filter-field">
                <span>{t.label}</span>
                <select
                  form="issue-search-form"
                  value={filters.label}
                  onChange={(event) => onFilterChange({ label: event.target.value })}
                  disabled={isLoading}
                >
                  <option value="">{t.anyLabel}</option>
                  {labels.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>

          <fieldset className="filter-group">
            <legend>
              <span aria-hidden="true">🧭</span>
              {t.groupStatus}
            </legend>
            <div className="filter-group-fields">
              <label className="filter-field">
                <span>{t.state}</span>
                <select
                  form="issue-search-form"
                  value={filters.state}
                  onChange={(event) =>
                    onFilterChange({ state: event.target.value as IssueFilters['state'] })
                  }
                  disabled={isLoading}
                >
                  <option value="open">{t.open}</option>
                  <option value="closed">{t.closed}</option>
                  <option value="all">{t.anyState}</option>
                </select>
              </label>
              <label className="filter-field">
                <span>{t.experienceLevel}</span>
                <select
                  value={experienceLevel}
                  onChange={(event) => {
                    const experienceLevel = event.target.value
                    if (
                      experienceLevel === 'any' ||
                      experienceLevel === 'beginner' ||
                      experienceLevel === 'experienced'
                    ) {
                      onPreferencesChange({ experienceLevel })
                    }
                  }}
                  disabled={isLoading}
                >
                  <option value="any">{t.anyExperience}</option>
                  <option value="beginner">{t.beginnerExperience}</option>
                  <option value="experienced">{t.experiencedExperience}</option>
                </select>
              </label>
              <label className="filter-field">
                <span>{t.sort}</span>
                <select
                  form="issue-search-form"
                  value={filters.sort}
                  onChange={(event) => {
                    const nextSort = event.target.value as IssueFilters['sort']
                    onFilterChange({ sort: nextSort })
                    if (nextSort === 'fit') onFilterChange({ order: 'desc' })
                  }}
                  disabled={isLoading}
                >
                  <option value="updated">{t.recentlyUpdated}</option>
                  <option value="created">{t.newest}</option>
                  <option value="comments">{t.mostCommented}</option>
                  <option value="reactions">{t.mostReactions}</option>
                  <option value="fit">{t.bestMatch}</option>
                </select>
              </label>
              <label className="filter-field">
                <span>{t.order}</span>
                <select
                  form="issue-search-form"
                  value={filters.order}
                  onChange={(event) =>
                    onFilterChange({ order: event.target.value as IssueFilters['order'] })
                  }
                  disabled={isLoading || filters.sort === 'fit'}
                >
                  <option value="desc">{t.descending}</option>
                  <option value="asc">{t.ascending}</option>
                </select>
              </label>
            </div>
          </fieldset>

          <fieldset className="filter-group filter-group-refine">
            <legend>
              <span aria-hidden="true">🧪</span>
              {t.groupRefine}
            </legend>
            <div className="filter-group-fields">
              <label className="filter-toggle">
                <input
                  form="issue-search-form"
                  type="checkbox"
                  checked={filters.unassignedOnly}
                  onChange={(event) => onFilterChange({ unassignedOnly: event.target.checked })}
                  disabled={isLoading}
                />
                <span className="filter-toggle-switch" aria-hidden="true" />
                <span>{t.unassignedOnly}</span>
              </label>
              <label className="filter-toggle">
                <input
                  form="issue-search-form"
                  type="checkbox"
                  checked={filters.hideStale}
                  onChange={(event) => onFilterChange({ hideStale: event.target.checked })}
                  disabled={isLoading}
                />
                <span className="filter-toggle-switch" aria-hidden="true" />
                <span>{t.hideStale}</span>
              </label>
              <label className="filter-field">
                <span>{t.excludeLabels}</span>
                <input
                  form="issue-search-form"
                  type="text"
                  maxLength={200}
                  value={filters.excludeLabels}
                  onChange={(event) => onFilterChange({ excludeLabels: event.target.value })}
                  placeholder={t.excludeLabelsPlaceholder}
                  aria-describedby="exclude-labels-hint"
                  spellCheck={false}
                  disabled={isLoading}
                />
                <small id="exclude-labels-hint" className="filter-field-hint">
                  {t.excludeLabelsHint}
                </small>
              </label>
            </div>
          </fieldset>
        </div>

        <details
          className="saved-search-panel"
          onToggle={(event) => {
            const panel = event.currentTarget
            if (panel.open) {
              panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
            }
          }}
        >
          <summary className="saved-search-intro">
            <span className="saved-search-summary-title">
              <span aria-hidden="true">🔖</span>
              {t.savedSearches}
              <span className="saved-search-total">
                {numberFormat.format(savedSearches.length)}/
                {maxSavedSearches}
              </span>
            </span>
            <span className="saved-search-chevron" aria-hidden="true">
              ▾
            </span>
          </summary>
          <p className="saved-search-hint">{t.savedSearchesHint}</p>
          <div className="saved-search-toolbar">
            <select
              value={selectedSavedSearchId}
              aria-label={t.savedSearches}
              onChange={(event) => {
                const savedSearch = savedSearches.find(
                  (item) => item.id === event.target.value,
                )
                if (savedSearch) onRunSavedSearch(savedSearch)
                else onSelectSavedSearchId('')
              }}
              disabled={!savedSearches.length || isLoading}
            >
              <option value="">
                {savedSearches.length
                  ? t.selectSavedSearch
                  : t.noSavedSearches}
              </option>
              {savedSearches.map((savedSearch) => (
                <option key={savedSearch.id} value={savedSearch.id}>
                  {savedSearch.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              maxLength={60}
              value={savedSearchName}
              onChange={(event) => onSavedSearchNameChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  onSaveSearch()
                }
              }}
              placeholder={t.savedSearchPlaceholder}
              aria-label={t.savedSearchPlaceholder}
            />
            <button
              className="saved-search-save"
              type="button"
              onClick={onSaveSearch}
              disabled={
                !hasSearched ||
                isLoading ||
                savedSearches.length >= maxSavedSearches
              }
            >
              <span aria-hidden="true">💾</span>
              {t.saveSearch}
            </button>
            <button
              className="saved-search-remove"
              type="button"
              onClick={onRemoveSavedSearch}
              disabled={!selectedSavedSearchId || isLoading}
            >
              <span aria-hidden="true">🗑️</span>
              {t.removeSavedSearch}
            </button>
          </div>
          {savedSearches.length >= maxSavedSearches && (
            <p className="saved-search-limit">{t.savedSearchLimit}</p>
          )}
        </details>

        <div className="filter-footer">
          <p
            className={`filter-footer-note${hasPendingChanges ? ' is-pending' : ''}`}
            role="status"
          >
            <span aria-hidden="true">{hasPendingChanges ? '⚠️' : '💡'}</span>
            {hasPendingChanges ? t.unsavedChanges : t.personalizationNote}
          </p>
          <button
            className="filter-apply-button"
            form="issue-search-form"
            type="submit"
            disabled={isLoading}
          >
            {isLoading ? t.searching : t.applyFilters}
            {!isLoading && <span aria-hidden="true">→</span>}
          </button>
        </div>
      </div>
    </aside>
  )
}
