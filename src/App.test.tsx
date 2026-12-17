import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { githubResponseCache, resetRateLimits } from './lib/github-api'
import { jsonResponse, makeIssue } from './test/fixtures'

const issues = [
  makeIssue({ number: 1, title: 'Add dark mode toggle' }),
  makeIssue({ number: 2, title: 'Fix typo in README', labels: [{ name: 'documentation' }] }),
]

function mockGitHub() {
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input)
    if (url.startsWith('https://api.github.com/search/issues')) {
      return jsonResponse({ total_count: issues.length, items: issues })
    }
    if (url.endsWith('/issues/1')) return jsonResponse(issues[0])
    if (url.includes('/comments')) return jsonResponse([])
    if (url.includes('/timeline')) return jsonResponse([])
    if (url.includes('/community/profile')) return jsonResponse({ files: {} })
    if (url === 'https://api.github.com/repos/acme/widgets') {
      return jsonResponse({
        html_url: 'https://github.com/acme/widgets',
        description: 'Widgets',
        language: 'TypeScript',
        stargazers_count: 10,
        updated_at: new Date().toISOString(),
        default_branch: 'main',
      })
    }
    return jsonResponse({ message: 'Not Found' }, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const searchUrls = (fetchMock: ReturnType<typeof mockGitHub>) =>
  fetchMock.mock.calls
    .map(([input]) => String(input))
    .filter((url) => url.includes('/search/issues'))
    .map((url) => new URL(url).searchParams.get('q'))

beforeEach(() => {
  githubResponseCache.clear()
  resetRateLimits()
  window.localStorage.setItem('katki-pusulasi:locale', 'en')
  window.scrollTo = vi.fn()
})

describe('App', () => {
  it('searches on load and lists the results', async () => {
    const fetchMock = mockGitHub()
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Add dark mode toggle' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Fix typo in README' })).toBeTruthy()
    expect(searchUrls(fetchMock)[0]).toBe('is:issue is:open label:"good first issue"')
  })

  it('runs a new search from a quick filter', async () => {
    const fetchMock = mockGitHub()
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { name: 'Add dark mode toggle' })

    const quickFilters = screen.getByRole('group', { name: 'Quick filters' })
    await user.click(within(quickFilters).getByRole('button', { name: /bug/ }))

    await waitFor(() =>
      expect(searchUrls(fetchMock).at(-1)).toBe('is:issue is:open label:"bug"'),
    )
    expect(window.location.search).toContain('label=bug')
  })

  it('opens and closes the GitHub token panel', async () => {
    mockGitHub()
    const user = userEvent.setup()
    render(<App />)

    const tokenButton = screen.getByRole('button', { name: 'GitHub token' })
    await user.click(tokenButton)
    const dialog = screen.getByRole('dialog', { name: 'Use your own GitHub token' })
    await user.type(within(dialog).getByLabelText('Personal access token'), 'nope')
    await user.click(within(dialog).getByRole('button', { name: 'Save token' }))
    expect(within(dialog).getByRole('status').textContent).toContain(
      'does not look like a GitHub token',
    )

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(tokenButton)
  })

  it('opens an Issue detail page and goes back', async () => {
    mockGitHub()
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('heading', { name: 'Add dark mode toggle' })

    await user.click(screen.getAllByRole('button', { name: /View details/ })[0])
    expect(window.location.hash).toBe('#/issue/acme/widgets/1')
    const title = await screen.findByRole('heading', {
      level: 1,
      name: 'Add dark mode toggle',
    })
    expect(document.activeElement).toBe(title)

    await user.click(screen.getByRole('button', { name: /Back to/ }))
    await waitFor(() => expect(window.location.hash).toBe(''))
    // Focus returns to the card that opened the Issue.
    await waitFor(() =>
      expect(document.activeElement?.closest('[data-issue-url]')?.getAttribute('data-issue-url')).toBe(
        issues[0].html_url,
      ),
    )
  })
})
