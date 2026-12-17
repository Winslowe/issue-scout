export function getIssueExcerpt(markdown: string, limit = 220) {
  const text = markdown
    // Issue templates often contain HTML comments and tags; they are not
    // shown on GitHub, so they should not appear in the excerpt either.
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    // Markdown escapes such as \` or \* show the character itself.
    .replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>+\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  return text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text
}

export const allowedMarkdownProtocols = new Set(['http:', 'https:', 'mailto:'])

// Resolves Markdown links against github.com and drops anything that is not
// http(s) or mailto, so rendered Issue text cannot point at script URLs or at
// paths on this site.
export function transformMarkdownUrl(url: string) {
  try {
    const resolved = new URL(url, 'https://github.com/')
    return allowedMarkdownProtocols.has(resolved.protocol) ? resolved.href : ''
  } catch {
    return ''
  }
}
