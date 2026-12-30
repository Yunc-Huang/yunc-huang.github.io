// Minimal zero-cache Service Worker for installable standalone display only.
// Intentionally does NOT intercept fetch or cache responses, avoiding stale content.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
