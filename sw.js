importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey:"AIzaSyA5DH7iwUrnFCObrRbeIm0udPEFEvxYdYk",
  authDomain:"yishka-couture.firebaseapp.com",
  projectId:"yishka-couture",
  storageBucket:"yishka-couture.firebasestorage.app",
  messagingSenderId:"226148314625",
  appId:"1:226148314625:web:5b3e01ff084485d7fc9a00"
});

const messaging=firebase.messaging();
messaging.onBackgroundMessage(payload=>{
  const titre=payload.notification?.title||payload.data?.title||"Yishka Couture";
  const corps=payload.notification?.body||payload.data?.body||"Nouvelle notification";
  self.registration.showNotification(titre,{
    body:corps,
    icon:"./yishka-couture-logo.png",
    badge:"./yishka-couture-logo.png",
    tag:payload.data?.tag||"yishka-fcm"
  });
});

const CACHE = "yishka-couture-v26";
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

self.addEventListener("push", event=>{
  let data={title:"Yishka Couture",body:"Nouvelle notification"};
  try {
    if (event.data) data={...data,...event.data.json()};
  } catch (_) {}
  event.waitUntil(
    self.registration.showNotification(data.title,{
      body:data.body,
      icon:"./yishka-couture-logo.png",
      badge:"./yishka-couture-logo.png",
      tag:data.tag||"yishka-push"
    })
  );
});

self.addEventListener("notificationclick", event=>{
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({type:"window",includeUncontrolled:true}).then(clients=>{
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("./");
    })
  );
});
