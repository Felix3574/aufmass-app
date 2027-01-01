// Wandansicht: von innen auf die Wand, mit Steckdosen und Schaltern
'use strict';

const BAUTEILE = {
  steckdose: { name: 'Steckdose', y: 0.3 },
  schalter: { name: 'Schalter', y: 1.05 },
};
const RAHMEN = 0.08;   // Breite eines Einsatzes in Metern

// Mitte eines Bauteils, in Metern von der linken Ecke
const mitteX = (el, L) => el.von === 'r' ? L - el.x : el.x;

// Zeichengröße in Metern: am Bildschirm mindestens 16 Bildpunkte (im PDF maßstäblich), damit man das Zeichen erkennt, aber
// nur so groß, dass sich Nachbarn nicht berühren, die in echt Abstand haben
function zeichenGroesse(teile, L, u, mindest) {
  let s = Math.max(RAHMEN, mindest * u);
  teile.forEach((a, i) => teile.slice(i + 1).forEach(b => {
    const dx = Math.abs(mitteX(a, L) - mitteX(b, L)), dy = Math.abs(a.y - b.y);
    const platz = Math.max(2 * dx / (a.anzahl + b.anzahl), dy);
    s = Math.min(s, Math.max(RAHMEN, platz * 0.8));
  }));
  return s;
}

// Beschriftungen, die zu dicht stehen, auseinanderschieben (orte aufsteigend sortiert)
function entzerrt(orte, abstand) {
  const neu = [];
  for (const o of orte) neu.push(neu.length ? Math.max(o, neu[neu.length - 1] + abstand) : o);
  const schub = neu.reduce((s, n, i) => s + n - orte[i], 0) / (neu.length || 1);
  return neu.map(n => n - schub);
}

function wandansicht(svg, raum, w, { breite, hoehe, ziel = null, wandfaktor = 1, massfaktor = 1, bemassung = true, zoom = null, mindest = 16 }) {
  const g = loese(raum), L = g.laengen[w], H = raum.h ?? 2.5;
  const teile = raum.elemente.map((el, k) => ({ el, k })).filter(t => t.el.wand === w);
  // Bemaßung: unten je eine Zeile ab linker und ab rechter Ecke, links die Höhen ab Boden
  const ecken = bemassung ? ['l', 'r'].filter(von => teile.some(t => t.el.von === von)) : [];
  const zeile = 40 * massfaktor;
  // Über der Wand: Maßkette für Türen und Fenster
  const oeffnungen = raum.oeffnungen.filter(o => o.wand === w).map(o => ({ o, ...lage(raum, g, o) })).sort((a, b) => a.ab - b.ab);
  const kette = bemassung && oeffnungen.length > 0;
  const rand = 44, unten = rand + ecken.length * zeile, links = rand + (ecken.length ? 40 * massfaktor : 0), oben = rand + (kette ? 12 * massfaktor : 0);
  const ganz = Math.max(L / (breite - links - rand), H / (hoehe - oben - unten));
  // Beim Zoomen bleiben Schrift und Striche gleich groß, nur der Ausschnitt ändert sich
  const u = ganz / (zoom?.k ?? 1);
  const mx = L / 2 - (links - rand) * ganz / 2 + (zoom?.x ?? 0), my = H / 2 - (oben - unten) * ganz / 2 + (zoom?.y ?? 0);
  svg.setAttribute('viewBox', [mx - breite * u / 2, my - hoehe * u / 2, breite * u, hoehe * u].join(' '));
  const rechteck = (x, y, b, h, klasse, dicke) => svg.append(element('rect', { x, y, width: b, height: h, class: klasse, 'stroke-width': dicke * u }));
  const schrift = (x, y, text, klasse = '', px = 13, winkel = 0) => svg.append(element('text', { x, y, class: klasse, 'font-size': px * massfaktor * u, transform: `rotate(${winkel} ${x} ${y})` }, text));
  svg.replaceChildren();
  rechteck(0, 0, L, H, 'wandflaeche', 2);
  svg.append(strecke([-10 * u, H], [L + 10 * u, H], 'wand', 5 * wandfaktor * u));
  schrift(L / 2, H + (20 + ecken.length * zeile) * u, g.fest ? `${zahl(L)} m` : 'Wandlänge noch offen', g.fest ? '' : 'grau');
  schrift(-(18 + links - rand) * u, H / 2, raum.h ? `${zahl(H)} m` : 'Höhe offen', raum.h ? '' : 'grau', 13, -90);

  // Türen und Fenster dieser Wand
  for (const { o, ab, breite: b } of oeffnungen) {
    const h = Math.min(o.h, H - o.br);
    rechteck(ab, H - o.br - h, b, h, o.typ, 2);
    const cx = ab + b / 2, cy = H - o.br - h / 2;
    schrift(cx, cy - (bemassung ? 8 * massfaktor * u : 0), o.typ === 'tuer' ? 'Tür' : 'Fenster', 'grau', 12);
    if (bemassung) schrift(cx, cy + 8 * massfaktor * u, `H ${zahl(o.h)}`, o.gemessen.h ? '' : 'grau', 12);
    // Brüstung: vom Boden bis zur Unterkante
    if (bemassung && o.br > 0) {
      svg.append(strecke([cx, H], [cx, H - o.br], 'mass', u));
      for (const y of [H, H - o.br]) svg.append(strecke([cx - 4 * u, y], [cx + 4 * u, y], 'mass', u));
      schrift(cx + 22 * massfaktor * u, H - o.br / 2, zahl(o.br), o.gemessen.br ? '' : 'grau', 12);
    }
    // Türgriff sitzt gegenüber dem Band
    if (o.typ === 'tuer') svg.append(element('circle', { cx: o.anschlag === 'r' ? ab + 0.1 : ab + b - 0.1, cy: H - Math.min(1.05, h / 2), r: 3.5 * u, class: 'loch' }));
  }

  if (kette) oeffnungsKette();
  if (ecken.length) massketten();
  const s = zeichenGroesse(teile.map(t => t.el), L, u, mindest);

  teile.forEach(({ el, k }) => {
    const x = mitteX(el, L), y = H - el.y, halb = RAHMEN / 2;
    const gewaehlt = ziel?.art === 'elem' && ziel.k === k ? ' wahl' : '';
    if (gewaehlt) {
      // Maßketten zur Bezugsecke und zum Boden
      const rand = el.von === 'r' ? L : 0;
      svg.append(strecke([rand, y], [x, y], 'hilf', 1.5 * u), strecke([x, y], [x, H], 'hilf', 1.5 * u));
      if (!bemassung) {
        schrift((rand + x) / 2, y - 10 * u, zahl(el.x), el.gemessen.x ? 'wahl' : 'grau');
        schrift(x + 12 * u, (y + H) / 2, zahl(el.y), el.gemessen.y ? 'wahl' : 'grau', 13, -90);
      }
    }
    const links = x - el.anzahl * s / 2;
    for (let i = 0; i < el.anzahl; i++) {
      const cx = links + s * (i + 0.5);
      rechteck(cx - s / 2, y - s / 2, s, s, 'dose' + gewaehlt, gewaehlt ? 2.5 : mindest ? 1.5 : 0.7);
      if (el.typ === 'steckdose') {
        for (const d of [-0.16, 0.16]) svg.append(element('circle', { cx: cx + d * s, cy: y, r: s * 0.08, class: 'loch' }));
      } else {
        rechteck(cx - s * 0.22, y - s * 0.3, s * 0.44, s * 0.6, 'wippe', mindest ? 1.2 : 0.5);
      }
    }
    schrift(x, y - Math.max(halb, s / 2) - 9 * u - (gewaehlt && !bemassung ? 14 * u : 0), k + 1 + (el.notiz && mindest ? ' ✎' : ''), gewaehlt ? 'wahl' : 'grau', 11);
  });
  return { g, u, L, H };

  // Abstand, Breite, Abstand … von der linken bis zur rechten Ecke
  function oeffnungsKette() {
    const y = -10 * u, stuecke = [];
    let bisher = 0;
    for (const { o, ab, breite: b } of oeffnungen) {
      if (ab - bisher > 0.005) stuecke.push({ von: bisher, bis: ab, gemessen: bisher === 0 && o.gemessen.a });
      stuecke.push({ von: ab, bis: ab + b, gemessen: o.gemessen.b });
      bisher = Math.max(bisher, ab + b);
    }
    if (L - bisher > 0.005) stuecke.push({ von: bisher, bis: L, gemessen: false });
    svg.append(strecke([0, y], [L, y], 'mass', u));
    for (const x of new Set(stuecke.flatMap(s => [s.von, s.bis]))) svg.append(strecke([x, y - 4 * u], [x, y + 4 * u], 'mass', u));
    const orte = entzerrt(stuecke.map(s => (s.von + s.bis) / 2), 32 * massfaktor * u);
    stuecke.forEach((s, i) => schrift(orte[i], y - 10 * massfaktor * u, zahl(s.bis - s.von), s.gemessen ? '' : 'grau', 12));
  }

  // Jedes Maß steht einmal am Strich; gleiche Werte werden zusammengefasst
  function massketten() {
    const linie = (a, b, klasse = 'mass') => svg.append(strecke(a, b, klasse, u));
    const werte = (liste, feld) => {
      const m = new Map();
      for (const { el, k } of liste) {
        const wert = +el[feld].toFixed(2), alt = m.get(wert) ?? { wert, gemessen: false, wahl: false };
        alt.gemessen ||= el.gemessen[feld];
        alt.wahl ||= ziel?.art === 'elem' && ziel.k === k;
        m.set(wert, alt);
      }
      return [...m.values()];
    };
    const klasse = m => m.wahl ? 'wahl' : m.gemessen ? '' : 'grau';

    for (const { el } of teile) {
      const x = mitteX(el, L), y = H - el.y;
      linie([x, y], [x, H + (10 + ecken.indexOf(el.von) * zeile) * u], 'mass hilfe');
      linie([-16 * u, y], [x, y], 'mass hilfe');
    }

    ecken.forEach((von, i) => {
      const y = H + (10 + i * zeile) * u, start = von === 'r' ? L : 0;
      const liste = werte(teile.filter(t => t.el.von === von), 'x')
        .map(m => ({ ...m, ort: von === 'r' ? L - m.wert : m.wert })).sort((a, b) => a.ort - b.ort);
      linie([start, y], [von === 'r' ? liste[0].ort : liste[liste.length - 1].ort, y]);
      for (const x of [start, ...liste.map(m => m.ort)]) linie([x, y - 4 * u], [x, y + 4 * u]);
      const orte = entzerrt(liste.map(m => m.ort), 14 * massfaktor * u);
      liste.forEach((m, j) => schrift(orte[j], y + 20 * massfaktor * u, zahl(m.wert), klasse(m), 12, -90));
    });

    const x = -16 * u, hoehen = werte(teile, 'y').map(m => ({ ...m, ort: H - m.wert })).sort((a, b) => a.ort - b.ort);
    linie([x, H], [x, hoehen[0].ort]);
    for (const y of [H, ...hoehen.map(m => m.ort)]) linie([x - 4 * u, y], [x + 4 * u, y]);
    const orte = entzerrt(hoehen.map(m => m.ort), 14 * massfaktor * u);
    hoehen.forEach((m, j) => schrift(x - 20 * massfaktor * u, orte[j], zahl(m.wert), klasse(m), 12));
  }
}
