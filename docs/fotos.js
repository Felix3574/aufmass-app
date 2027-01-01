// Fotos zu Steckdosen und Schaltern. Sie sind zu groß für localStorage und liegen deshalb
// als Daten-URL in IndexedDB; im Raum steht nur die Kennung (el.foto).
'use strict';

let fotoDb;
function fotoSpeicher(art, aktion) {
  fotoDb ??= new Promise((fertig, fehler) => {
    const auf = indexedDB.open('aufmass-fotos', 1);
    auf.onupgradeneeded = () => auf.result.createObjectStore('fotos');
    auf.onsuccess = () => fertig(auf.result);
    auf.onerror = () => { fotoDb = undefined; fehler(auf.error); };
  });
  return fotoDb.then(db => new Promise((fertig, fehler) => {
    const vorgang = db.transaction('fotos', art), anfrage = aktion(vorgang.objectStore('fotos'));
    vorgang.oncomplete = () => fertig(anfrage.result);
    vorgang.onabort = () => fehler(vorgang.error);
  }));
}
const fotoLaden = id => fotoSpeicher('readonly', s => s.get(id));
const fotoAblegen = (id, bild) => fotoSpeicher('readwrite', s => s.put(bild, id));

// Kennungen aller Fotos, auf die die Projekte verweisen
const fotoIds = projekte => [...new Set(projekte.flatMap(p => [p.deckblatt?.logo, p.deckblatt?.foto, ...p.raeume.flatMap(r => (r.elemente ?? []).map(el => el.foto))]).filter(Boolean))];

// { Kennung: Bild } für alle vorhandenen Fotos
async function fotosSammeln(ids) {
  const fotos = {};
  for (const id of ids) {
    const bild = await fotoLaden(id);
    if (bild) fotos[id] = bild;
  }
  return fotos;
}

// Nur echte JPEG-Bilder annehmen (Sicherungsdatei und Drive kommen von außen)
const istFoto = bild => typeof bild === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(bild);

// Auf höchstens 1280 Bildpunkte verkleinern, damit Sicherung und Abgleich klein bleiben
async function verkleinern(datei) {
  const bild = await createImageBitmap(datei, { imageOrientation: 'from-image' });
  const f = Math.min(1, 1280 / Math.max(bild.width, bild.height));
  const leinwand = document.createElement('canvas');
  leinwand.width = Math.round(bild.width * f);
  leinwand.height = Math.round(bild.height * f);
  const stift = leinwand.getContext('2d');
  stift.fillStyle = '#fff';   // durchsichtige Logos sonst schwarz
  stift.fillRect(0, 0, leinwand.width, leinwand.height);
  stift.drawImage(bild, 0, 0, leinwand.width, leinwand.height);
  bild.close();
  return leinwand.toDataURL('image/jpeg', 0.75);
}
