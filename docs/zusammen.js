// Zwei Stände eines Projekts zusammenführen, verglichen mit dem gemeinsamen Stand davor (alt)
'use strict';

class Konflikt extends Error {}   // dieselbe Stelle wurde auf beiden Seiten verschieden geändert

// Vergleich ohne Rücksicht auf die Reihenfolge der Schlüssel
const fest = v => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x) ?? '';
const gleich = (a, b) => fest(a) === fest(b);

// Ein einzelner Wert: die geänderte Seite gilt
function wert(h, d, alt) {
  if (gleich(h, d) || gleich(d, alt)) return h;
  if (gleich(h, alt)) return d;
  throw new Konflikt();
}

// Felder eines Objekts einzeln; „zusammen“ sind Felder, die nur gemeinsam Sinn ergeben
function objekt(h, d, alt = {}, regeln = {}, zusammen = []) {
  const ergebnis = {};
  const setze = (k, v) => { if (v !== undefined) ergebnis[k] = v; };
  const nur = o => Object.fromEntries(zusammen.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
  if (zusammen.length) Object.assign(ergebnis, wert(nur(h), nur(d), nur(alt)));
  for (const k of new Set([...Object.keys(d), ...Object.keys(h)])) {
    if (!zusammen.includes(k)) setze(k, (regeln[k] ?? wert)(h[k], d[k], alt[k]));
  }
  return ergebnis;
}

// Werte je Wand (Maße, Wandnotizen): jede Stelle für sich
const jeStelle = (h = [], d = [], alt = []) =>
  Array.from({ length: Math.max(h.length, d.length) }, (_, i) => wert(h[i], d[i], alt[i]) ?? null);

// Wie ähnlich sind sich zwei Einträge? 0 = sicher verschiedene
function aehnlich(a, b, art) {
  if (a.typ !== b.typ) return 0;
  const schluessel = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  const anteil = schluessel.filter(k => gleich(a[k], b[k])).length / schluessel.length;
  if (art === 'raum') return gleich(a.name, b.name) || gleich(a.punkte, b.punkte) ? anteil + (gleich(a.name, b.name) ? 1 : 0) : 0;
  return anteil >= 0.4 ? anteil : 0;
}

// Einträge haben keine Kennung: jedem alten den gleichen oder ähnlichsten neuen zuordnen
function zuordnen(alt, neu, art) {
  const paare = alt.flatMap((a, i) => neu.map((n, j) => ({ i, j, punkte: gleich(a, n) ? 10 : aehnlich(a, n, art) })))
    .filter(p => p.punkte > 0)
    .sort((a, b) => b.punkte - a.punkte || Math.abs(a.i - a.j) - Math.abs(b.i - b.j));
  const zu = new Map(), vergeben = new Set();
  for (const { i, j } of paare) if (!zu.has(i) && !vergeben.has(j)) { zu.set(i, neu[j]); vergeben.add(j); }
  return { zu, vergeben };
}

function liste(h = [], d = [], alt = [], art, fuehre) {
  if (gleich(h, d) || gleich(d, alt)) return h;
  if (gleich(h, alt)) return d;
  const H = zuordnen(alt, h, art), D = zuordnen(alt, d, art);
  const ergebnis = new Map();   // Eintrag aus Drive (oder vom Gerät) → Ergebnis
  alt.forEach((a, i) => {
    const x = H.zu.get(i), y = D.zu.get(i);
    if (x && y) ergebnis.set(y, fuehre(x, y, a));
    else if (y && !gleich(y, a)) ergebnis.set(y, y);   // gelöscht gegen geändert: behalten
    else if (x && !gleich(x, a)) ergebnis.set(x, x);
  });
  const neuDort = d.filter((_, j) => !D.vergeben.has(j));
  const neuHier = h.filter((x, j) => !H.vergeben.has(j) && !neuDort.some(y => gleich(x, y)));
  return [...d.filter((y, j) => !D.vergeben.has(j) || ergebnis.has(y)).map(y => ergebnis.get(y) ?? y),
    ...[...ergebnis].filter(([k]) => !d.includes(k)).map(([, v]) => v), ...neuHier];
}

function raumZusammen(h, d, alt) {
  // Wurde der Umriss verändert, können sich die Wände verschoben haben: dann darf die andere Seite nichts an Wänden geändert haben
  const anWaenden = r => ['punkte', 'masse', 'oeffnungen', 'elemente', 'wandnotizen', 'marken', 'decke'].some(k => !gleich(r[k] ?? [], alt[k] ?? []));
  if (!gleich(h.punkte, d.punkte) && ((!gleich(h.punkte, alt.punkte) && anWaenden(d)) || (!gleich(d.punkte, alt.punkte) && anWaenden(h)))) throw new Konflikt();
  return objekt(h, d, alt, {
    masse: jeStelle,
    wandnotizen: jeStelle,
    oeffnungen: (a, b, c) => liste(a, b, c, 'oeffnung', (x, y, z) => objekt(x, y, z, { gemessen: objekt }, ['a', 'von'])),
    elemente: (a, b, c) => liste(a, b, c, 'bauteil', (x, y, z) => objekt(x, y, z, {}, ['wand', 'von', 'x', 'y', 'gemessen'])),
    decke: (a, b, c) => liste(a, b, c, 'decke', (x, y, z) => objekt(x, y, z)),
    marken: (a, b, c) => liste(a, b, c, 'marke', (x, y, z) => objekt(x, y, z, {}, ['x', 'y'])),
  });
}

// Gibt das zusammengeführte Projekt zurück, oder null, wenn das nicht eindeutig geht
function projektZusammen(h, d, alt) {
  try {
    return objekt(h, d, alt, {
      raeume: (a, b, c) => liste(a, b, c, 'raum', raumZusammen),
      deckblatt: (a, b, c) => a && b ? objekt(a, b, c) : wert(a, b, c),
    });
  } catch (e) {
    if (e instanceof Konflikt) return null;
    throw e;
  }
}

if (typeof module !== 'undefined') module.exports = { projektZusammen, fest };
