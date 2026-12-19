import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { copy } from '../lib/i18n'
import { readStoredTheme, themeColors } from '../lib/theme'
import { ThemeToggle } from './ThemeToggle'

const t = copy.en

afterEach(() => {
  delete document.documentElement.dataset.theme
  document.head.querySelector('meta[name="theme-color"]')?.remove()
})

describe('ThemeToggle', () => {
  it('switches between dark and light and remembers the choice', async () => {
    const meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.append(meta)
    document.documentElement.dataset.theme = 'dark'
    render(<ThemeToggle t={t} />)

    await userEvent.click(screen.getByRole('button', { name: t.themeToLight }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(readStoredTheme()).toBe('light')
    expect(meta.content).toBe(themeColors.light)

    await userEvent.click(screen.getByRole('button', { name: t.themeToDark }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(readStoredTheme()).toBe('dark')
  })

  it('starts from the theme set before the first paint', () => {
    document.documentElement.dataset.theme = 'light'
    render(<ThemeToggle t={t} />)
    expect(screen.getByRole('button', { name: t.themeToDark })).toBeTruthy()
  })
})
