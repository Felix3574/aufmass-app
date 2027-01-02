// Materialliste Farbe: Liter für Wände und Decken aus den gemessenen Flächen
'use strict';

const S_FARBE = 'aufmass-farbe';
const EIMER_HINWEIS = 'Reichweite steht auf dem Eimer. Bei rauem Putz oder Raufaser etwas Reserve einplanen.';

function farbWahl() {
  let g = {};
  try { g = JSON.parse(localStorage.getItem(S_FARBE)) ?? {}; } catch { /* Voreinstellung */ }
  return {
    anstriche: [1, 2, 3].includes(g.anstriche) ? g.anstriche : 2,
    reichweite: g.reichweite >= 1 && g.reichweite <= 20 ? g.reichweite : 7,   // m² je Liter
    decke: g.decke !== false,
  };
}
const merkeFarbe = aenderung => {
  try { localStorage.setItem(S_FARBE, JSON.stringify({ ...farbWahl(), ...aenderung })); } catch { /* gilt dann nicht */ }
};

// Kleinste ausreichende Menge aus 10-, 5- und 2,5-Liter-Eimern
function eimer(liter) {
  let n = Math.ceil(liter / 2.5 - 1e-6);   // Anzahl 2,5-Liter-Schritte
  return [[4, '10'], [2, '5'], [1, '2,5']].map(([schritte, name]) => {
    const anzahl = Math.floor(n / schritte);
    n -= anzahl * schritte;
    return anzahl ? `${anzahl} × ${name} l` : null;
  }).filter(Boolean).join(' + ') || '–';
}

// Räume ohne vollständige Maße zählen nicht mit und werden genannt
function farbBedarf(raeume, { anstriche, reichweite }) {
  const alle = raeume.map(r => ({ r, k: kennzahlen(r) }));
  const liter = flaeche => flaeche * anstriche / reichweite;
  const teil = feld => {
    const zeilen = alle.filter(x => x.k[feld] != null).map(x => ({ name: x.r.name, flaeche: x.k[feld], liter: liter(x.k[feld]) }));
    const flaeche = zeilen.reduce((s, z) => s + z.flaeche, 0);
    return { zeilen, flaeche, liter: liter(flaeche), fehlt: alle.filter(x => x.k[feld] == null).map(x => x.r.name) };
  };
  return { wand: teil('wand'), decke: teil('boden'), geschaetzt: alle.filter(x => x.k.wand != null && x.r.hSchaetz).map(x => x.r.name) };
}

const literText = l => zahl(l, 1) + ' l';
const qm = f => zahl(f, 1) + ' m²';

function farbeText(projektName, raeume) {
  const wahl = farbWahl(), { wand, decke, geschaetzt } = farbBedarf(raeume, wahl);
  const block = (titel, t) => [`${titel}: ${literText(t.liter)} für ${qm(t.flaeche)}`, ...t.zeilen.map(z => `${z.name}: ${literText(z.liter)} (${qm(z.flaeche)})`), `Einkaufen: ${eimer(t.liter)}`].join('\n');
  return [
    `Farbe ${projektName}`,
    `${wahl.anstriche} Anstrich(e), ${zahl(wahl.reichweite, 1)} m² je Liter`,
    wand.zeilen.length ? block('Wandfarbe', wand) : '',
    wahl.decke && decke.zeilen.length ? block('Deckenfarbe', decke) : '',
    wand.fehlt.length ? `Nicht mitgerechnet (Maße fehlen): ${wand.fehlt.join(', ')}` : '',
    geschaetzt.length ? `Raumhöhe nur geschätzt: ${geschaetzt.join(', ')}` : '',
  ].filter(Boolean).join('\n\n');
}

// Inhalt des Reiters „Farbe“; neu() baut ihn nach einer Änderung neu auf
function farbeSeite(raeume, neu) {
  const wahl = farbWahl(), { wand, decke, geschaetzt } = farbBedarf(raeume, wahl);
  const zeile = (text, wert, klasse = '') => h('div', { className: 'szeile ' + klasse }, h('span', { textContent: text }), h('b', { textContent: wert }));
  const auswahl = (text, werte, aktuell, feld) => h('div', { className: 'szeile' }, h('span', { textContent: text }),
    h('div', { className: 'fwahl', role: 'group', ariaLabel: text }, ...werte.map(([wert, name]) =>
      h('button', { type: 'button', textContent: name, ariaPressed: String(wert === aktuell), onclick: () => { merkeFarbe({ [feld]: wert }); neu(); } }))));
  const weite = h('input', { inputMode: 'decimal', autocomplete: 'off', value: String(wahl.reichweite).replace('.', ',') });
  weite.onchange = () => {
    const w = Number(weite.value.trim().replace(',', '.'));
    if (w >= 1 && w <= 20) merkeFarbe({ reichweite: w });
    neu();
  };
  // Eingabetaste soll rechnen, nicht den Dialog schließen
  weite.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); weite.blur(); } };
  const karte = (titel, ...kinder) => h('section', {}, h('h4', { textContent: titel }), ...kinder);
  const mitDecke = wahl.decke && decke.zeilen.length;
  return [
    karte('Einstellen',
      auswahl('Anstriche', [[1, '1'], [2, '2'], [3, '3']], wahl.anstriche, 'anstriche'),
      h('label', { className: 'szeile' }, h('span', { textContent: 'm² je Liter' }), weite),
      auswahl('Decke mitstreichen', [[true, 'Ja'], [false, 'Nein']], wahl.decke, 'decke'),
      h('p', { className: 'hinweis', textContent: EIMER_HINWEIS })),
    ...(!wand.zeilen.length && !mitDecke ? [h('p', { className: 'leer', textContent: 'Noch kein Raum ist vollständig vermessen.' })] : []),
    ...(wand.zeilen.length ? [karte('Wandfarbe', ...wand.zeilen.map(z => zeile(`${z.name} · ${qm(z.flaeche)}`, literText(z.liter))),
      zeile(`Gesamt · ${qm(wand.flaeche)}`, literText(wand.liter), 'summe'))] : []),
    ...(mitDecke ? [karte('Deckenfarbe', ...decke.zeilen.map(z => zeile(`${z.name} · ${qm(z.flaeche)}`, literText(z.liter))),
      zeile(`Gesamt · ${qm(decke.flaeche)}`, literText(decke.liter), 'summe'))] : []),
    ...(wand.zeilen.length || mitDecke ? [karte('Einkaufen',
      ...(wand.zeilen.length ? [zeile('Wandfarbe', eimer(wand.liter))] : []),
      ...(mitDecke ? [zeile('Deckenfarbe', eimer(decke.liter))] : []))] : []),
    ...(wand.fehlt.length ? [h('p', { className: 'hinweis', textContent: `Wandfarbe ohne ${wand.fehlt.join(', ')}: dort fehlen Maße oder die Raumhöhe.` })] : []),
    ...(geschaetzt.length ? [h('p', { className: 'hinweis', textContent: `Raumhöhe nur geschätzt: ${geschaetzt.join(', ')}.` })] : []),
  ];
}
