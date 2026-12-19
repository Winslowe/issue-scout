import { useEffect, useState } from 'react'
import type { Copy } from '../lib/i18n'
import {
  applyTheme,
  getActiveTheme,
  storeTheme,
  subscribeToSystemTheme,
  type Theme,
} from '../lib/theme'

interface ThemeToggleProps {
  t: Copy
}

export function ThemeToggle({ t }: ThemeToggleProps) {
  const [theme, setTheme] = useState<Theme>(getActiveTheme)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => subscribeToSystemTheme(setTheme), [])

  const nextTheme: Theme = theme === 'dark' ? 'light' : 'dark'
  const label = nextTheme === 'light' ? t.themeToLight : t.themeToDark

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={label}
      title={label}
      onClick={() => {
        applyTheme(nextTheme, true)
        storeTheme(nextTheme)
        setTheme(nextTheme)
      }}
    >
      {theme === 'dark' ? (
        // Moon: the dark theme is on.
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
          <path
            d="M20.5 14.4A8.5 8.5 0 0 1 9.6 3.5a8.5 8.5 0 1 0 10.9 10.9Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        // Sun: the light theme is on.
        <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
          <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
          <path
            d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )}
    </button>
  )
}
