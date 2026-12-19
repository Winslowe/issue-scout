// Light or dark theme. public/theme-init.js applies the same choice before
// the first paint, so keep the key and the colors below in sync with it.
export type Theme = 'dark' | 'light'

export const themeStorageKey = 'katki-pusulasi:theme'

export const themeColors: Record<Theme, string> = {
  dark: '#0d1117',
  light: '#f6f8fa',
}

const lightQuery = '(prefers-color-scheme: light)'

function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light'
}

// The theme the user picked, or null to follow the system setting.
export function readStoredTheme(): Theme | null {
  try {
    const stored = window.localStorage.getItem(themeStorageKey)
    return isTheme(stored) ? stored : null
  } catch {
    return null
  }
}

export function getSystemTheme(): Theme {
  return typeof window.matchMedia === 'function' &&
    window.matchMedia(lightQuery).matches
    ? 'light'
    : 'dark'
}

export function getActiveTheme(): Theme {
  const current = document.documentElement.dataset.theme
  return isTheme(current) ? current : readStoredTheme() ?? getSystemTheme()
}

let transitionTimer: number | undefined

export function applyTheme(theme: Theme, animate = false) {
  const root = document.documentElement
  if (animate) {
    root.classList.add('theme-transition')
    window.clearTimeout(transitionTimer)
    transitionTimer = window.setTimeout(
      () => root.classList.remove('theme-transition'),
      300,
    )
  }
  root.dataset.theme = theme
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', themeColors[theme])
}

export function storeTheme(theme: Theme) {
  try {
    window.localStorage.setItem(themeStorageKey, theme)
  } catch {
    // The theme still applies for this visit.
  }
}

// Follows system changes only while the user has not picked a theme.
export function subscribeToSystemTheme(listener: (theme: Theme) => void) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(lightQuery)
  const handleChange = () => {
    if (!readStoredTheme()) listener(query.matches ? 'light' : 'dark')
  }
  query.addEventListener('change', handleChange)
  return () => query.removeEventListener('change', handleChange)
}
