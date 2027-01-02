// Immer zuerst das Netz, ohne Empfang die zuletzt geladene Version
const CACHE = 'aufmass';
const DATEIEN = ['./', 'app.css', 'einstellungen.js', 'ble.js', 'plan.js', 'app.js', 'sicherung.js', 'zusammen.js', 'sync.js', 'pdf.js', 'wand.js', 'fotos.js', 'deckblatt.js', 'vorgaben.js', 'stueckliste.js', 'farbe.js', 'ton.js', 'decke.js', 'jspdf.min.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(DATEIEN))));
self.addEventListener('fetch', e => {
  // Nur die eigenen App-Dateien zwischenspeichern, nie Anfragen an Google
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // no-cache: beim Server nachfragen, damit nach einer Änderung nicht alte und neue Dateien gemischt werden
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(antwort => {
    if (antwort.ok) { const kopie = antwort.clone(); caches.open(CACHE).then(c => c.put(e.request, kopie)); }
    return antwort;
  }).catch(() => caches.match(e.request)));
});
