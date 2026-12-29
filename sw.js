/* Service worker : l'appli s'ouvre hors ligne et se met à jour vite.
 * - le code (page, app.js, db.js, config.js) est demandé au réseau à chaque ouverture : une nouvelle version
 *   s'affiche tout de suite ; sans réseau (ou s'il traîne plus de 2,5 s), on prend la copie en cache ;
 * - le reste (bibliothèques, polices, icônes) ne change pas d'une version à l'autre : servi depuis le cache,
 *   et recopié de l'ancien cache lors d'une mise à jour au lieu d'être retéléchargé ;
 * - les échanges avec Supabase ne passent jamais par le cache. */
const VERSION = "bf-1.0.75";
const CODE = ["./", "index.html", "lock.js", "app.js", "db.js", "config.js", "manifest.webmanifest"];
const STATIC = ["vendor/supabase.js", "vendor/pdf.min.js", "vendor/pdf.worker.min.js",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
  "fonts/bricolage-grotesque-latin-500-normal.woff2", "fonts/bricolage-grotesque-latin-700-normal.woff2",
  "fonts/ibm-plex-sans-latin-400-normal.woff2", "fonts/ibm-plex-sans-latin-500-normal.woff2", "fonts/ibm-plex-sans-latin-600-normal.woff2",
  "fonts/ibm-plex-mono-latin-400-normal.woff2", "fonts/ibm-plex-mono-latin-500-normal.woff2"];
const isCode = u => { const p = u.pathname.replace(/^.*\//, ""); return p === "" || CODE.includes(p); };

self.addEventListener("install", e => { e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await c.addAll(CODE.map(u => new Request(u, { cache: "no-cache" })));
  for (const u of STATIC) {
    const old = await caches.match(u, { ignoreSearch: true });
    if (old) await c.put(u, old); else await c.add(new Request(u, { cache: "reload" }));
  }
  await self.skipWaiting();
})()); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const key = e.request.mode === "navigate" ? "index.html" : e.request;
  if (e.request.mode === "navigate" || isCode(u)) {
    // code : réseau d'abord (revalidé, pas de copie périmée du navigateur), cache si hors ligne ou trop lent
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      const net = fetch(e.request.mode === "navigate" ? new Request("index.html", { cache: "no-cache" }) : new Request(e.request, { cache: "no-cache" }))
        .then(r => { if (r.ok && r.type === "basic") c.put(key, r.clone()); return r; }).catch(() => null);
      const late = new Promise(res => setTimeout(() => res(null), 2500));
      const r = await Promise.race([net, late]);
      if (r) return r;
      const hit = await c.match(key, { ignoreSearch: true });
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response("Hors ligne", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    })());
    return;
  }
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(key, { ignoreSearch: true });
    if (hit) return hit;
    const r = await fetch(e.request).catch(() => null);
    if (r && r.ok && r.type === "basic") c.put(key, r.clone());
    return r || new Response("Hors ligne", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }));
});
// l'appli demande la version du service worker : inutile de recharger si elle tourne déjà avec celle-ci
self.addEventListener("message", e => { if (e.data === "version" && e.source) e.source.postMessage({ swVersion: VERSION }); });
