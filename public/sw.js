// 車中泊マップ Service Worker（設計書 §11 / §14）
// アプリ本体と同一オリジンの静的ファイルと、フォント配信（Google Fonts）だけを保持する。地図タイルは保持しない。
const CACHE = 'shachuhaku-shell-v5' // §63 本体変更時は版を上げ、古い本体を破棄する
const PRECACHE = ['/', '/index.html', '/manifest.webmanifest', '/app-icon-180.png', '/app-icon-192.png', '/app-icon-512.png', '/lawson-pin.png', '/kaikatsu-pin.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(PRECACHE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  // フォント（設計書 §14）: Google Fonts の CSS とフォントファイルを保持し、オフラインでも使う
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            if (response.ok || response.type === 'opaque') {
              const copy = response.clone()
              caches.open(CACHE).then((cache) => cache.put(request, copy))
            }
            return response
          }),
      ),
    )
    return
  }

  if (url.origin !== self.location.origin) return

  // スポットデータセット（設計書 §17）は保持せず、常にネットワークから取得する
  if (url.pathname.startsWith('/data/')) return

  // ページ遷移はネットワーク優先（オンライン時は常に最新版、失敗時のみ保持分）
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put('/index.html', copy))
          return response
        })
        .catch(() => caches.match('/index.html')),
    )
    return
  }

  // 静的ファイルは保持優先（ファイル名にハッシュが含まれ、版が変わればURLが変わる）
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ??
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        }),
    ),
  )
})
