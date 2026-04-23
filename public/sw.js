// Pulse — minimal service worker per installabilità PWA.
// Volutamente NON cachiamo asset per evitare problemi nella preview Lovable.
self.addEventListener('install', (event) => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', () => {
  // pass-through
});
