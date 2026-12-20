// Urgências Agora (web): keeps the page's own files, so it opens without internet.
// The data never comes from here: the page asks the SNS and the relays itself, and keeps its own copy.
"use strict";
const CACHE = "ua-1.0.10-7db29f666d";
const FILES = ["./", "index.html", "web.css", "web.js", "manifest.webmanifest", "icon-192.png", "icon-512.png",
    "src/style.css", "src/app.js", "src/icon-128.png", "lib/data.js", "lib/tems.js", "lib/escalas.js", "data/snapshot.json"];

self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
    e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("ua-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// the page's files: the network first (always the latest version), the saved copy without internet
self.addEventListener("fetch", (e) => {
    const url = new URL(e.request.url);
    if (e.request.method !== "GET" || url.origin !== location.origin) return;
    e.respondWith(fetch(e.request).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
});
