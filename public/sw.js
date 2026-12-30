// Immer zuerst das Netz, ohne Empfang die zuletzt geladene Version
const CACHE = 'aufmass';
const DATEIEN = ['./', 'app.css', 'ble.js', 'plan.js', 'app.js', 'sicherung.js', 'pdf.js', 'wand.js', 'jspdf.min.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(DATEIEN))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(antwort => {
    if (antwort.ok) { const kopie = antwort.clone(); caches.open(CACHE).then(c => c.put(e.request, kopie)); }
    return antwort;
  }).catch(() => caches.match(e.request)));
});
