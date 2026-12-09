// Shell cache only; live data always comes from the network.
const C = "bb-studio-v6";
const SHELL = ["/studio/", "/studio/studio.css", "/studio/studio.js", "/studio/manifest.webmanifest"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || !u.pathname.startsWith("/studio/")) return;
  e.respondWith(
    fetch(e.request, { cache: "no-store" })
      .then((r) => {
        if (r.ok) {
          const cp = r.clone();
          caches.open(C).then((c) => c.put(e.request, cp));
        }
        return r;
      })
      .catch(() => caches.match(e.request))
  );
});
