import { isGitHubIssue, isRecord } from './guards'
import type {
  ContributionChecklist,
  ContributionChecklistState,
  IssueFilters,
  Locale,
  SavedIssuesState,
  SavedSearchesState,
  StoredIssueFilters,
  StoredSavedSearch,
  UserPreferences,
  UserPreferencesState,
} from './types'

export const savedIssuesStorageKey = 'katki-pusulasi:saved-issues'

export const savedSearchesStorageKey = 'katki-pusulasi:saved-searches'

export const userPreferencesStorageKey = 'katki-pusulasi:preferences'

export const contributionChecklistStoragePrefix = 'katki-pusulasi:checklist:'

export const maxSavedSearches = 10

export const localeStorageKey = 'katki-pusulasi:locale'

export function readLocale(): Locale {
  try {
    const stored = window.localStorage.getItem(localeStorageKey)
    if (stored === 'tr' || stored === 'en') return stored
  } catch {
    // Fall through to the browser language.
  }
  return window.navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en'
}

export function storeLocale(locale: Locale) {
  try {
    window.localStorage.setItem(localeStorageKey, locale)
  } catch {
    // The selected language still applies for this visit.
  }
}

export function readSavedIssues(): SavedIssuesState {
  let serialized: string | null
  try {
    serialized = window.localStorage.getItem(savedIssuesStorageKey)
  } catch {
    return { items: [], storageError: true }
  }

  if (!serialized) return { items: [], storageError: false }

  try {
    const parsed: unknown = JSON.parse(serialized)
    if (!Array.isArray(parsed)) return { items: [], storageError: true }

    const items = parsed.filter(isGitHubIssue)
    return { items, storageError: items.length !== parsed.length }
  } catch {
    return { items: [], storageError: true }
  }
}

export const defaultContributionChecklist: ContributionChecklist = {
  reviewIssue: false,
  readGuidelines: false,
  testChange: false,
}

export function isContributionChecklist(
  value: unknown,
): value is ContributionChecklist {
  return (
    isRecord(value) &&
    typeof value.reviewIssue === 'boolean' &&
    typeof value.readGuidelines === 'boolean' &&
    typeof value.testChange === 'boolean'
  )
}

export function readContributionChecklist(issueUrl: string): ContributionChecklistState {
  try {
    const serialized = window.localStorage.getItem(
      `${contributionChecklistStoragePrefix}${issueUrl}`,
    )
    if (!serialized) {
      return { value: defaultContributionChecklist, storageError: false }
    }

    const parsed: unknown = JSON.parse(serialized)
    if (!isContributionChecklist(parsed)) {
      return { value: defaultContributionChecklist, storageError: true }
    }

    return { value: parsed, storageError: false }
  } catch {
    return { value: defaultContributionChecklist, storageError: true }
  }
}

export function isStoredIssueFilters(value: unknown): value is StoredIssueFilters {
  return (
    isRecord(value) &&
    typeof value.query === 'string' &&
    typeof value.repository === 'string' &&
    typeof value.language === 'string' &&
    typeof value.label === 'string' &&
    (value.unassignedOnly === undefined ||
      typeof value.unassignedOnly === 'boolean') &&
    (value.hideStale === undefined || typeof value.hideStale === 'boolean') &&
    (value.excludeLabels === undefined ||
      typeof value.excludeLabels === 'string') &&
    (value.state === 'open' || value.state === 'closed' || value.state === 'all') &&
    (value.sort === 'updated' ||
      value.sort === 'created' ||
      value.sort === 'comments' ||
      value.sort === 'reactions' ||
      value.sort === 'fit') &&
    (value.order === 'asc' || value.order === 'desc')
  )
}

export function isSavedSearch(value: unknown): value is StoredSavedSearch {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    isStoredIssueFilters(value.filters)
  )
}

export function normalizeStoredIssueFilters(
  filters: StoredIssueFilters,
): IssueFilters {
  return {
    ...filters,
    unassignedOnly: filters.unassignedOnly ?? false,
    hideStale: filters.hideStale ?? false,
    excludeLabels: filters.excludeLabels ?? '',
  }
}

export function readSavedSearches(): SavedSearchesState {
  let serialized: string | null
  try {
    serialized = window.localStorage.getItem(savedSearchesStorageKey)
  } catch {
    return { items: [], storageError: true }
  }

  if (!serialized) return { items: [], storageError: false }

  try {
    const parsed: unknown = JSON.parse(serialized)
    if (!Array.isArray(parsed)) return { items: [], storageError: true }

    const storedItems = parsed
      .filter(isSavedSearch)
      .slice(0, maxSavedSearches)
    const items = storedItems.map((item) => ({
      ...item,
      filters: normalizeStoredIssueFilters(item.filters),
    }))
    return { items, storageError: storedItems.length !== parsed.length }
  } catch {
    return { items: [], storageError: true }
  }
}

export const defaultUserPreferences: UserPreferences = {
  preferredLanguage: '',
  experienceLevel: 'any',
}

export function readUserPreferences(): UserPreferencesState {
  let serialized: string | null
  try {
    serialized = window.localStorage.getItem(userPreferencesStorageKey)
  } catch {
    return { value: defaultUserPreferences, storageError: true }
  }

  if (!serialized) return { value: defaultUserPreferences, storageError: false }

  try {
    const parsed: unknown = JSON.parse(serialized)
    if (
      !isRecord(parsed) ||
      typeof parsed.preferredLanguage !== 'string' ||
      (parsed.experienceLevel !== 'any' &&
        parsed.experienceLevel !== 'beginner' &&
        parsed.experienceLevel !== 'experienced')
    ) {
      return { value: defaultUserPreferences, storageError: true }
    }

    return {
      value: {
        preferredLanguage: parsed.preferredLanguage,
        experienceLevel: parsed.experienceLevel,
      },
      storageError: false,
    }
  } catch {
    return { value: defaultUserPreferences, storageError: true }
  }
}
