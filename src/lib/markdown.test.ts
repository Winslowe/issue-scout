import { describe, expect, it } from 'vitest'
import { getIssueExcerpt, transformMarkdownUrl } from './markdown'

describe('transformMarkdownUrl', () => {
  it('keeps http, https and mailto links', () => {
    expect(transformMarkdownUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(transformMarkdownUrl('http://example.com/')).toBe('http://example.com/')
    expect(transformMarkdownUrl('mailto:dev@example.com')).toBe('mailto:dev@example.com')
  })

  it('resolves relative links against github.com', () => {
    expect(transformMarkdownUrl('/acme/widgets/pull/2')).toBe(
      'https://github.com/acme/widgets/pull/2',
    )
  })

  it.each([
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    ' javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
  ])('drops %s', (url) => {
    expect(transformMarkdownUrl(url)).toBe('')
  })
})

describe('getIssueExcerpt', () => {
  it('strips Markdown syntax', () => {
    expect(
      getIssueExcerpt('## Summary\n\n- **Bold** and [a link](https://x.y) with `code`'),
    ).toBe('Summary Bold and a link with code')
  })

  it('drops HTML comments, tags and code blocks from Issue templates', () => {
    expect(
      getIssueExcerpt('<!-- Please describe -->\n<details><summary>Logs</summary>\n```\nstack\n```\n</details>\nReal text'),
    ).toBe('Logs Real text')
  })

  it('unescapes Markdown escapes instead of showing backslashes', () => {
    expect(getIssueExcerpt('Expose \\`.pre-commit-hooks.yaml\\` entry')).toBe(
      'Expose .pre-commit-hooks.yaml entry',
    )
  })

  it('truncates long text with an ellipsis', () => {
    const excerpt = getIssueExcerpt('word '.repeat(100), 20)
    expect(excerpt.endsWith('…')).toBe(true)
    expect(excerpt.length).toBeLessThanOrEqual(21)
  })
})
