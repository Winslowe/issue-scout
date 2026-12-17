export interface GitHubLabel {
  name: string
  color?: string
}

export interface GitHubUser {
  login: string
  avatar_url: string
  html_url: string
}

export interface GitHubMilestone {
  title: string
  html_url: string
  due_on?: string | null
}

export interface GitHubRepository {
  html_url: string
  description: string | null
  language: string | null
  stargazers_count: number
  updated_at: string
  default_branch: string
}

export interface GitHubReactions {
  total_count: number
  '+1'?: number
  '-1'?: number
  laugh?: number
  hooray?: number
  confused?: number
  heart?: number
  rocket?: number
  eyes?: number
}

export interface GitHubCommunityProfile {
  files?: {
    contributing?: { html_url?: string } | null
    readme?: { html_url?: string } | null
  } | null
}

export interface GitHubIssue {
  title: string
  html_url: string
  repository_url: string
  user?: GitHubUser | null
  assignees?: GitHubUser[]
  milestone?: GitHubMilestone | null
  number: number
  body: string | null
  created_at: string
  updated_at: string
  comments: number
  reactions?: GitHubReactions
  state: 'open' | 'closed'
  labels: GitHubLabel[]
}

export interface GitHubPullRequestSummary {
  number: number
  title: string
  html_url: string
  state: 'open' | 'closed'
}

export interface GitHubIssueComment {
  id: number
  html_url: string
  user?: GitHubUser | null
  body: string | null
  created_at: string
  updated_at: string
}

export interface GitHubCommentsPage {
  items: GitHubIssueComment[]
  hasNextPage: boolean
}

export interface GitHubSearchResponse {
  total_count: number
  items: GitHubIssue[]
}

export interface IssueFilters {
  query: string
  repository: string
  language: string
  label: string
  unassignedOnly: boolean
  hideStale: boolean
  excludeLabels: string
  state: 'open' | 'closed' | 'all'
  sort: 'updated' | 'created' | 'comments' | 'reactions' | 'fit'
  order: 'desc' | 'asc'
}

export type ExperienceLevel = 'any' | 'beginner' | 'experienced'

export interface UserPreferences {
  preferredLanguage: string
  experienceLevel: ExperienceLevel
}

export interface SavedSearch {
  id: string
  name: string
  filters: IssueFilters
}

export type StoredIssueFilters = Omit<
  IssueFilters,
  'unassignedOnly' | 'hideStale' | 'excludeLabels'
> &
  Partial<
    Pick<IssueFilters, 'unassignedOnly' | 'hideStale' | 'excludeLabels'>
  >

export interface StoredSavedSearch {
  id: string
  name: string
  filters: StoredIssueFilters
}

export interface ContributionChecklist {
  reviewIssue: boolean
  readGuidelines: boolean
  testChange: boolean
}

export interface ContributionChecklistState {
  value: ContributionChecklist
  storageError: boolean
}

export type Locale = 'tr' | 'en'

export interface IssueRoute {
  owner: string
  repository: string
  number: number
}

export type RateLimitResource = 'core' | 'search'

export interface GitHubRateLimit {
  resource: RateLimitResource
  remaining: number
  limit: number
  resetAt: number
}

export type RateLimitSnapshot = Partial<Record<RateLimitResource, GitHubRateLimit>>

export interface CachedGitHubResponse {
  body: string
  status: number
  statusText: string
  headers: [string, string][]
  expiresAt: number
  staleUntil: number
  // Long-lived entries (repository details) are kept across tabs and visits.
  persistent?: boolean
}

export interface SavedIssuesState {
  items: GitHubIssue[]
  storageError: boolean
}

export interface SavedSearchesState {
  items: SavedSearch[]
  storageError: boolean
}

export interface UserPreferencesState {
  value: UserPreferences
  storageError: boolean
}

export type IssueSignal =
  | 'beginner'
  | 'helpWanted'
  | 'unassigned'
  | 'assigned'
  | 'stale'
  | 'closed'
  | 'noLabels'
