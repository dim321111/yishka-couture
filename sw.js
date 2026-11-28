const CACHE = "yishka-couture-v18";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./firebase-config.js",
  "./firebase-sync.js",
  "./manifest.webmanifest",
  "./yishka-couture-logo.png"
];

self.addEventListener("install", event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", event=>{
  event.waitUntil(
    caches.keys().then(keys=>
      Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", event=>{
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  const estFirebaseCdn = url.origin === "https://www.gstatic.com";
  if (url.origin !== self.location.origin && !estFirebaseCdn) return;
  if (estFirebaseCdn) {
    event.respondWith(fetch(event.request));
    return;
  }

  const chemin = url.pathname.endsWith("/") ? "/index.html" : url.pathname;
  const fichierPrincipal = [
    "/index.html",
    "/app.js",
    "/style.css",
    "/firebase-sync.js"
  ].includes(chemin);

  if (event.request.mode === "navigate" || fichierPrincipal) {
    event.respondWith(
      fetch(event.request).then(response=>{
        if (response.ok) {
          const copy=response.clone();
          const cleCache = event.request.mode==="navigate" ? "./index.html" : event.request;
          caches.open(CACHE).then(cache=>cache.put(cleCache,copy));
        }
        return response;
      }).catch(()=>{
        if (event.request.mode==="navigate") return caches.match("./index.html");
        return caches.match(event.request);
      })
    );
    return;
  }

  event.respondWith(caches.match(event.request).then(cached=>{
    return cached || fetch(event.request);
  }));
});
