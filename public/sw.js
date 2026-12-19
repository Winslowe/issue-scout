// IssueScout service worker: makes the app installable and lets it open
// without a connection. It only caches this site's own files. GitHub API
// responses, avatars and the token are never touched: those requests go
// straight to the network as usual.
const cacheName = 'issue-scout-v1'
// Build files are served with Vary: Origin, and module scripts are requested
// with an Origin header, so matching must ignore Vary or nothing would match.
const matchOptions = { ignoreVary: true, ignoreSearch: true }
const shellFiles = ['/', '/theme-init.js', '/favicon.svg', '/manifest.webmanifest', '/icon-192.png']

// Hashed build files referenced by an index.html, e.g. /assets/index-abc.js.
function getAssetUrls(html) {
  return [...new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css)/g) ?? [])]
}

// Parts loaded on demand (the Issue detail view) are imported by the main
// script as "./Name-hash.js", so they are found there.
function getLazyChunkUrls(script) {
  return [...script.matchAll(/["'`]\.\/([\w-]+\.js)["'`]/g)].map(
    (match) => `/assets/${match[1]}`,
  )
}

async function cacheAsset(cache, url) {
  const cached = await cache.match(url, matchOptions)
  if (cached) return cached
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  await cache.put(url, response.clone())
  return response
}

// Caches the page and the build files it needs, and drops build files of
// older versions, so the cache never grows past one release.
async function cacheShell(response) {
  const cache = await caches.open(cacheName)
  const html = await response.clone().text()
  const assets = getAssetUrls(html)
  await cache.put('/', response)
  const lazyChunks = []
  for (const url of assets) {
    const asset = await cacheAsset(cache, url)
    if (url.endsWith('.js')) {
      lazyChunks.push(...getLazyChunkUrls(await asset.clone().text()))
    }
  }
  for (const url of lazyChunks) {
    try {
      await cacheAsset(cache, url)
      assets.push(url)
    } catch {
      // Not a real chunk; the app loads it from the network when online.
    }
  }
  const keep = new Set(assets)
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith('/assets/') && !keep.has(pathname)) {
      await cache.delete(request)
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName)
      await cache.addAll(shellFiles.slice(1))
      const response = await fetch('/', { cache: 'no-store' })
      if (response.ok) await cacheShell(response)
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== cacheName) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Pages: network first so a new release shows up at once; the cached
  // page is only used when the network fails.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request)
          if (response.ok && url.pathname === '/') {
            event.waitUntil(cacheShell(response.clone()))
          }
          return response
        } catch (error) {
          const cached = await caches.match('/', matchOptions)
          if (cached) return cached
          throw error
        }
      })(),
    )
    return
  }

  // Build files never change (their names carry a hash): cache first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request, matchOptions)
        if (cached) return cached
        const response = await fetch(request)
        if (response.ok) {
          const cache = await caches.open(cacheName)
          await cache.put(request, response.clone())
        }
        return response
      })(),
    )
    return
  }

  // Other own files (icons, manifest, theme script): network first, so
  // updates arrive, with the cached copy as the offline fallback.
  if (shellFiles.includes(url.pathname) || url.pathname.endsWith('.png')) {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request)
          if (response.ok) {
            const cache = await caches.open(cacheName)
            await cache.put(request, response.clone())
          }
          return response
        } catch (error) {
          const cached = await caches.match(request, matchOptions)
          if (cached) return cached
          throw error
        }
      })(),
    )
  }
})
