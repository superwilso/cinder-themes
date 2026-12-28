// Offline use. build.py fills in NAME (a hash of the whole site) and PRECACHE.
// Pages, styles and scripts: the network first, the cache when there is none, so a new build shows
// on the next load. Pictures and fonts: the cache first, then the network, kept once seen.
// A failed install leaves the old version running; old caches go only once the new one is in.
const NAME = "__NAME__";
const PRECACHE = __PRECACHE__;
const here = (p) => new URL(p, self.registration.scope).href;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(NAME).then((c) => c.addAll(PRECACHE.map((p) => new Request(here(p), { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== NAME).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const still = /\.(png|webp|jpg|woff2)$/.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(NAME);
    const have = () => c.match(r, { ignoreSearch: true });
    if (still) {
      const hit = await have();
      if (hit) return hit;
    }
    try {
      const res = await fetch(still ? r : new Request(r.url, { cache: "no-cache" })); // pages: ask the server, not the browser's cache
      // A browser refuses a redirected answer for a page: send it to the real address (share -> share/).
      if (res.redirected && r.mode === "navigate") return Response.redirect(res.url);
      if (res.ok) c.put(u.origin + u.pathname, res.clone()).catch(() => {});
      else if (!still) return (await have()) || res;
      return res;
    } catch (err) {
      return (await have()) || (r.mode === "navigate" && (await c.match(here("404.html")))) || Response.error();
    }
  })());
});
