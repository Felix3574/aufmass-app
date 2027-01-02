// Oberfläche: Projekte → Räume → Raum
'use strict';

// ---- Daten ----
const SPEICHER = 'aufmass-projekte';
const VORLAGEN = [
  ['Rechteck', [[0,0],[4,0],[4,3],[0,3]]],
  ['L-Form', [[0,0],[5,0],[5,2],[3,2],[3,4],[0,4]]],
  ['Mit Schräge', [[0,0],[3,0],[4,1],[4,3],[0,3]]],
  ['U-Form', [[0,0],[1.5,0],[1.5,1.5],[3.5,1.5],[3.5,0],[5,0],[5,3.5],[0,3.5]]],
];
const NAMEN = { tuer: 'Tür', fenster: 'Fenster', b: 'Breite', h: 'Höhe', a: 'Abstand links', ar: 'Abstand rechts', br: 'Brüstung' };

// Ältere Räume ergänzen und auf gleichen Umlaufsinn bringen ("links" = von innen gesehen)
function anpassen(raum) {
  raum.h ??= null;
  raum.oeffnungen ??= [];
  raum.notiz ??= '';
  raum.wandnotizen ??= [];
  raum.marken ??= [];
  raum.elemente ??= [];
  raum.decke ??= [];
  if (umlauf(raum.punkte) < 0 && !raum.oeffnungen.length && !raum.wandnotizen.length && !raum.elemente.length && !raum.decke.length) {
    raum.punkte = [raum.punkte[0], ...raum.punkte.slice(1).reverse()];
    raum.masse = [...raum.masse].reverse();
  }
  return raum;
}

// Kennung, damit beim Einlesen einer Sicherung nichts doppelt entsteht
function neueId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

let daten;
try { daten = JSON.parse(localStorage.getItem(SPEICHER)); } catch { /* neu anfangen */ }
daten ||= { projekte: [] };
// Das leere Startprojekt der früheren Version nicht anzeigen
daten.projekte = daten.projekte.filter(p => p.raeume.length || p.name !== 'Projekt 1');
daten.projekte.forEach(p => { p.id ??= neueId(); p.raeume.forEach(anpassen); });

let ansicht = { seite: 'projekte', p: 0, r: 0 };   // projekte | raeume | neu | zeichnen | raum
let ziel = null;    // wohin der nächste Messwert geht
let ecken = [];
// Beim Neuzeichnen einer Wand: welche Ecken stammen noch vom alten Raum, und wie groß ist das Blatt
let umbau = null;
let mitWinkeln = localStorage.getItem('aufmass-winkel') === '1';
const blattMass = () => umbau ? umbau.mass : 1;   // 1 = das normale Blatt mit 10 Einheiten Breite
let verlauf = [];
let letzterWert = null;

const $ = id => document.getElementById(id);
const projekt = () => daten.projekte[ansicht.p];
const raum = () => projekt()?.raeume[ansicht.r];
const merken = () => { verlauf.push(JSON.stringify(daten)); if (verlauf.length > 50) verlauf.shift(); };
const speichern = () => {
  localStorage.setItem(SPEICHER, JSON.stringify(daten));
  if (typeof geaendert === 'function') geaendert();
};

function h(tag, attribute = {}, ...kinder) {
  const e = document.createElement(tag);
  Object.assign(e, attribute);
  e.append(...kinder.filter(k => k != null));
  return e;
}

// ---- Dialoge und Meldungen ----
function frage(titel, { wert = null, text = '', ja = 'Speichern', zahlen = false, lang = false } = {}) {
  const d = $('dialog'), eingabe = d.querySelector('input'), flaeche = d.querySelector('textarea');
  const feld = lang ? flaeche : eingabe;
  d.querySelector('h2').textContent = titel;
  d.querySelector('p').textContent = text;
  d.querySelector('[value=ja]').textContent = ja;
  eingabe.hidden = lang || wert === null;
  flaeche.hidden = !lang;
  feld.value = wert ?? '';
  feld.inputMode = zahlen ? 'decimal' : 'text';
  d.returnValue = '';
  d.showModal();
  if (lang) feld.focus();
  else if (wert !== null) feld.select();
  return new Promise(fertig => d.addEventListener('close', () => {
    fertig(d.returnValue === 'ja' ? (wert === null ? true : feld.value.trim()) : null);
  }, { once: true }));
}
// Enter im Eingabefeld bestätigt, statt abzubrechen
$('dialog').querySelector('input').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); $('dialog').close('ja'); }
});

let toastUhr;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastUhr);
  toastUhr = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

// Verbindungsfenster mit Gerät und Handy
let zuUhr;
function meldeStatus(zustand, text) {
  const d = $('verbindung'), vorher = d.dataset.zustand;
  $('verbinden').className = zustand;
  $('verbinden').lastElementChild.textContent = { an: 'Verbunden', sucht: 'Verbinde …', aus: 'Verbinden' }[zustand];
  d.dataset.zustand = zustand;
  $('vtitel').textContent = { aus: 'Messgerät verbinden', sucht: 'Verbindung wird aufgebaut …', an: 'Verbunden' }[zustand];
  $('vtext').textContent = text ?? {
    aus: 'Bluetooth am Messgerät einschalten, dann auf „Messgerät suchen“ tippen.',
    sucht: 'Einen Moment, Handy und Messgerät finden sich.',
    an: 'Jetzt am Gerät messen.',
  }[zustand];
  $('suchen').hidden = zustand !== 'aus';
  $('trennen').hidden = zustand !== 'an';
  if (!d.open) { if (text) toast(text); return; }
  // Nach dem Verbinden kurz den Haken zeigen, dann von selbst schließen
  clearTimeout(zuUhr);
  if (zustand === 'an' && vorher !== 'an') zuUhr = setTimeout(() => d.close(), 1800);
}

function zeigeVerbindung() {
  clearTimeout(zuUhr);
  meldeStatus($('verbindung').dataset.zustand);
  $('verbindung').showModal();
}

// ---- Navigation (auch mit der Zurück-Taste von Android) ----
function gehe(seite, werte = {}, ersetzen = false) {
  ansicht = { ...ansicht, ...werte, seite };
  history[ersetzen ? 'replaceState' : 'pushState'](ansicht, '');
  if (seite === 'raum') { ziel = null; waehleOffene(0); }
  if (seite === 'wand') ziel = null;
  if (seite === 'zeichnen') { ecken = []; umbau = null; }
  zeigen();
}
addEventListener('popstate', e => {
  ansicht = e.state ?? { seite: 'projekte', p: 0, r: 0 };
  ziel = null;
  umbau = null;
  ecken = [];
  if (ansicht.seite === 'zeichnen' && raum() && ansicht.umbau) ansicht.seite = 'raum';
  if (ansicht.seite === 'raum' && raum()) waehleOffene(0);
  zeigen();
});

// ---- Listen ----
function miniatur(punkte, raumdaten) {
  const svg = element('svg', {});
  grundriss(svg, raumdaten ?? { punkte, masse: punkte.map(() => null), oeffnungen: [] }, { breite: 56, hoehe: 56, klein: true });
  return svg;
}

function eintrag(bild, name, details, aktion) {
  return h('button', { className: 'eintrag', onclick: aktion }, bild, h('div', {}, h('b', { textContent: name }), h('small', { textContent: details })));
}

const anzahlRaeume = n => n === 1 ? '1 Raum' : `${n} Räume`;
const summe = (raeume, feld) => raeume.reduce((s, r) => s + (kennzahlen(r)[feld] ?? 0), 0);

function zeigeProjekte() {
  const liste = daten.projekte.map((p, i) => {
    const bild = p.raeume[0] ? miniatur(null, p.raeume[0]) : miniatur(VORLAGEN[0][1]);
    const boden = summe(p.raeume, 'boden');
    return eintrag(bild, p.name, anzahlRaeume(p.raeume.length) + (boden ? `, ${zahl(boden)} m²` : ''), () => gehe('raeume', { p: i }));
  });
  if (!liste.length) liste.push(h('p', { className: 'leer', textContent: 'Noch kein Projekt. Lege eins an, zum Beispiel für eine Wohnung oder Baustelle.' }));
  $('liste').replaceChildren(h('h1', { textContent: 'Projekte' }), h('button', { id: 'sync', onclick: () => jetztAbgleichen() }), h('div', {}, ...liste), h('button', { className: 'link', textContent: 'Sicherung speichern oder einlesen', onclick: () => zeigeSicherung() }), h('button', { className: 'link', textContent: 'Einstellungen', onclick: () => zeigeEinstellungen() }));
  $('aktion').replaceChildren(
    h('button', { textContent: 'Als PDF speichern', onclick: () => pdfAuswahl(daten.projekte), disabled: !daten.projekte.some(p => p.raeume.length) }),
    h('button', { className: 'haupt', textContent: 'Neues Projekt', onclick: neuesProjekt }));
  if (typeof zeigeSync === 'function') zeigeSync();
}

function zeigeRaeume() {
  const liste = projekt().raeume.map((r, i) => {
    const k = kennzahlen(r);
    const details = [k.boden != null ? `Boden ${zahl(k.boden)} m²` : 'Noch nicht vermessen', k.wand != null ? `Wände ${zahl(k.wand)} m²` : null].filter(Boolean).join(', ');
    return eintrag(miniatur(null, r), r.name, details, () => gehe('raum', { r: i }));
  });
  if (!liste.length) liste.push(h('p', { className: 'leer', textContent: 'Noch kein Raum in diesem Projekt.' }));
  $('liste').replaceChildren(h('button', { id: 'deckblattknopf', textContent: projekt().deckblatt ? 'Deckblatt bearbeiten' : 'Deckblatt gestalten', onclick: () => zeigeDeckblatt() }), h('div', {}, ...liste), h('button', { className: 'link', textContent: 'Projekt löschen', onclick: projektLoeschen }));
  $('aktion').replaceChildren(
    h('button', { className: 'breit', textContent: '☰ Material', onclick: () => zeigeStueckliste(), disabled: !projekt().raeume.length }),
    h('button', { textContent: 'Als PDF speichern', onclick: () => pdfAuswahl([projekt()]), disabled: !projekt().raeume.length }),
    h('button', { className: 'haupt', textContent: 'Raum hinzufügen', onclick: () => gehe('neu') }));
}

function zeigeVorlagen() {
  const karten = VORLAGEN.map(([name, punkte]) => {
    const bild = miniatur(punkte);
    return h('button', { onclick: () => raumAnlegen(punkte.map(p => [...p])) }, bild, name);
  });
  karten.push(h('button', { className: 'haupt', textContent: 'Selbst zeichnen', onclick: () => gehe('zeichnen', { umbau: false }, true) }));
  $('liste').replaceChildren(h('div', { className: 'vorlagen' }, ...karten));
  $('aktion').replaceChildren();
}

// ---- Raum-Editor ----
const groesse = () => ({ breite: $('blatt').clientWidth, hoehe: $('blatt').clientHeight });

// Nächste Wand ohne Maß; sind alle gemessen, die Raumhöhe
function waehleOffene(von) {
  const masse = raum().masse;
  for (let k = 0; k < masse.length; k++) {
    const i = (von + k) % masse.length;
    if (masse[i] == null) { ziel = { art: 'wand', i }; return; }
  }
  ziel = raum().h == null ? { art: 'hoehe' } : null;
}

function zielWert() {
  const r = raum();
  if (ziel.art === 'elem') {
    const el = r.elemente[ziel.k], L = loese(r).laengen[el.wand];
    return ziel.feld === 'y' ? el.y : ziel.feld === 'l' ? mitteX(el, L) : L - mitteX(el, L);
  }
  if (ziel.art === 'wand') return r.masse[ziel.i];
  if (ziel.art === 'decke') return r.decke[ziel.k].ref[ziel.feld].d;
  if (ziel.art === 'hoehe') return r.h;
  const o = r.oeffnungen[ziel.j];
  return ziel.feld === 'a' || ziel.feld === 'ar' ? abstand(r, o, ziel.feld) : o[ziel.feld];
}

// Abstand einer Öffnung zur linken ('a') oder rechten ('ar') Ecke, von innen gesehen
function abstand(r, o, feld) {
  const g = loese(r), { ab, breite } = lage(r, g, o);
  return feld === 'a' ? ab : g.laengen[o.wand] - ab - breite;
}

const nimmtMass = () => ['raum', 'wand'].includes(ansicht.seite) && ['wand', 'hoehe', 'oeff', 'elem', 'decke'].includes(ziel?.art);

async function wandNotiz(i) {
  const r = raum();
  const text = await frage('Notiz zu Wand ' + buchstabe(i), { wert: r.wandnotizen[i] ?? '', lang: true });
  if (text !== null) { merken(); r.wandnotizen[i] = text; speichern(); }
  ziel = { art: 'wand', i };
  zeigen();
}

async function raumNotiz() {
  const r = raum();
  const text = await frage('Notiz zum Raum', { wert: r.notiz, lang: true });
  if (text !== null) { merken(); r.notiz = text; speichern(); }
  waehleOffene(0);
  zeigen();
}

async function markenText(k) {
  const r = raum();
  const text = await frage('Markierung ' + (k + 1), { wert: r.marken[k].text, lang: true });
  if (text !== null) { merken(); r.marken[k].text = text; speichern(); }
  zeigen();
}

function markeSetzen(q) {
  const r = raum(), box = rahmen(loese(r));
  merken();
  r.marken.push({ x: (q[0] - box.x) / box.b, y: (q[1] - box.y) / box.h, text: '' });
  ziel = { art: 'marke', k: r.marken.length - 1 };
  speichern();
  zeigen();
  markenText(ziel.k);
}

function setzeWert(wert) {
  if (!nimmtMass() || (ziel.art === 'decke' && wert == null)) return;
  merken();
  const r = raum();
  if (ziel.art === 'elem') {
    const el = r.elemente[ziel.k];
    if (ziel.feld === 'y') { el.y = wert; el.gemessen.y = true; }
    else {
      el.x = wert; el.von = ziel.feld; el.gemessen.x = true;
      // Nach dem seitlichen Abstand gleich die Höhe
      if (!el.gemessen.y) ziel = { ...ziel, feld: 'y' };
    }
  } else if (ziel.art === 'decke') {
    const ref = r.decke[ziel.k].ref;
    Object.assign(ref[ziel.feld], { d: wert, gemessen: true });
    // Nach dem ersten Abstand gleich der zweite
    if (!ref[1 - ziel.feld].gemessen) ziel = { ...ziel, feld: 1 - ziel.feld };
  } else if (ziel.art === 'wand') {
    r.masse[ziel.i] = wert;
    if (wert != null) waehleOffene(ziel.i + 1);
  } else if (ziel.art === 'hoehe') {
    r.h = wert;
    delete r.hSchaetz;
    if (wert != null) { if (ansicht.seite === 'raum') waehleOffene(0); else ziel = null; }
  } else {
    const o = r.oeffnungen[ziel.j];
    // 'a' zählt von der Ecke, von der zuletzt gemessen wurde
    const feld = ziel.feld === 'ar' ? 'a' : ziel.feld;
    if (feld === 'a') o.von = ziel.feld === 'ar' ? 'r' : 'l';
    o[feld] = wert;
    o.gemessen[feld] = wert != null;
    // Nach der Breite gleich die Höhe
    if (ziel.feld === 'b' && !o.gemessen.h) ziel = { ...ziel, feld: 'h' };
  }
  speichern();
  zeigen();
}

function neuerMesswert(meter) {
  letzterWert = meter;
  if (nimmtMass() && !$('dialog').open) { setzeWert(meter); spieleTon(); }
  else toast(`Gemessen: ${zahl(meter, 3)} m. Zum Eintragen einen Raum öffnen und ein Feld antippen.`);
}

async function tippeWert() {
  const alt = zielWert();
  const text = await frage('Maß in Metern', { wert: alt == null ? '' : String(+alt.toFixed(3)).replace('.', ','), zahlen: true, text: ['oeff', 'elem', 'decke'].includes(ziel.art) ? '' : 'Leer lassen, um das Maß zu entfernen.' });
  if (text === null) return;
  if (text === '') { if (!['oeff', 'elem'].includes(ziel.art)) setzeWert(null); return; }
  const meter = Number(text.replace(',', '.'));
  if (meter > 0 || (meter === 0 && ['a', 'ar', 'br'].includes(ziel.feld))) setzeWert(meter);
  else toast('Bitte eine Zahl eingeben, zum Beispiel 3,45.');
}

function neueOeffnung(typ) {
  const r = raum(), g = loese(r);
  // Gewählte Wand, sonst die Wand der gewählten Öffnung, sonst die längste
  const wand = ziel?.art === 'wand' ? ziel.i : ziel?.art === 'oeff' ? r.oeffnungen[ziel.j].wand
    : g.laengen.indexOf(Math.max(...g.laengen));
  merken();
  r.oeffnungen.push({ typ, wand, a: null, ...vorgaben()[typ], gemessen: {} });
  ziel = { art: 'oeff', j: r.oeffnungen.length - 1, feld: 'b' };
  speichern();
  zeigen();
}

function zeigePanel() {
  const r = raum(), panel = $('panel');
  const taste = (text, aktion, attribute = {}) => h('button', { textContent: text, onclick: aktion, ...attribute });
  const wertTaste = () => {
    const w = zielWert();
    return h('button', { className: 'wert', onclick: tippeWert, title: 'Maß eintippen', textContent: w == null ? '– m' : zahl(w) + ' m' });
  };
  const kopf = (name, hinweis, rechts) => h('div', { className: 'anzeige' }, h('span', { textContent: name }, h('small', { textContent: hinweis })), rechts);
  const inhalt = [];

  const notizZeile = text => text ? h('p', { className: 'notiz', textContent: text }) : null;

  if (ziel?.art === 'notizwahl') {
    const wand = ziel.wand;
    inhalt.push(kopf('Notiz', 'Wozu gehört sie?'));
    inhalt.push(h('div', { className: 'reihe' },
      wand != null ? taste('Wand ' + buchstabe(wand), () => wandNotiz(wand)) : null,
      taste('Ganzer Raum', raumNotiz),
      taste('Stelle markieren', () => { ziel = { art: 'setzen' }; zeigen(); })));
    inhalt.push(h('div', { className: 'reihe' }, taste('Abbrechen', () => { waehleOffene(0); zeigen(); })));
  } else if (ziel?.art === 'wandwahl') {
    inhalt.push(kopf('Welche Wand?', 'Tippe in der Zeichnung auf eine Wand'));
    inhalt.push(h('div', { className: 'reihe' }, taste('Abbrechen', () => { waehleOffene(0); zeigen(); })));
  } else if (ziel?.art === 'setzen') {
    inhalt.push(kopf('Stelle markieren', 'Tippe in die Zeichnung, zum Beispiel wo ein Kabel verläuft'));
    inhalt.push(h('div', { className: 'reihe' }, taste('Abbrechen', () => { waehleOffene(0); zeigen(); })));
  } else if (ziel?.art === 'marke') {
    const k = ziel.k;
    inhalt.push(kopf('Markierung ' + (k + 1), 'Mit Stift oder Finger verschiebbar'), notizZeile(r.marken[k].text));
    inhalt.push(h('div', { className: 'reihe' },
      taste('Entfernen', () => { merken(); r.marken.splice(k, 1); ziel = null; speichern(); zeigen(); }, { className: 'gefahr' }),
      taste('Text ändern', () => markenText(k)),
      taste('Fertig', () => { waehleOffene(0); zeigen(); }, { className: 'haupt' })));
  } else if (ziel?.art === 'decke') {
    inhalt.push(...deckenPanel(kopf, wertTaste, taste));
  } else if (ziel?.art === 'oeff') {
    const o = r.oeffnungen[ziel.j];
    inhalt.push(kopf(`${NAMEN[o.typ]} in Wand ${buchstabe(o.wand)}`, 'Feld antippen, dann messen', wertTaste()));
    const felder = (o.typ === 'fenster' ? ['b', 'h', 'a', 'ar', 'br'] : ['b', 'h', 'a', 'ar']).map(feld => {
      const seite = feld === 'a' || feld === 'ar';
      const wert = seite ? abstand(r, o, feld) : o[feld];
      const gemessen = seite ? o.gemessen.a && (o.von === 'r') === (feld === 'ar') : o.gemessen[feld];
      return h('button', {
        className: [ziel.feld === feld ? 'aktiv' : '', gemessen ? '' : 'schaetz'].join(' '),
        onclick: () => { ziel = { ...ziel, feld }; zeigen(); },
      }, h('small', { textContent: NAMEN[feld] }), h('b', { textContent: zahl(wert) }));
    });
    inhalt.push(h('div', { className: 'reihe felder' }, ...felder));
    if (o.typ === 'tuer') {
      const wechsle = (feld, a, b) => () => { merken(); o[feld] = o[feld] === b ? a : b; speichern(); zeigen(); };
      inhalt.push(h('div', { className: 'reihe' },
        taste(o.anschlag === 'r' ? '⇄ Band rechts' : '⇄ Band links', wechsle('anschlag', 'l', 'r')),
        taste(o.richtung === 'aussen' ? '⇅ Öffnet nach außen' : '⇅ Öffnet nach innen', wechsle('richtung', 'innen', 'aussen'))));
    }
    inhalt.push(h('div', { className: 'reihe' },
      taste('Entfernen', () => { merken(); r.oeffnungen.splice(ziel.j, 1); ziel = null; speichern(); zeigen(); }, { className: 'gefahr' }),
      taste('Fertig', () => { waehleOffene(0); zeigen(); }, { className: 'haupt' })));
  } else {
    if (ziel?.art === 'wand') inhalt.push(kopf('Wand ' + buchstabe(ziel.i), 'Messen oder Wert antippen', wertTaste()));
    else if (ziel?.art === 'hoehe') inhalt.push(kopf('Raumhöhe', r.hSchaetz ? 'Vorgabe, noch nicht gemessen' : 'Vom Boden zur Decke messen', wertTaste()));
    else inhalt.push(kopf('Nichts ausgewählt', 'Wand, Tür oder Fenster antippen'));
    inhalt.push(notizZeile(ziel?.art === 'wand' ? r.wandnotizen[ziel.i] : r.notiz));
    inhalt.push(h('div', { className: 'reihe' },
      taste('+ Tür', () => neueOeffnung('tuer')),
      taste('+ Fenster', () => neueOeffnung('fenster')),
      taste(r.h == null ? 'Raumhöhe' : `Höhe ${r.hSchaetz ? '~' : ''}${zahl(r.h)}`, () => { ziel = { art: 'hoehe' }; zeigen(); }),
      taste('Notiz', () => { ziel = { art: 'notizwahl', wand: ziel?.art === 'wand' ? ziel.i : null }; zeigen(); })));
    inhalt.push(h('div', { className: 'reihe' },
      taste('+ Lampe', () => deckeNeu('lampe')),
      taste('+ Rauchmelder', () => deckeNeu('melder'))));
    inhalt.push(h('div', { className: 'reihe breit' }, taste('Wandansicht', () => {
      if (ziel?.art === 'wand') return gehe('wand', { w: ziel.i });
      ziel = { art: 'wandwahl' };
      zeigen();
    }), taste('Fertig', () => history.back(), { className: 'haupt' })));
  }
  panel.replaceChildren(...inhalt.filter(Boolean));
}

function zeigeKennzahlen() {
  const k = kennzahlen(raum());
  const feld = (name, wert, einheit) => h('div', {}, h('small', { textContent: name }), h('b', { textContent: wert == null ? '–' : `${zahl(wert)} ${einheit}` }));
  $('kennzahlen').replaceChildren(feld('Boden', k.boden, 'm²'), feld('Wände', k.wand, 'm²'), feld('Umfang', k.fest ? k.umfang : null, 'm'), feld('Raumluft', k.volumen, 'm³'));
}

function warnung(raumdaten) {
  const g = loese(raumdaten);
  if (g.ungueltig) return 'Die Maße ergeben keine mögliche Form. Bitte nachmessen.';
  if (raumdaten.oeffnungen.some(o => g.fest && (o.b > g.laengen[o.wand] || (raumdaten.h && o.h + o.br > raumdaten.h)))) return 'Eine Tür oder ein Fenster passt nicht in die Wand.';
  if (g.abweichung > 0.01) return `Maße passen nicht ganz zusammen (bis ${zahl(g.abweichung * 100, 1)} cm).`;
  return '';
}

let letzteWarnung = '';
function zeichneRaum() {
  if (ansicht.seite === 'zeichnen') return freiblatt();
  // Neue Ansicht: wieder alles zeigen
  const blattName = [ansicht.seite, ansicht.p, ansicht.r, ansicht.w].join();
  if (zoom.blatt !== blattName) zoom = { k: 1, x: 0, y: 0, blatt: blattName };
  $('ganz').hidden = zoom.k === 1;
  if (ansicht.seite === 'wand') return void wandansicht($('blatt'), raum(), ansicht.w, { ...groesse(), ziel, zoom, ...zeichenStil() });
  const { g, u } = grundriss($('blatt'), raum(), { ...groesse(), ziel, zoom, ...zeichenStil() });
  if (mitWinkeln) winkelZeichnen($('blatt'), g.punkte, u, zeichenStil().massfaktor);
  // Anfasser an den Ecken, zum Verschieben
  for (const [cx, cy] of g.punkte) $('blatt').append(element('circle', { cx, cy, r: 6 * u, class: 'ecke', 'stroke-width': 2 * u }));
}

// ---- Ecken verschieben ----
const kreuzt = (a, b, c, d) => {
  const seite = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return seite(a, b, c) * seite(a, b, d) < 0 && seite(c, d, a) * seite(c, d, b) < 0;
};
const ueberschneidet = p => p.some((a, i) => p.some((c, j) => j > i && kreuzt(a, p[(i + 1) % p.length], c, p[(j + 1) % p.length])));

// Neuer Umriss, wenn Ecke k an die Stelle q gezogen wird. Gemessene Wände behalten ihr Maß.
function eckeZiehen(basis, k, q) {
  const n = basis.length, punkte = basis.map(p => [...p]), fang = 14 / $('blatt').getScreenCTM().a;
  const ziel = [...q];
  // Fast waagerecht oder senkrecht zu einem Nachbarn: einrasten
  for (const nachbar of [basis[(k + n - 1) % n], basis[(k + 1) % n]]) {
    for (const a of [0, 1]) if (Math.abs(q[a] - nachbar[a]) < fang) ziel[a] = nachbar[a];
  }
  punkte[k] = ziel;
  return pruefeUmriss(punkte);
}

// Ganze Wand i quer verschieben: die Winkel bleiben, die Nachbarwände werden länger oder kürzer
function wandZiehen(basis, i, dx, dy) {
  const n = basis.length, j = (i + 1) % n, punkte = basis.map(p => [...p]);
  const a = basis[i], b = basis[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
  const weg = Math.round((dx * nx + dy * ny) * 100) / 100;
  for (const [ecke, nachbar] of [[i, (i + n - 1) % n], [j, (j + 1) % n]]) {
    // Entlang der Nachbarwand schieben; liegt sie in gleicher Flucht, einfach quer
    const e = basis[ecke], m = basis[nachbar], rx = e[0] - m[0], ry = e[1] - m[1];
    const anteil = (rx * nx + ry * ny) / Math.hypot(rx, ry);
    punkte[ecke] = Math.abs(anteil) < 0.2 ? [e[0] + nx * weg, e[1] + ny * weg]
      : [e[0] + rx / Math.hypot(rx, ry) * weg / anteil, e[1] + ry / Math.hypot(rx, ry) * weg / anteil];
  }
  return pruefeUmriss(punkte);
}

// Mit den Messwerten durchrechnen; ungültig, wenn sich Wände kreuzen oder verschwinden
function pruefeUmriss(punkte) {
  const g = loese({ ...raum(), punkte }, 1);
  const neu = g.punkte.map(p => [p[0] + punkte[0][0], p[1] + punkte[0][1]]);
  return { neu, gueltig: !g.ungueltig && g.laengen.every(l => l > 0.1) && !ueberschneidet(neu) };
}

function umrissUebernehmen(neu) {
  const r = raum(), alt = loese(r), orte = r.marken.map(m => markenOrt(alt, m));
  r.punkte = neu.map(p => [...p]);
  const box = rahmen(loese(r));
  r.marken.forEach((m, k) => {
    m.x = (orte[k][0] - neu[0][0] - box.x) / box.b;
    m.y = (orte[k][1] - neu[0][1] - box.y) / box.h;
  });
}

function freiblatt() {
  const svg = $('blatt'), k = blattMass();
  svg.setAttribute('viewBox', umbau ? umbau.sicht : '0 0 10 12');
  svg.replaceChildren();
  ecken.forEach((e, i) => {
    if (i) svg.append(strecke(ecken[i - 1], e, 'wand', 0.08 * k));
    // Rot: hier endet die Zeichnung. Blau beim Neuzeichnen: hier geht es weiter
    const weiter = umbau && i === ecken.length - 1;
    svg.append(element('circle', { cx: e[0], cy: e[1], r: (!i || weiter ? 0.26 : 0.1) * k, ...(!i ? { fill: '#e0302b' } : weiter ? { fill: '#2b7bc9' } : { class: 'loch' }) }));
  });
  const text = umbau ? 'Zieh vom blauen zum roten Punkt' : ecken.length < 3 ? 'Wände ziehen oder Ecken antippen' : 'Weiter bis zum roten Startpunkt';
  const hinweis = umbau ? 'Gerade oder mit neuen Ecken. „Rückgängig“ nimmt auch Nachbarwände weg.' : '';
  $('panel').replaceChildren(
    h('div', { className: 'anzeige' }, h('span', { textContent: text }, h('small', { textContent: hinweis }))),
    ...(umbau ? [h('div', { className: 'reihe' }, h('button', { textContent: 'Abbrechen', onclick: () => history.back() }))] : []));
  $('undo').disabled = umbau ? ecken.length < 2 : !ecken.length;
}

// Die angetippte Wand entfernen und auf dem Blatt neu ziehen lassen
async function wandNeuZeichnen() {
  const r = raum(), i = ziel.i;
  const dran = r.oeffnungen.some(o => o.wand === i) || r.elemente.some(e => e.wand === i);
  if (dran && !await frage(`Wand ${buchstabe(i)} neu zeichnen?`, { text: 'Türen, Fenster und Steckdosen an dieser Wand werden dabei entfernt.', ja: 'Neu zeichnen' })) return;
  const g = loese(r), n = g.punkte.length, box = rahmen(g);
  gehe('zeichnen', { umbau: true });
  // Offener Linienzug: von der Ecke hinter der Wand einmal herum bis zur Ecke davor
  ecken = g.punkte.map((_, k) => [...g.punkte[(i + 1 + k) % n]]);
  const rand = Math.max(box.b, box.h) * 0.3;
  const sicht = [box.x - rand, box.y - rand, box.b + 2 * rand, box.h + 2 * rand];
  umbau = { erste: (i + 1) % n, behalten: n, mass: Math.max(sicht[2], sicht[3] * 10 / 12) / 10, sicht: sicht.join(' ') };
  zeigen();
}

// Neuen Umriss übernehmen; alles an den unveränderten Wänden bleibt erhalten
function umbauAbschliessen() {
  const r = raum(), alt = loese(r), n = alt.punkte.length, { erste, behalten } = umbau;
  if (ecken.length < 3 || Math.abs(umlauf(ecken)) < 0.1 * blattMass() ** 2) return toast('So entsteht noch kein Raum.');
  merken();
  // alte Wandnummer → neue Wandnummer
  const neu = new Map(Array.from({ length: behalten - 1 }, (_, k) => [(erste + k) % n, k]));
  const uebertrage = liste => ecken.map((_, k) => k < behalten - 1 ? liste[(erste + k) % n] : undefined);
  const orte = r.marken.map(m => markenOrt(alt, m));
  const ursprung = alt.punkte[erste];
  const decke = r.decke.map(t => ({ t, ort: deckenOrt(alt, t) }));
  r.punkte = ecken.map(p => [...p]);
  r.masse = uebertrage(r.masse).map(m => m ?? null);
  r.wandnotizen = uebertrage(r.wandnotizen).map(t => t ?? '');
  for (const liste of ['oeffnungen', 'elemente']) r[liste] = r[liste].filter(x => neu.has(x.wand)).map(x => ({ ...x, wand: neu.get(x.wand) }));
  const jetzt = loese(r);
  r.decke = decke.map(({ t, ort }) => ({ ...t, ref: t.ref.every(b => neu.has(b.wand))
    ? t.ref.map(b => ({ ...b, wand: neu.get(b.wand) }))
    : deckenBezug(jetzt, [ort[0] - ursprung[0], ort[1] - ursprung[1]]) }));
  const box = rahmen(loese(r));
  r.marken.forEach((m, k) => {
    m.x = (orte[k][0] - ursprung[0] - box.x) / box.b;
    m.y = (orte[k][1] - ursprung[1] - box.y) / box.h;
  });
  speichern();
  ecken = [];
  umbau = null;
  history.back();
}

// ---- Wandansicht ----
function bauteilBei(q) {
  const r = raum(), L = loese(r).laengen[ansicht.w], H = r.h ?? 2.5, px = 1 / $('blatt').getScreenCTM().a;
  let index = -1, weite = 26 * px;
  r.elemente.forEach((el, k) => {
    if (el.wand !== ansicht.w) return;
    const s = Math.max(RAHMEN, 16 * px);
    const d = Math.hypot(Math.max(0, Math.abs(q[0] - mitteX(el, L)) - inBreite(el) * s / 2), Math.max(0, Math.abs(q[1] - (H - el.y)) - (inHoehe(el) - 1) * s / 2));
    if (d < weite) { weite = d; index = k; }
  });
  return index;
}

function neuesBauteil(typ) {
  const r = raum(), L = loese(r).laengen[ansicht.w];
  const belegt = r.elemente.filter(el => el.wand === ansicht.w).length, v = vorgaben();
  merken();
  r.elemente.push({ typ, wand: ansicht.w, von: 'l', x: Math.round(L * ((belegt % 5) + 1) / 6 * 100) / 100, y: v.hoehe[typ], anzahl: v.anzahl, ...(v.hoch ? { hoch: true } : {}), gemessen: { x: false, y: false } });
  ziel = { art: 'elem', k: r.elemente.length - 1, feld: 'l' };
  speichern();
  zeigen();
}

async function bauteilNotiz(k) {
  const el = raum().elemente[k];
  const text = await frage(`Notiz zu ${BAUTEILE[el.typ].name} ${k + 1}`, { wert: el.notiz ?? '', lang: true });
  if (text !== null) { merken(); raum().elemente[k].notiz = text; speichern(); }
  zeigen();
}

// Foto ansehen, aufnehmen, aus der Galerie wählen oder entfernen
async function bauteilFoto(k) {
  const el = raum().elemente[k], d = $('foto'), bild = d.querySelector('img');
  const vorhanden = el.foto ? await fotoLaden(el.foto).catch(() => null) : null;
  d.querySelector('h2').textContent = `Foto zu ${BAUTEILE[el.typ].name} ${k + 1}`;
  d.querySelector('p').textContent = el.foto && !vorhanden ? 'Das Foto ist auf diesem Gerät noch nicht angekommen. Bitte mit Google Drive abgleichen.' : '';
  bild.hidden = !vorhanden;
  if (vorhanden) bild.src = vorhanden;
  $('fentfernen').hidden = !el.foto;
  $('fentfernen').onclick = () => { merken(); delete raum().elemente[k].foto; speichern(); d.close(); zeigen(); };
  for (const feld of [$('fkamera'), $('fgalerie')]) feld.onchange = async () => {
    const datei = feld.files[0];
    feld.value = '';
    if (!datei) return;
    try {
      const id = neueId();
      await fotoAblegen(id, await verkleinern(datei));
      navigator.storage?.persist?.();   // Fotos sollen bei knappem Speicher nicht gelöscht werden
      merken();
      raum().elemente[k].foto = id;
      speichern();
      d.close();
      zeigen();
    } catch {
      d.querySelector('p').textContent = 'Das Foto konnte nicht gespeichert werden.';
    }
  };
  d.showModal();
}

function zeigeWandPanel() {
  const r = raum(), L = loese(r).laengen[ansicht.w];
  const taste = (text, aktion, attribute = {}) => h('button', { textContent: text, onclick: aktion, ...attribute });
  const wertTaste = () => h('button', { className: 'wert', onclick: tippeWert, textContent: zielWert() == null ? '– m' : zahl(zielWert()) + ' m' });
  const kopf = (name, hinweis, rechts) => h('div', { className: 'anzeige' }, h('span', { textContent: name }, h('small', { textContent: hinweis })), rechts);
  const inhalt = [];
  if (ziel?.art === 'elem') {
    const el = r.elemente[ziel.k];
    inhalt.push(kopf(`${BAUTEILE[el.typ].name} ${ziel.k + 1}${el.art ? ' · ' + el.art : ''}`, 'Bis zur Mitte messen', wertTaste()));
    const arten = aktiveArten(el.typ);
    // Eine inzwischen ausgeblendete oder gelöschte Art bleibt am Bauteil wählbar
    if (el.art && !arten.some(a => a.name === el.art)) arten.push({ name: el.art, kurz: el.kurz });
    const waehle = a => () => {
      merken();
      if (a) { el.art = a.name; el.kurz = a.kurz; } else { delete el.art; delete el.kurz; }
      speichern();
      zeigen();
    };
    if (arten.length) inhalt.push(h('div', { className: 'reihe arten' }, ...[null, ...arten].map(a =>
      taste(a ? a.name : 'Normal', waehle(a), { ariaPressed: String((a?.name ?? '') === (el.art ?? '')) }))));
    const links = mitteX(el, L);
    inhalt.push(h('div', { className: 'reihe felder' }, ...[['l', 'Von links', links, el.gemessen.x && el.von === 'l'], ['r', 'Von rechts', L - links, el.gemessen.x && el.von === 'r'], ['y', 'Höhe', el.y, el.gemessen.y]]
      .map(([feld, name, wert, gemessen]) => h('button', { className: [ziel.feld === feld ? 'aktiv' : '', gemessen ? '' : 'schaetz'].join(' '), onclick: () => { ziel = { ...ziel, feld }; zeigen(); } },
        h('small', { textContent: name }), h('b', { textContent: zahl(wert) })))));
    const mehr = d => () => { merken(); el.anzahl = Math.max(1, Math.min(5, el.anzahl + d)); speichern(); zeigen(); };
    inhalt.push(h('div', { className: 'reihe' },
      taste('−', mehr(-1), { ariaLabel: 'Weniger Einsätze', disabled: el.anzahl === 1 }),
      taste(`${el.anzahl}-fach`, () => {}, { disabled: true }),
      taste('+', mehr(1), { ariaLabel: 'Mehr Einsätze', disabled: el.anzahl === 5 }),
      taste('Entfernen', () => { merken(); r.elemente.splice(ziel.k, 1); ziel = null; speichern(); zeigen(); }, { className: 'gefahr' }),
      taste('Fertig', () => { ziel = null; zeigen(); }, { className: 'haupt' })));
    inhalt.push(h('div', { className: 'reihe' }, taste(el.notiz ? 'Notiz ändern' : '+ Notiz', () => bauteilNotiz(ziel.k)),
      taste(el.foto ? 'Foto ansehen' : '+ Foto', () => bauteilFoto(ziel.k)),
      taste(el.hoch ? '▯ Hochformat' : '▭ Querformat', () => { merken(); el.hoch = !el.hoch; speichern(); zeigen(); }, { ariaLabel: 'Ausrichtung drehen, jetzt ' + (el.hoch ? 'Hochformat' : 'Querformat') })));
    if (el.notiz) inhalt.push(h('p', { className: 'notiz', textContent: el.notiz }));
  } else {
    if (ziel?.art === 'hoehe') inhalt.push(kopf('Raumhöhe', r.hSchaetz ? 'Vorgabe, noch nicht gemessen' : 'Vom Boden zur Decke messen', wertTaste()));
    else inhalt.push(kopf('Blick auf die Wand', 'Hinzufügen, dann verschieben oder messen'));
    inhalt.push(h('div', { className: 'reihe breit' },
      taste('+ Steckdose', () => neuesBauteil('steckdose'), { className: 'haupt' }),
      taste('+ Schalter', () => neuesBauteil('schalter'), { className: 'haupt' }),
      taste('+ Regler', () => neuesBauteil('regler'), { className: 'haupt' })));
    if (r.h == null) inhalt.push(h('div', { className: 'reihe' }, taste('Raumhöhe messen', () => { ziel = { art: 'hoehe' }; zeigen(); })));
    inhalt.push(h('div', { className: 'reihe breit' }, taste('Fertig', () => history.back())));
  }
  $('panel').replaceChildren(...inhalt);
}

function zeigeWand() {
  zeigeWandPanel();
  zeichneRaum();
  $('undo').disabled = !verlauf.length;
}

// ---- Seitenaufbau ----
function zeigen() {
  if (['raeume', 'neu', 'zeichnen', 'raum', 'wand'].includes(ansicht.seite) && !projekt()) ansicht.seite = 'projekte';
  if (['raum', 'wand'].includes(ansicht.seite) && !raum()) ansicht.seite = 'raeume';
  const s = ansicht.seite, editor = ['raum', 'zeichnen', 'wand'].includes(s);
  $('zurueck').hidden = $('start').hidden = s === 'projekte';
  $('titel').textContent = { projekte: 'Aufmaß', raeume: projekt()?.name, neu: 'Neuer Raum', zeichnen: umbau || ansicht.umbau ? 'Wand neu zeichnen' : 'Raum zeichnen', raum: raum()?.name, wand: `Wand ${buchstabe(ansicht.w ?? 0)}, ${raum()?.name}` }[s];
  $('liste').hidden = editor;
  $('ganz').hidden = true;
  $('editor').hidden = !editor;
  $('kennzahlen').hidden = s !== 'raum';
  $('winkel').hidden = s !== 'raum';
  $('winkel').setAttribute('aria-pressed', mitWinkeln);
  $('neuziehen').hidden = !(s === 'raum' && ziel?.art === 'wand');
  $('entfernen').hidden = s !== 'raum' || !$('neuziehen').hidden;
  if (editor) $('aktion').replaceChildren();
  if (s === 'projekte') zeigeProjekte();
  else if (s === 'raeume') zeigeRaeume();
  else if (s === 'neu') zeigeVorlagen();
  else if (s === 'zeichnen') freiblatt();
  else if (s === 'wand') zeigeWand();
  else {
    zeigeKennzahlen();
    zeigePanel();
    zeichneRaum();
    $('undo').disabled = !verlauf.length;
    const w = warnung(raum());
    if (w && w !== letzteWarnung) toast(w);
    letzteWarnung = w;
  }
}
new ResizeObserver(() => { if (['raum', 'wand'].includes(ansicht.seite) && raum()) zeichneRaum(); }).observe($('flaeche'));

// ---- Aktionen ----
async function neuesProjekt() {
  const name = await frage('Neues Projekt', { wert: 'Projekt ' + (daten.projekte.length + 1) });
  if (!name) return;
  merken();
  daten.projekte.push({ id: neueId(), name, raeume: [] });
  speichern();
  gehe('raeume', { p: daten.projekte.length - 1 });
}

async function projektLoeschen() {
  if (!await frage(`„${projekt().name}“ löschen?`, { text: 'Das Projekt und alle Räume darin werden gelöscht.', ja: 'Löschen' })) return;
  daten.projekte.splice(ansicht.p, 1);
  verlauf = [];
  speichern();
  history.back();
}

async function raumLoeschen() {
  if (!await frage(`„${raum().name}“ löschen?`, { ja: 'Löschen' })) return;
  projekt().raeume.splice(ansicht.r, 1);
  verlauf = [];
  speichern();
  history.back();
}

function raumAnlegen(punkte) {
  merken();
  const { raumhoehe } = vorgaben();
  projekt().raeume.push(anpassen({ name: 'Raum ' + (projekt().raeume.length + 1), punkte, masse: punkte.map(() => null), ...(raumhoehe ? { h: raumhoehe, hSchaetz: true } : {}) }));
  speichern();
  ecken = [];
  gehe('raum', { r: projekt().raeume.length - 1 }, true);
}

$('zurueck').onclick = () => history.back();
$('start').onclick = () => gehe('projekte');
$('titel').onclick = async () => {
  const was = ansicht.seite === 'raum' ? raum() : ansicht.seite === 'raeume' ? projekt() : null;
  if (!was) return;
  const name = await frage('Umbenennen', { wert: was.name });
  if (!name) return;
  merken();
  was.name = name;
  speichern();
  zeigen();
};
$('undo').onclick = () => {
  if (ansicht.seite === 'zeichnen') {
    if (umbau && ecken.length < 2) return;
    ecken.pop();
    if (umbau) umbau.behalten = Math.min(umbau.behalten, ecken.length);
    return freiblatt();
  }
  if (!verlauf.length) return;
  daten = JSON.parse(verlauf.pop());
  speichern();
  if (ansicht.seite === 'wand') ziel = null;
  else if (raum()) waehleOffene(0);
  zeigen();
};

// ---- Zeichnen mit Stift oder Finger ----
function eckeSetzen(x, y, toleranz = 0.18) {
  const k = blattMass();
  if (ecken.length >= (umbau ? 2 : 3) && Math.hypot(x - ecken[0][0], y - ecken[0][1]) < 0.7 * k) return schliessen();
  // Auf dem leeren Blatt am Raster ausrichten, beim Umbau auf Zentimeter
  const raster = umbau ? 100 : 4;
  const p = [Math.round(x * raster) / raster, Math.round(y * raster) / raster];
  const v = ecken[ecken.length - 1];
  if (v) {
    const dx = Math.abs(p[0] - v[0]), dy = Math.abs(p[1] - v[1]);
    if (dy < dx * toleranz) p[1] = v[1];
    else if (dx < dy * toleranz) p[0] = v[0];
    if (p[0] === v[0] && p[1] === v[1]) return;
  }
  ecken.push(p);
}

function schliessen() {
  // Schlusswand gerade ziehen, aber keine alten Ecken verrücken
  const a = ecken[0], z = ecken[ecken.length - 1], k = blattMass();
  if (!umbau || ecken.length > umbau.behalten) {
    if (Math.abs(z[0] - a[0]) <= 0.5 * k) z[0] = a[0];
    if (Math.abs(z[1] - a[1]) <= 0.5 * k) z[1] = a[1];
  }
  if (umbau) return umbauAbschliessen();
  // Ecken ohne echten Knick entfernen
  for (let i = ecken.length - 1; i >= 0 && ecken.length > 3; i--) {
    const v = ecken[(i + ecken.length - 1) % ecken.length], e = ecken[i], n = ecken[(i + 1) % ecken.length];
    const knick = Math.atan2(n[1] - e[1], n[0] - e[0]) - Math.atan2(e[1] - v[1], e[0] - v[0]);
    if (Math.abs(Math.sin(knick)) < 0.17 && Math.cos(knick) > 0) ecken.splice(i, 1);
  }
  raumAnlegen(ecken);
}

// Freihandstrich auf seine Eckpunkte reduzieren (Douglas-Peucker)
function vereinfache(punkte, genauigkeit) {
  const a = punkte[0], b = punkte[punkte.length - 1];
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let weitester = 0, weite = 0;
  punkte.forEach((p, i) => {
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    if (d > weite) { weite = d; weitester = i; }
  });
  if (weite <= genauigkeit) return [a, b];
  return [...vereinfache(punkte.slice(0, weitester + 1), genauigkeit).slice(0, -1),
          ...vereinfache(punkte.slice(weitester), genauigkeit)];
}

function strichUebernehmen(spur) {
  let punkte = vereinfache(spur, 0.35 * blattMass());
  const nah = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < blattMass();
  if (ecken.length) {
    const letzte = ecken[ecken.length - 1];
    if (!nah(punkte[0], letzte)) punkte.reverse();
    if (!nah(punkte[0], letzte)) return toast(umbau ? 'Bitte am blauen Punkt anfangen.' : 'Bitte am letzten Punkt weiterzeichnen.');
    punkte = punkte.slice(1);
  }
  for (const p of punkte) {
    eckeSetzen(p[0], p[1], 0.27);
    if (ansicht.seite !== 'zeichnen') break;   // Raum ist geschlossen
  }
}

// ---- Berührung auf dem Blatt ----
function blattPunkt(e) {
  const q = new DOMPoint(e.clientX, e.clientY).matrixTransform($('blatt').getScreenCTM().inverse());
  return [q.x, q.y];
}

function abstandZu(q, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
}

// Zuerst Türen und Fenster, dann Wände; Reichweite in Bildpunkten
function treffer(q) {
  const r = raum(), g = loese(r), px = 1 / $('blatt').getScreenCTM().a;
  const naechste = (strecken, reichweite) => {
    let index = -1, weite = reichweite * px;
    strecken.forEach(([a, b], i) => { const d = abstandZu(q, a, b); if (d < weite) { weite = d; index = i; } });
    return index;
  };
  const k = r.marken.findIndex(m => { const p = markenOrt(g, m); return Math.hypot(q[0] - p[0], q[1] - p[1]) < 20 * px; });
  if (k >= 0) return { art: 'marke', k };
  const t = r.decke.findIndex(t => { const p = deckenOrt(g, t); return Math.hypot(q[0] - p[0], q[1] - p[1]) < 22 * px; });
  if (t >= 0) return { art: 'decke', k: t, feld: 0 };
  const j = naechste(r.oeffnungen.map(o => { const l = lage(r, g, o); return [l.von, l.bis]; }), 22);
  if (j >= 0) return { art: 'oeff', j, feld: 'b' };
  const i = naechste(g.punkte.map((a, i) => [a, g.punkte[(i + 1) % g.punkte.length]]), 34);
  return i >= 0 ? { art: 'wand', i } : null;
}

let spur = null, stiftBenutzt = false;

// ---- Zoomen: mit zwei Fingern, am PC mit dem Mausrad ----
let zoom = { k: 1, x: 0, y: 0 };
const finger = new Map();
let kneifen = false;
const zoombar = () => ['raum', 'wand'].includes(ansicht.seite);

// Der Punkt unter "von" liegt danach unter "nach", vergrößert um den Faktor
function zoome(von, nach, faktor) {
  const svg = $('blatt'), r = svg.getBoundingClientRect(), [vx, vy, vb, vh] = svg.getAttribute('viewBox').split(' ').map(Number);
  const m = svg.getScreenCTM().a, k = Math.max(1, Math.min(8, zoom.k * faktor)), neu = m * k / zoom.k;
  const mitte = [r.left + r.width / 2, r.top + r.height / 2];
  const verschiebe = i => (von[i] - mitte[i]) / m - (nach[i] - mitte[i]) / neu;
  const grenze = (v, g) => Math.max(-g, Math.min(g, v));
  zoom.x = k === 1 ? 0 : grenze(zoom.x + verschiebe(0), vb * zoom.k / 2);
  zoom.y = k === 1 ? 0 : grenze(zoom.y + verschiebe(1), vh * zoom.k / 2);
  zoom.k = k;
  zeichneRaum();
}
const zweiFinger = () => {
  const [a, b] = [...finger.values()];
  return { mitte: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], abstand: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 };
};
// Steht vor den übrigen Zeigern, damit der zweite Finger nichts verschiebt oder auswählt
$('blatt').addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || !zoombar()) return;
  if (e.isPrimary) { finger.clear(); kneifen = false; }
  finger.set(e.pointerId, [e.clientX, e.clientY]);
  if (finger.size < 2) return;
  e.stopImmediatePropagation();
  $('blatt').setPointerCapture(e.pointerId);
  kneifen = true;
  // Was der erste Finger schon verschoben hat, zurücknehmen
  if (spur?.schieben && spur.bewegt && spur.schieben.ecke == null && spur.schieben.seite == null) {
    daten = JSON.parse(spur.schieben.vorher);
  }
  spur = null;
  zeigen();
});
$('blatt').addEventListener('pointermove', e => {
  if (!finger.has(e.pointerId)) return;
  if (!kneifen) return void finger.set(e.pointerId, [e.clientX, e.clientY]);
  e.stopImmediatePropagation();
  if (finger.size < 2) return;
  const alt = zweiFinger();
  finger.set(e.pointerId, [e.clientX, e.clientY]);
  const neu = zweiFinger();
  zoome(alt.mitte, neu.mitte, neu.abstand / alt.abstand);
});
for (const art of ['pointerup', 'pointercancel']) $('blatt').addEventListener(art, e => {
  if (finger.delete(e.pointerId) && kneifen) e.stopImmediatePropagation();
});
$('blatt').addEventListener('wheel', e => {
  if (!zoombar()) return;
  e.preventDefault();
  zoome([e.clientX, e.clientY], [e.clientX, e.clientY], Math.exp(-e.deltaY / 400));
}, { passive: false });
$('ganz').onclick = () => { zoom.k = 1; zoom.x = zoom.y = 0; zeichneRaum(); };

// War etwas anderes ausgewählt, wechselt das Panel erst beim Loslassen: Es kann dabei höher oder
// niedriger werden, und dann würde die Zeichnung unter dem Finger verrutschen
function beimZiehen(neu) {
  spur.panelBleibt ??= !(ziel?.art === neu.art && ziel.k === neu.k && ziel.j === neu.j);
  ziel = neu;
  zeichneRaum();
  if (!spur.panelBleibt) (ansicht.seite === 'wand' ? zeigeWandPanel : zeigePanel)();
}
$('blatt').addEventListener('pointerdown', e => {
  if (e.pointerType === 'pen') stiftBenutzt = true;
  // Wer mit Stift zeichnet, legt oft die Hand auf: Berührungen dann ignorieren
  if (!e.isPrimary || (ansicht.seite === 'zeichnen' && e.pointerType === 'touch' && stiftBenutzt)) return;
  $('blatt').setPointerCapture(e.pointerId);
  const q = blattPunkt(e);
  spur = { id: e.pointerId, x: e.clientX, y: e.clientY, punkte: [q], schieben: null, bewegt: false };
  if (ansicht.seite === 'wand') {
    const k = bauteilBei(q);
    if (k >= 0) {
      const el = raum().elemente[k], L = loese(raum()).laengen[el.wand];
      spur.schieben = { bauteil: k, x: mitteX(el, L), y: el.y, vorher: JSON.stringify(daten) };
    }
    return;
  }
  if (ansicht.seite !== 'raum') return;
  const t = treffer(q);
  if (t?.art === 'marke' && ziel?.art !== 'setzen') spur.schieben = { k: t.k, vorher: JSON.stringify(daten) };
  else if (t?.art === 'decke' && ziel?.art !== 'setzen' && ziel?.art !== 'wandwahl') {
    const p = deckenOrt(loese(raum()), raum().decke[t.k]);
    spur.schieben = { decke: t.k, x: p[0], y: p[1], vorher: JSON.stringify(daten) };
  } else if (t?.art === 'oeff') {
    const r = raum(), l = lage(r, loese(r), r.oeffnungen[t.j]);
    spur.schieben = { j: t.j, ab: l.ab, ux: l.ux, uy: l.uy, vorher: JSON.stringify(daten) };
  } else if (ziel?.art !== 'setzen' && ziel?.art !== 'wandwahl') {
    const basis = loese(raum()).punkte, px = 1 / $('blatt').getScreenCTM().a;
    const k = basis.findIndex(p => Math.hypot(q[0] - p[0], q[1] - p[1]) < 24 * px);
    if (k >= 0) spur.schieben = { ecke: k, basis, neu: null, vorher: JSON.stringify(daten) };
    else if (t?.art === 'wand') spur.schieben = { seite: t.i, basis, neu: null, vorher: JSON.stringify(daten) };
  }
});
$('blatt').addEventListener('pointermove', e => {
  if (!spur || e.pointerId !== spur.id) return;
  const q = blattPunkt(e);
  spur.punkte.push(q);
  if (Math.hypot(e.clientX - spur.x, e.clientY - spur.y) > 10) spur.bewegt = true;
  if (ansicht.seite === 'zeichnen') {
    let vorschau = $('vorschau');
    if (!vorschau) $('blatt').append(vorschau = element('polyline', { id: 'vorschau', fill: 'none', stroke: '#e0302b', 'stroke-width': 0.08 * blattMass() }));
    vorschau.setAttribute('points', spur.punkte.join(' '));
  } else if (!spur.schieben && spur.bewegt && zoom.k > 1) {
    // Vergrößert: mit einem Finger auf freier Fläche den Ausschnitt verschieben
    const von = spur.zuletzt ?? [spur.x, spur.y];
    spur.zuletzt = [e.clientX, e.clientY];
    zoome(von, spur.zuletzt, 1);
  } else if ((spur.schieben?.ecke != null || spur.schieben?.seite != null) && spur.bewegt) {
    const s = spur.schieben, start = spur.punkte[0];
    const { neu, gueltig } = s.ecke != null ? eckeZiehen(s.basis, s.ecke, q) : wandZiehen(s.basis, s.seite, q[0] - start[0], q[1] - start[1]);
    s.neu = gueltig ? neu : null;
    let vorschau = $('vorschau');
    if (!vorschau) $('blatt').append(vorschau = element('g', { id: 'vorschau' }));
    vorschau.replaceChildren(element('polygon', { points: neu.join(' '), class: 'vorschau' }));
    if (mitWinkeln) winkelZeichnen(vorschau, neu, 1 / $('blatt').getScreenCTM().a);
  } else if (spur.schieben?.bauteil != null && spur.bewegt) {
    // Steckdose oder Schalter auf der Wand verschieben
    const s = spur.schieben, r = raum(), el = r.elemente[s.bauteil], start = spur.punkte[0];
    const L = loese(r).laengen[el.wand], H = r.h ?? 2.5, runde = v => Math.round(v * 100) / 100;
    const x = Math.max(0, Math.min(L, s.x + q[0] - start[0]));
    el.x = runde(el.von === 'r' ? L - x : x);
    el.y = runde(Math.max(0, Math.min(H, s.y - (q[1] - start[1]))));
    el.gemessen = { x: false, y: false };
    beimZiehen({ art: 'elem', k: s.bauteil, feld: el.von });
  } else if (spur.schieben?.decke != null && spur.bewegt) {
    const s = spur.schieben, start = spur.punkte[0];
    deckeSetzen(loese(raum()), raum().decke[s.decke], [s.x + q[0] - start[0], s.y + q[1] - start[1]]);
    beimZiehen({ art: 'decke', k: s.decke, feld: 0 });
  } else if (spur.schieben?.k != null && spur.bewegt) {
    const m = raum().marken[spur.schieben.k], box = rahmen(loese(raum()));
    m.x = (q[0] - box.x) / box.b;
    m.y = (q[1] - box.y) / box.h;
    beimZiehen({ art: 'marke', k: spur.schieben.k });
  } else if (spur.schieben && spur.bewegt) {
    // Tür oder Fenster entlang der Wand verschieben
    const s = spur.schieben, o = raum().oeffnungen[s.j], start = spur.punkte[0];
    o.von = 'l';
    o.a = Math.max(0, s.ab + (q[0] - start[0]) * s.ux + (q[1] - start[1]) * s.uy);
    o.a = Math.round(lage(raum(), loese(raum()), o).ab * 100) / 100;
    o.gemessen.a = false;
    beimZiehen({ art: 'oeff', j: s.j, feld: 'a' });
  }
});
$('blatt').addEventListener('pointerup', e => {
  if (!spur || e.pointerId !== spur.id) return;
  const { punkte, schieben, bewegt } = spur, start = punkte[0];
  spur = null;
  if (ansicht.seite === 'zeichnen') {
    $('vorschau')?.remove();
    if (bewegt) strichUebernehmen([...punkte, blattPunkt(e)]);
    else eckeSetzen(start[0], start[1]);
    if (ansicht.seite === 'zeichnen') freiblatt();
  } else if (bewegt && (schieben?.ecke != null || schieben?.seite != null)) {
    if (schieben.neu) {
      verlauf.push(schieben.vorher);
      umrissUebernehmen(schieben.neu);
      speichern();
    } else toast('So geht die Form nicht auf.');
    zeigen();
  } else if (bewegt && schieben) {
    verlauf.push(schieben.vorher);
    speichern();
    zeigen();
  } else if (!bewegt && ansicht.seite === 'wand') {
    const k = bauteilBei(start);
    ziel = k >= 0 ? { art: 'elem', k, feld: raum().elemente[k].von } : null;
    zeigen();
  } else if (!bewegt) {
    if (ziel?.art === 'setzen') return markeSetzen(start);
    const neu = treffer(start);
    if (ziel?.art === 'wandwahl') return neu?.art === 'wand' ? gehe('wand', { w: neu.i }) : undefined;
    ziel = neu;
    zeigen();
  }
});
$('blatt').addEventListener('pointercancel', () => {
  const gezogen = spur?.schieben && spur.bewegt;
  spur = null;
  $('vorschau')?.remove();
  if (gezogen) zeigen();
});

// ---- PDF ----
// auswahl: [{ p: Projekt, raeume: [...] }]
// Der Grundriss soll so groß wie möglich aufs Blatt (immer Hochformat)
const PDF_PUNKT = 0.28;   // mm je Bildpunkt der Zeichnung
function grundrissBlatt(punkte) {
  const spanne = k => Math.max(...punkte.map(p => p[k])) - Math.min(...punkte.map(p => p[k]));
  const bw = spanne(0) || 1, bh = spanne(1) || 1, rand = 76 * PDF_PUNKT;   // Platz für die Maßketten
  // Nutzbare Fläche in mm; unten bleibt Platz für die Kennzahlen
  const b = 182, h = 218;
  const massstab = Math.min((b - 2 * rand) / bw, (h - 2 * rand) / bh);
  return { b, h: Math.min(h, bh * massstab + 2 * rand) };
}

const hoehenText = r => r.h && r.hSchaetz ? `${zahl(r.h)} m (Vorgabe)` : r.h ? `${zahl(r.h)} m` : '–';

function pdfAufbauen(auswahl, { tabellen, notizen, elektro, bemassung, waende, deckblatt, stueckliste, fotos = {} }) {
  const datum = new Date().toLocaleDateString('de-DE');
  const wert = (x, einheit) => x == null ? '–' : `${zahl(x)} ${einheit}`;
  const pdf = neuesPdf();
  for (const { p, raeume } of auswahl) {
    // Ist nur bei manchen Projekten eins gestaltet, bekommen nur diese eins
    if (deckblatt && (p.deckblatt || !auswahl.some(a => a.p.deckblatt))) pdf.deckblatt(p.deckblatt ?? standardDeckblatt(p), fotos, raeume.map(r => r.name));
    if (raeume.length > 1) {
      pdf.seite(p.name, `Übersicht, ${datum}`);
      pdf.tabelle(['Raum', 'Bodenfläche', 'Wandfläche', 'Raumhöhe'], [
        ...raeume.map(r => { const k = kennzahlen(r); return [r.name, wert(k.boden, 'm²'), wert(k.wand, 'm²'), hoehenText(r)]; }),
        ['Summe der vermessenen Räume', wert(summe(raeume, 'boden'), 'm²'), wert(summe(raeume, 'wand'), 'm²'), ''],
      ], [2, 1, 1, 1]);
    }
    for (const r of raeume) {
      const k = kennzahlen(r), svg = element('svg', {});
      const blatt = grundrissBlatt(k.punkte);
      grundriss(svg, { ...r, ...(notizen ? {} : { marken: [], wandnotizen: [] }), ...(elektro ? {} : { elemente: [], decke: [] }) }, { breite: blatt.b / PDF_PUNKT, hoehe: blatt.h / PDF_PUNKT, deckenmasse: true });
      pdf.seite(r.name, `${p.name}, ${datum}`);
      pdf.plan(svg, blatt.b / blatt.h, blatt.b);
      pdf.tabelle(['Bodenfläche', 'Wandfläche', 'Umfang', 'Raumhöhe', 'Raumvolumen'],
        [[wert(k.boden, 'm²'), wert(k.wand, 'm²'), wert(k.fest ? k.umfang : null, 'm'), hoehenText(r), wert(k.volumen, 'm³')]], [1, 1, 1, 1, 1]);
      if (tabellen) {
        pdf.tabelle(['Wand', 'Länge', 'Herkunft'], r.masse.map((m, i) => [buchstabe(i),
          m != null ? zahl(m, 3) + ' m' : k.fest ? zahl(k.laengen[i], 3) + ' m' : '–',
          m != null ? 'gemessen' : k.fest ? 'berechnet' : 'offen']), [1, 2, 2]);
        if (r.oeffnungen.length) {
          pdf.tabelle(['Öffnung', 'Breite (m)', 'Höhe (m)', 'Brüstung (m)', 'Links (m)', 'Rechts (m)'], r.oeffnungen.map(o => {
            const m = feld => zahl(o[feld]) + (o.gemessen[feld] ? '' : ' *');
            return [`${NAMEN[o.typ]} in ${buchstabe(o.wand)}`, m('b'), m('h'), o.typ === 'fenster' ? m('br') : '–', ...['a', 'ar'].map(f => zahl(abstand(r, o, f)) + (o.gemessen.a && (o.von === 'r') === (f === 'ar') ? '' : ' *'))];
          }), [3, 2, 2, 2, 2, 2]);
          const tueren = r.oeffnungen.filter(o => o.typ === 'tuer');
          if (tueren.length) pdf.tabelle(['Tür', 'Anschlag (von innen gesehen)'], tueren.map(o => ['in ' + buchstabe(o.wand), tuerText(o)]), [1, 4]);
        }
      }
      if (tabellen && elektro && r.decke.length) {
        const abstand_ = b => `${buchstabe(b.wand)}: ${zahl(b.d)} m${b.gemessen ? '' : ' *'}`;
        pdf.tabelle(['Nr.', 'Decke', 'Beschriftung', 'Von Wand', 'Von Wand'], r.decke.map((t, i) => [i + 1, DECKE[t.typ].name, t.text || '–', ...t.ref.map(abstand_)]), [1, 3, 4, 3, 3]);
      }
      if (notizen) {
        const zeilen = [
          ...(r.notiz ? [['Raum', r.notiz]] : []),
          ...r.masse.flatMap((_, i) => r.wandnotizen[i] ? [['Wand ' + buchstabe(i), r.wandnotizen[i]]] : []),
          ...r.marken.map((m, i) => ['Markierung ' + (i + 1), m.text]),
        ];
        if (zeilen.length) pdf.tabelle(['Zu', 'Notiz'], zeilen, [1, 5]);
      }
      pdf.text(['Winkel wie gezeichnet, nicht gemessen.',
        r.oeffnungen.length ? 'Türen und Fenster sind von der Wandfläche abgezogen.' : '',
        (r.oeffnungen.length || (elektro && r.decke.length)) && tabellen ? '* Standard- oder geschätzter Wert, nicht gemessen.' : '',
        r.oeffnungen.some(o => !o.gemessen.b || !o.gemessen.h) && !tabellen ? 'Dabei wurden auch Standardmaße verwendet.' : '',
        warnung(r)].filter(Boolean).join(' '));
      // Je Wand mit Türen, Fenstern, Steckdosen oder Schaltern eine eigene Seite
      if (waende) r.masse.forEach((_, w) => {
        const teile = elektro ? r.elemente.map((el, k) => ({ el, k })).filter(t => t.el.wand === w) : [];
        const offen = r.oeffnungen.filter(o => o.wand === w);
        if (!teile.length && !offen.length) return;
        const bild = element('svg', {});
        // Blatthöhe nach der Form der Wand, damit die Zeichnung die Seitenbreite ausnutzt
        const L = k_laenge(r, w);
        const hoehe = Math.round(Math.max(340, Math.min(450, 430 * (r.h ?? 2.5) / L + 170)));
        wandansicht(bild, elektro ? r : { ...r, elemente: [] }, w, { breite: 560, hoehe, bemassung, mindest: 0 });
        pdf.seite(`${r.name}, Wand ${buchstabe(w)}`, `${p.name}, Wandansicht, ${datum}`);
        // Kennwerte der Wand und ein kleiner Grundriss, auf dem sie markiert ist
        const brutto = k.fest && r.h ? L * r.h : null;
        const netto = brutto == null ? null : Math.max(0, brutto - offen.reduce((s, o) => s + o.b * o.h, 0));
        const klein = element('svg', {});
        grundriss(klein, r, { breite: 120, hoehe: 120, klein: true, ziel: { art: 'wand', i: w } });
        pdf.kennwerte([['Wandlänge', wert(k.fest ? L : null, 'm')], ['Wandhöhe', hoehenText(r)], ['Bruttowandfläche', wert(brutto, 'm²')], ['Nettowandfläche', wert(netto, 'm²')]], klein, 32);
        pdf.plan(bild, 560 / hoehe, 180);
        const stern = (x, gemessen) => zahl(x) + ' m' + (gemessen ? '' : ' *');
        if (tabellen && offen.length) pdf.tabelle(['Öffnung', 'Von links', 'Breite', 'Von rechts', 'Höhe', 'Brüstung'], offen.map(o => {
          const { ab, breite: b } = lage(r, loese(r), o);
          return [NAMEN[o.typ], stern(ab, o.gemessen.a && o.von !== 'r'), stern(b, o.gemessen.b), stern(L - (ab + b), o.gemessen.a && o.von === 'r'), stern(o.h, o.gemessen.h), o.typ === 'fenster' ? stern(o.br, o.gemessen.br) : '–'];
        }), [3, 2, 2, 2, 2, 2]);
        // Spalte nur, wenn an dieser Wand etwas notiert ist
        const mitNotiz = notizen && teile.some(({ el }) => el.notiz);
        if (tabellen && teile.length) pdf.tabelle(['Nr.', 'Art', 'Von links', 'Von rechts', 'Höhe', ...(mitNotiz ? ['Notiz'] : [])], teile.map(({ el, k }) => {
          const links = mitteX(el, L);
          return [k + 1, `${BAUTEILE[el.typ].name}${el.art ? ` (${el.art})` : ''}, ${el.anzahl}-fach${el.hoch ? ', hochkant' : ''}`, stern(links, el.gemessen.x && el.von === 'l'), stern(L - links, el.gemessen.x && el.von === 'r'), stern(el.y, el.gemessen.y), ...(mitNotiz ? [el.notiz ?? ''] : [])];
        }), mitNotiz ? [1, 4, 2.4, 2.4, 2, 5] : [1, 4, 2, 2, 2]);
        // Ohne Maßtabellen bleiben die Notizen trotzdem erhalten
        if (!tabellen && mitNotiz) pdf.tabelle(['Nr.', 'Art', 'Notiz'], teile.filter(({ el }) => el.notiz).map(({ el, k }) => [k + 1, BAUTEILE[el.typ].name, el.notiz]), [1, 3, 10]);
        const bilder = teile.filter(({ el }) => fotos[el.foto]);
        if (bilder.length) pdf.fotos(bilder.map(({ el, k }) => ({ bild: fotos[el.foto], text: `${k + 1}: ${BAUTEILE[el.typ].name}` })));
        if (tabellen) pdf.text([offen.length ? 'Türen und Fenster: Maße von der Ecke bis zur Kante.' : '',
          teile.length ? 'Steckdosen, Schalter und Regler: Maße bis zur Mitte.' : '',
          'Von innen gesehen, Höhe ab Boden. * berechnet oder geschätzt, nicht gemessen.'].filter(Boolean).join(' '));
      });
    }
    if (stueckliste && elektro) stuecklistePdf(pdf, p.name, raeume, datum);
  }
  return pdf.doc;
}

// Kästchen je Projekt und Raum; das Projekt-Kästchen schaltet alle seine Räume
const k_laenge = (raum, w) => loese(raum).laengen[w];

// Bezeichnung nach DIN: Blick von der Seite, zu der die Tür aufgeht
const dinSeite = o => (o.anschlag === 'r') !== (o.richtung === 'aussen') ? 'DIN rechts' : 'DIN links';
const tuerText = o => `Band ${o.anschlag === 'r' ? 'rechts' : 'links'}, nach ${o.richtung === 'aussen' ? 'außen' : 'innen'} (${dinSeite(o)})`;

function pdfAuswahl(projekte) {
  const kasten = (text, klasse) => {
    const box = h('input', { type: 'checkbox', checked: true });
    return { box, zeile: h('label', { className: klasse }, box, ' ' + text) };
  };
  const gruppen = projekte.filter(p => p.raeume.length).map(p => {
    const kopf = kasten(p.name, 'projekt'), raeume = p.raeume.map(r => kasten(r.name, 'raum'));
    const pruefen = () => {
      const n = raeume.filter(r => r.box.checked).length;
      kopf.box.checked = n === raeume.length;
      kopf.box.indeterminate = n > 0 && n < raeume.length;
      $('erstellen').disabled = !$('auswahlraeume').querySelector('.raum input:checked');
    };
    kopf.box.onchange = () => { raeume.forEach(r => { r.box.checked = kopf.box.checked; }); pruefen(); };
    raeume.forEach(r => { r.box.onchange = pruefen; });
    return { p, kopf, raeume };
  });
  // Jedes Mal so angehakt, wie in den Einstellungen vorgegeben
  for (const [id, an] of Object.entries(vorgaben().pdf)) $(id).checked = an;
  $('auswahlraeume').replaceChildren(...gruppen.flatMap(g => [g.kopf.zeile, ...g.raeume.map(r => r.zeile)]));
  $('erstellen').disabled = false;
  const d = $('auswahl');
  d.returnValue = '';
  d.showModal();
  d.addEventListener('close', () => {
    if (d.returnValue !== 'ja') return;
    const auswahl = gruppen.map(g => ({ p: g.p, raeume: g.p.raeume.filter((_, i) => g.raeume[i].box.checked) })).filter(a => a.raeume.length);
    if (auswahl.length) pdfLaden(auswahl, { tabellen: $('mitTabellen').checked, notizen: $('mitNotizen').checked, elektro: $('mitElektro').checked, bemassung: $('mitBemassung').checked, waende: $('mitWaende').checked, mitFotos: $('mitFotos').checked && $('mitWaende').checked, deckblatt: $('mitDeckblatt').checked, stueckliste: $('mitStueckliste').checked });
  }, { once: true });
}

async function pdfLaden(auswahl, { mitFotos, ...inhalt }) {
  const { p, raeume } = auswahl[0];
  const titel = auswahl.length > 1 ? 'Projekte' : raeume.length === 1 && p.raeume.length > 1 ? `${p.name} ${raeume[0].name}` : p.name;
  // Umlaute umschreiben, sonst geht der Dateiname beim Herunterladen verloren
  const sauber = titel.replace(/[äöüÄÖÜß]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' })[c])
    .replace(/[^A-Za-z0-9 _-]/g, '-');
  const name = `Aufmass ${sauber} ${new Date().toISOString().slice(0, 10)}.pdf`;
  const ids = [...new Set([
    ...(mitFotos ? fotoIds(auswahl.map(a => ({ raeume: a.raeume }))) : []),
    ...(inhalt.deckblatt ? fotoIds(auswahl.map(a => ({ deckblatt: a.p.deckblatt ?? standardDeckblatt(a.p), raeume: [] }))) : []),
  ])];
  const fotos = await fotosSammeln(ids).catch(() => ({}));
  pdfAufbauen(auswahl, { ...inhalt, fotos }).save(name);
  const fehlen = ids.length - Object.keys(fotos).length;
  toast(`„${name}“ liegt in deinen Downloads.` + (fehlen ? ` ${fehlen} Foto(s) fehlen auf diesem Gerät.` : ''));
}

// ---- Start ----
$('entfernen').onclick = raumLoeschen;
$('neuziehen').onclick = wandNeuZeichnen;
$('winkel').onclick = () => {
  mitWinkeln = !mitWinkeln;
  localStorage.setItem('aufmass-winkel', mitWinkeln ? '1' : '0');
  zeigen();
};
$('verbinden').onclick = zeigeVerbindung;
$('suchen').onclick = () => verbinden(false);
$('alle').onclick = () => verbinden(true);
$('trennen').onclick = () => geraet?.gatt.disconnect();
$('kopieren').onclick = () => navigator.clipboard.writeText($('log').textContent);
speichern();
history.replaceState(ansicht, '');
zeigen();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
