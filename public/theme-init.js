// Applies the saved (or system) theme before the first paint, so the page
// never flashes the wrong colors. Kept tiny and outside the bundle on purpose;
// src/lib/theme.ts holds the same key and colors.
;(function () {
  var theme = 'dark'
  try {
    var stored = window.localStorage.getItem('katki-pusulasi:theme')
    if (stored === 'light' || stored === 'dark') {
      theme = stored
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      theme = 'light'
    }
  } catch {
    // Storage can be blocked; the dark default still works.
  }
  document.documentElement.setAttribute('data-theme', theme)
  var meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f6f8fa' : '#0d1117')
})()
