/* Abdulltune service worker: makes the app installable and lets the app shell open without internet.
   Songs saved offline live in IndexedDB (handled by index.html), not here.
   When you change index.html or other files, raise the number in CACHE so users get the new version. */
const CACHE = "abdulltune-v5";
const SHELL = [
  "./",
  "index.html",
  "favicon/site.webmanifest",
  "favicon/icon-192.png",
  "favicon/icon-512.png",
  "favicon/icon-maskable-512.png",
  "favicon/apple-touch-icon.png",
  "favicon/favicon.svg",
  "favicon/favicon.ico"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // one missing file must not stop the install, so files are added one by one
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("range")) return;     // audio streaming uses Range requests: leave it alone
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                   // Audius / Apple music and pictures: never cached here
  if (/\.(apk|aab)$/i.test(url.pathname) || url.pathname.indexOf("/.well-known/") === 0) return;   // app download + Android link file: straight from the network

  // opening the app: try the network first (always the newest page), fall back to the saved copy when offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const isPage = res.ok && /text\/html/i.test(res.headers.get("content-type") || "") && /(\/|index\.html)$/.test(url.pathname);
          if (isPage) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("index.html", copy)); }
          return res;
        })
        .catch(() => caches.match("index.html").then((r) => r || caches.match("./")))
    );
    return;
  }

  // own files (icons, artist pictures): show the saved copy fast, refresh it in the background
  event.respondWith(
    caches.match(req).then((cached) => {
      const fresh = fetch(req).then((res) => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => cached || Response.error());
      if (cached) event.waitUntil(fresh.catch(() => {}));   // let the background refresh finish
      return cached || fresh;
    })
  );
});