import { staleIssueThreshold } from './issues'
import type { IssueFilters } from './types'

export const initialFilters: IssueFilters = {
  query: '',
  repository: '',
  language: '',
  label: 'good first issue',
  unassignedOnly: false,
  hideStale: false,
  excludeLabels: '',
  state: 'open',
  sort: 'updated',
  order: 'desc',
}

export function readFiltersFromUrl(preferredLanguage = ''): IssueFilters {
  const params = new URLSearchParams(window.location.search)
  const state = params.get('state')
  const sort = params.get('sort')
  const order = params.get('order')

  return {
    query: clampUrlParam(params.get('q')) ?? initialFilters.query,
    repository: clampUrlParam(params.get('repo'), 140) ?? initialFilters.repository,
    language: params.has('language')
      ? clampUrlParam(params.get('language'), 40) ?? ''
      : preferredLanguage || initialFilters.language,
    label: params.has('label')
      ? clampUrlParam(params.get('label'), 50) ?? ''
      : initialFilters.label,
    unassignedOnly: params.get('unassigned') === '1',
    hideStale: params.get('hide-stale') === '1',
    excludeLabels: clampUrlParam(params.get('exclude-labels')) ?? '',
    state:
      state === 'open' || state === 'closed' || state === 'all'
        ? state
        : initialFilters.state,
    sort:
      sort === 'updated' ||
      sort === 'created' ||
      sort === 'comments' ||
      sort === 'reactions' ||
      sort === 'fit'
        ? sort
        : initialFilters.sort,
    order: order === 'asc' || order === 'desc' ? order : initialFilters.order,
  }
}

export function writeFiltersToUrl(filters: IssueFilters) {
  const params = new URLSearchParams()
  const query = filters.query.trim()
  const repository = filters.repository.trim()
  const excludedLabels = filters.excludeLabels.trim()

  if (query) params.set('q', query)
  if (repository) params.set('repo', repository)
  // Language and label are always written: an empty value is meaningful
  // because their defaults (saved preference / "good first issue") differ.
  params.set('language', filters.language)
  params.set('label', filters.label)
  if (filters.unassignedOnly) params.set('unassigned', '1')
  if (filters.hideStale) params.set('hide-stale', '1')
  if (excludedLabels) params.set('exclude-labels', excludedLabels)
  if (filters.state !== initialFilters.state) params.set('state', filters.state)
  if (filters.sort !== initialFilters.sort) params.set('sort', filters.sort)
  if (filters.order !== initialFilters.order) params.set('order', filters.order)

  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}?${params.toString()}${window.location.hash}`,
  )
}

export function countActiveFilters(filters: IssueFilters) {
  return [
    filters.repository.trim() !== '',
    filters.language !== '',
    filters.label !== '',
    filters.unassignedOnly,
    filters.hideStale,
    filters.excludeLabels.trim() !== '',
    filters.state !== initialFilters.state,
  ].filter(Boolean).length
}

export function areFiltersEqual(left: IssueFilters, right: IssueFilters) {
  return (
    left.query.trim() === right.query.trim() &&
    left.repository.trim() === right.repository.trim() &&
    left.language === right.language &&
    left.label === right.label &&
    left.unassignedOnly === right.unassignedOnly &&
    left.hideStale === right.hideStale &&
    left.excludeLabels.trim() === right.excludeLabels.trim() &&
    left.state === right.state &&
    left.sort === right.sort &&
    (left.sort === 'fit' || left.order === right.order)
  )
}

export function clampUrlParam(value: string | null, maxLength = 200) {
  return value === null ? null : value.slice(0, maxLength)
}

export function buildGitHubQuery(filters: IssueFilters) {
  const queryParts = [filters.query.trim()].filter(Boolean)

  queryParts.push('is:issue')
  if (filters.state !== 'all') queryParts.push(`is:${filters.state}`)
  if (filters.unassignedOnly) queryParts.push('no:assignee')
  if (filters.hideStale) {
    const updatedAfter = new Date(Date.now() - staleIssueThreshold)
      .toISOString()
      .slice(0, 10)
    queryParts.push(`updated:>${updatedAfter}`)
  }
  if (filters.repository) queryParts.push(`repo:${filters.repository}`)
  if (filters.language) queryParts.push(`language:${filters.language}`)
  const escapeLabel = (value: string) =>
    value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  if (filters.label) queryParts.push(`label:"${escapeLabel(filters.label)}"`)
  filters.excludeLabels
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .forEach((item) => {
      queryParts.push(`-label:"${escapeLabel(item)}"`)
    })

  return queryParts.join(' ')
}
