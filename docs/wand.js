// Wandansicht: von innen auf die Wand, mit Steckdosen und Schaltern
'use strict';

const BAUTEILE = {
  steckdose: { name: 'Steckdose', y: 0.3 },
  schalter: { name: 'Schalter', y: 1.05 },
  regler: { name: 'Regler', y: 1.05 },
};
const RAHMEN = 0.08;   // Breite eines Einsatzes in Metern

// Mitte eines Bauteils, in Metern von der linken Ecke
const mitteX = (el, L) => el.von === 'r' ? L - el.x : el.x;
// Einsätze nebeneinander (quer) oder übereinander (hoch)
const inBreite = el => el.hoch ? 1 : el.anzahl;
const inHoehe = el => el.hoch ? el.anzahl : 1;

// Zeichengröße in Metern: am Bildschirm mindestens 16 Bildpunkte (im PDF maßstäblich), damit man das Zeichen erkennt, aber
// nur so groß, dass sich Nachbarn nicht berühren, die in echt Abstand haben
function zeichenGroesse(teile, L, u, mindest) {
  let s = Math.max(RAHMEN, mindest * u);
  teile.forEach((a, i) => teile.slice(i + 1).forEach(b => {
    const dx = Math.abs(mitteX(a, L) - mitteX(b, L)), dy = Math.abs(a.y - b.y);
    const platz = Math.max(2 * dx / (inBreite(a) + inBreite(b)), 2 * dy / (inHoehe(a) + inHoehe(b)));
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
  // Türen und Fenster dieser Wand, von links nach rechts
  const oeffnungen = raum.oeffnungen.filter(o => o.wand === w).map(o => ({ o, ...lage(raum, g, o) })).sort((a, b) => a.ab - b.ab);
  // Rechts je eine Höhenkette für jede Kombination aus Brüstung und Höhe
  const spalten = bemassung ? [...new Map(oeffnungen.map(t => [`${t.o.br} ${t.o.h}`, t.o])).values()] : [];
  const rand = 44, unten = rand + ecken.length * zeile, links = rand + (ecken.length ? 40 * massfaktor : 0);
  const rechts = Math.max(rand, (24 + spalten.length * 30) * massfaktor);
  const ganz = Math.max(L / (breite - links - rechts), H / (hoehe - rand - unten));
  // Beim Zoomen bleiben Schrift und Striche gleich groß, nur der Ausschnitt ändert sich
  const u = ganz / (zoom?.k ?? 1);
  const mx = L / 2 - (links - rechts) * ganz / 2 + (zoom?.x ?? 0), my = H / 2 - (rand - unten) * ganz / 2 + (zoom?.y ?? 0);
  svg.setAttribute('viewBox', [mx - breite * u / 2, my - hoehe * u / 2, breite * u, hoehe * u].join(' '));
  const rechteck = (x, y, b, h, klasse, dicke) => svg.append(element('rect', { x, y, width: b, height: h, class: klasse, 'stroke-width': dicke * u }));
  const schrift = (x, y, text, klasse = '', px = 13, winkel = 0) => svg.append(element('text', { x, y, class: klasse, 'font-size': px * massfaktor * u, transform: `rotate(${winkel} ${x} ${y})` }, text));
  svg.replaceChildren();
  rechteck(0, 0, L, H, 'wandflaeche', 2);
  svg.append(strecke([-10 * u, H], [L + 10 * u, H], 'wand', 5 * wandfaktor * u));
  gesamtmasse();

  // Türen und Fenster dieser Wand
  for (const { o, ab, breite: b } of oeffnungen) {
    const h = Math.min(o.h, H - o.br);
    rechteck(ab, H - o.br - h, b, h, o.typ, 2);
    // Türgriff sitzt gegenüber dem Band
    if (o.typ === 'tuer') svg.append(element('circle', { cx: o.anschlag === 'r' ? ab + 0.1 : ab + b - 0.1, cy: H - Math.min(1.05, h / 2), r: 3.5 * u, class: 'loch' }));
  }

  if (bemassung && oeffnungen.length) oeffnungsketten();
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
    for (let i = 0; i < el.anzahl; i++) {
      const versatz = (i - (el.anzahl - 1) / 2) * s;
      const cx = el.hoch ? x : x + versatz, cy = el.hoch ? y + versatz : y;
      rechteck(cx - s / 2, cy - s / 2, s, s, 'dose' + gewaehlt, gewaehlt ? 2.5 : mindest ? 1.5 : 0.7);
      if (el.typ === 'steckdose') {
        for (const d of [-0.16, 0.16]) svg.append(element('circle', { cx: cx + (el.hoch ? 0 : d * s), cy: cy + (el.hoch ? d * s : 0), r: s * 0.08, class: 'loch' }));
      } else if (el.typ === 'regler') {
        // Drehknopf mit Zeiger
        svg.append(element('circle', { cx, cy, r: s * 0.3, class: 'drehknopf', 'stroke-width': (mindest ? 1.2 : 0.5) * u }),
          strecke([cx, cy], [cx + s * 0.21, cy - s * 0.21], 'wand zeiger', s * 0.08));
      } else {
        const [wb, wh] = el.hoch ? [0.6, 0.44] : [0.44, 0.6];
        rechteck(cx - s * wb / 2, cy - s * wh / 2, s * wb, s * wh, 'wippe', mindest ? 1.2 : 0.5);
      }
    }
    schrift(x, y - Math.max(halb, inHoehe(el) * s / 2) - 9 * u - (gewaehlt && !bemassung ? 14 * u : 0), k + 1 + (el.kurz ? ' ' + el.kurz : '') + (el.notiz && mindest ? ' ✎' : '') + (el.foto && mindest ? ' 📷' : ''), gewaehlt ? 'wahl' : 'grau', 11);
  });
  return { g, u, L, H };

  // Wandlänge unter der Wand, Wandhöhe links davon, jeweils ganz außen
  function gesamtmasse() {
    const y = H + (14 + ecken.length * zeile) * u, x = -(ecken.length ? 16 + 42 * massfaktor : 16) * u;
    svg.append(strecke([0, y], [L, y], 'mass', u), strecke([x, 0], [x, H], 'mass', u));
    for (const e of [0, L]) svg.append(strecke([e, y - 5 * u], [e, y + 5 * u], 'mass', u));
    for (const e of [0, H]) svg.append(strecke([x - 5 * u, e], [x + 5 * u, e], 'mass', u));
    schrift(L / 2, y + 13 * massfaktor * u, g.fest ? zahl(L) : 'Wandlänge noch offen', g.fest ? '' : 'grau');
    schrift(x - 11 * massfaktor * u, H / 2, raum.h ? zahl(H) : 'Höhe offen', raum.h && !raum.hSchaetz ? '' : 'grau', 13, -90);
  }

  // Eine Maßkette aus Stücken { von, bis, gemessen }, waagrecht über oder senkrecht neben der Wand
  function kette(stuecke, lage_, senkrecht) {
    const P = (m, quer) => senkrecht ? [quer, m] : [m, quer];
    for (const t of stuecke) svg.append(strecke(P(t.von, lage_), P(t.bis, lage_), 'mass', u));
    for (const m of new Set(stuecke.flatMap(t => [t.von, t.bis]))) svg.append(strecke(P(m, lage_ - 5 * u), P(m, lage_ + 5 * u), 'mass', u));
    const orte = entzerrt(stuecke.map(t => (t.von + t.bis) / 2), 30 * massfaktor * u);
    stuecke.forEach((t, i) => {
      const [x, y] = P(orte[i], lage_ + (senkrecht ? 11 : -11) * massfaktor * u);
      schrift(x, y, zahl(t.bis - t.von), t.gemessen ? '' : 'grau', 12, senkrecht ? -90 : 0);
    });
  }

  // Oben: Abstand, Breite, Abstand. Rechts: Sturz, Höhe, Brüstung
  function oeffnungsketten() {
    const stueck = (von, bis, gemessen) => ({ von, bis, gemessen: !!gemessen });
    const sinnvoll = liste => liste.filter(t => t.bis - t.von > 0.005);
    const oben = [];
    let bisher = 0;
    for (const { o, ab, breite: b } of oeffnungen) {
      oben.push(stueck(bisher, ab, bisher === 0 && o.gemessen.a && o.von !== 'r'), stueck(ab, ab + b, o.gemessen.b));
      bisher = Math.max(bisher, ab + b);
    }
    const letzte = oeffnungen.at(-1)?.o;
    oben.push(stueck(bisher, L, letzte?.gemessen.a && letzte.von === 'r'));
    kette(sinnvoll(oben), -14 * u, false);
    spalten.forEach((o, i) => {
      const unterkante = H - o.br, oberkante = unterkante - Math.min(o.h, unterkante);
      kette(sinnvoll([stueck(0, oberkante, false), stueck(oberkante, unterkante, o.gemessen.h), stueck(unterkante, H, o.gemessen.br)]),
        L + (14 + i * 30) * massfaktor * u, true);
    });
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
