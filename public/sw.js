// Service worker: maakt de app installeerbaar op Android en laat hem ook zonder internet openen.
// Pagina's komen altijd eerst van het netwerk (dus altijd de nieuwste versie); alleen zonder
// internet gebruiken we de bewaarde kopie. Gegevens uit de database bewaart dit bestand niet; dat doet src/lib/saved.ts.
const CACHE = 'ardennen-shell-v2'
const EXTRA = ['icons/loading.svg', 'icons/icon-192.png']

// Bewaart de pagina met precies de bestanden die erbij horen, en ruimt oude versies op
async function saveShell(res) {
  const cache = await caches.open(CACHE)
  const html = await res.clone().text()
  const files = [...(html.match(/assets\/[\w.-]+/g) ?? []), ...EXTRA].map((f) => new URL(f, self.registration.scope).href)
  for (const url of files) if (!(await cache.match(url))) await cache.add(url)
  await cache.put('shell', res)
  for (const { url } of await cache.keys()) if (url.includes('/assets/') && !files.includes(url)) await cache.delete(url)
}

self.addEventListener('install', (event) => {
  self.skipWaiting()
  // Mislukt dit, dan gebeurt het bij de volgende keer openen
  event.waitUntil(fetch(self.registration.scope).then((res) => (res.ok ? saveShell(res) : undefined)).catch(() => {}))
})

self.addEventListener('activate', (event) => {
  // Alleen eigen oude versies: andere sites op hetzelfde adres hebben ook bewaarde bestanden
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('ardennen-shell-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          // 404 hoort erbij: GitHub geeft die status bij /reis/…, met de app als inhoud
          if (res.type === 'basic' && (res.ok || res.status === 404)) event.waitUntil(saveShell(res.clone()).catch(() => {}))
          return res
        })
        .catch(() => caches.open(CACHE).then((c) => c.match('shell')).then((r) => r || Response.error())),
    )
  } else if (request.method === 'GET' && request.url.startsWith(self.registration.scope)) {
    // Bestanden in assets/ veranderen nooit van inhoud, dus de kopie is altijd goed; de rest eerst van het netwerk
    const saved = () => caches.open(CACHE).then((c) => c.match(request.url))
    event.respondWith(
      request.url.includes('/assets/')
        ? saved().then((r) => r || fetch(request))
        : fetch(request).catch(() => saved().then((r) => r || Response.error())),
    )
  }
})
