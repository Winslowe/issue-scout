import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  githubResponseCache,
  publishRateLimit,
  resetRateLimits,
} from '../lib/github-api'
import { copy } from '../lib/i18n'
import { jsonResponse } from '../test/fixtures'
import { LinkedWork } from './LinkedWork'

const t = copy.en
const timelineUrl =
  'https://api.github.com/repos/acme/widgets/issues/1/timeline?per_page=100'
const secondPageUrl = `${timelineUrl}&page=2`

const pullRequestEvent = (number: number) => ({
  event: 'cross-referenced',
  source: {
    issue: {
      number,
      title: `PR ${number}`,
      html_url: `https://github.com/acme/widgets/pull/${number}`,
      state: 'open',
      pull_request: {},
    },
  },
})

const renderLinkedWork = () =>
  render(
    <LinkedWork owner="acme" repository="widgets" issueNumber={1} locale="en" t={t} />,
  )

beforeEach(() => {
  githubResponseCache.clear()
  resetRateLimits()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('LinkedWork', () => {
  it('reads only the first timeline page until asked for more', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url === timelineUrl
        ? new Response(JSON.stringify([pullRequestEvent(5)]), {
            headers: { link: `<${secondPageUrl}>; rel="next"` },
          })
        : jsonResponse([pullRequestEvent(9)]),
    )
    vi.stubGlobal('fetch', fetchMock)
    renderLinkedWork()

    expect(await screen.findByText('#5 PR 5')).toBeTruthy()
    expect(screen.getByText(t.timelinePartial)).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: t.timelineLoadMore }))
    expect(await screen.findByText('#9 PR 9')).toBeTruthy()
    expect(screen.getByText('#5 PR 5')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][0]).toBe(secondPageUrl)
    expect(screen.queryByRole('button', { name: t.timelineLoadMore })).toBeNull()
  })

  it('waits for a click when the hourly quota is almost used up', async () => {
    publishRateLimit({
      resource: 'core',
      remaining: 3,
      limit: 60,
      resetAt: Date.now() + 600_000,
    })
    const fetchMock = vi.fn(async () => jsonResponse([]))
    vi.stubGlobal('fetch', fetchMock)
    renderLinkedWork()

    expect(screen.getByText(t.optionalDeferred)).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: t.optionalLoad }))
    expect(await screen.findByText(t.noLinkedPullRequests)).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
