const CACHE = "coresix-9a324e47a4";
const PICS = "coresix-pictures";
const CORE = ["./", "index.html", "pictures.html", "pics.js", "manifest.webmanifest?v=f9501e6c", "icons/icon-192.png?v=f9501e6c", "icons/icon-512.png?v=f9501e6c", "icons/apple-touch-icon.png?v=f9501e6c", "icons/icon-maskable-512.png?v=f9501e6c"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== PICS).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || /(^|\.)(github|githubusercontent)\.com$/.test(new URL(req.url).hostname)) return;   // pictures on GitHub must always be fresh
  const path = new URL(req.url).pathname;
  if (/\/(img|poses)\//.test(path)) {
    // pictures live in their own cache, so an app update doesn't download them again; an older version of the same picture is dropped
    e.respondWith(caches.open(PICS).then(async c => { const hit = await c.match(req); if (hit) return hit; const r = await fetch(req); if (r.ok) { await c.delete(req, { ignoreSearch: true }); await c.put(req, r.clone()); } return r; }));
    return;
  }
  if (req.mode === "navigate") {
    // network first so updates arrive, cached copy when offline
    const page = path.endsWith("/pictures.html") ? "pictures.html" : "index.html";
    e.respondWith(fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(page, c)); } return r; }).catch(() => caches.match(page)));
    return;
  }
  // everything else (incl. Google Fonts): cache first, fill on miss
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { if (r && (r.ok || r.type === "opaque")) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return r; })));
});
