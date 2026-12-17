import { useEffect, useState } from 'react'

export function BackToTop({ label }: { label: string }) {
  const [showBackToTop, setShowBackToTop] = useState(false)

  useEffect(() => {
    const updateBackToTop = () => setShowBackToTop(window.scrollY > 640)
    updateBackToTop()
    window.addEventListener('scroll', updateBackToTop, { passive: true })
    return () => window.removeEventListener('scroll', updateBackToTop)
  }, [])

  return (
    <button
      className={`back-to-top${showBackToTop ? ' is-visible' : ''}`}
      type="button"
      aria-label={label}
      tabIndex={showBackToTop ? 0 : -1}
      aria-hidden={!showBackToTop}
      onClick={() => {
        const reduceMotion = window.matchMedia(
          '(prefers-reduced-motion: reduce)',
        ).matches
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
      }}
    >
      <span aria-hidden="true">↑</span>
    </button>
  )
}
