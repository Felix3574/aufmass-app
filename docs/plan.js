// Geometrie und Zeichnen der Grundrisse
'use strict';

const zahl = (x, n = 2) => x.toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n });
const buchstabe = i => String.fromCharCode(65 + i % 26) + (i >= 26 ? Math.floor(i / 26) : '');
const umlauf = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);

// Die Winkel bleiben wie gezeichnet. Gemessene Wände bekommen ihr Maß, die übrigen
// Längen werden so angepasst, dass sich der Raum wieder schließt.
// festerMassstab: wenn die Punkte schon in Metern vorliegen
function loese(raum, festerMassstab) {
  const p = raum.punkte, n = p.length;
  const kanten = p.map((a, i) => {
    const b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { l, ux: (b[0] - a[0]) / l, uy: (b[1] - a[1]) / l, m: raum.masse[i] };
  });
  const gemessen = kanten.filter(k => k.m != null);
  const massstab = festerMassstab ?? (gemessen.length ? gemessen.reduce((s, k) => s + k.m / k.l, 0) / gemessen.length : 1);
  let sxx = 0, sxy = 0, syy = 0, rx = 0, ry = 0;
  for (const k of kanten) {
    k.ziel = k.m ?? k.l * massstab;
    k.g = k.m != null ? 1e-6 : 1;   // Nachgiebigkeit: gemessene Wände geben kaum nach
    sxx += k.g * k.ux * k.ux; sxy += k.g * k.ux * k.uy; syy += k.g * k.uy * k.uy;
    rx += k.ziel * k.ux; ry += k.ziel * k.uy;
  }
  const det = sxx * syy - sxy * sxy;
  const lx = (syy * rx - sxy * ry) / det, ly = (sxx * ry - sxy * rx) / det;
  let x = 0, y = 0, abweichung = 0, ungueltig = false;
  const punkte = [], laengen = [];
  for (const k of kanten) {
    punkte.push([x, y]);
    const L = k.ziel - k.g * (k.ux * lx + k.uy * ly);
    if (L <= 0) ungueltig = true;
    if (k.m != null) abweichung = Math.max(abweichung, Math.abs(L - k.m));
    laengen.push(L);
    x += L * k.ux; y += L * k.uy;
  }
  // Sind alle Längen durch die Messungen festgelegt?
  const offen = kanten.filter(k => k.m == null);
  const fest = offen.length < 2 ||
    (offen.length === 2 && Math.abs(offen[0].ux * offen[1].uy - offen[0].uy * offen[1].ux) > 0.01);
  const flaeche = Math.abs(umlauf(punkte)) / 2;
  const umfang = laengen.reduce((s, l) => s + l, 0);
  return { punkte, laengen, flaeche, umfang, abweichung, ungueltig, fest };
}

function kennzahlen(raum) {
  const g = loese(raum), ok = g.fest && !g.ungueltig;
  const abzug = raum.oeffnungen.reduce((s, o) => s + o.b * o.h, 0);
  return {
    ...g,
    boden: ok ? g.flaeche : null,
    wand: ok && raum.h ? Math.max(0, g.umfang * raum.h - abzug) : null,
    volumen: ok && raum.h ? g.flaeche * raum.h : null,
  };
}

// Lage einer Öffnung auf ihrer Wand (Meter)
function lage(raum, g, o) {
  const a = g.punkte[o.wand], b = g.punkte[(o.wand + 1) % g.punkte.length];
  const L = g.laengen[o.wand], ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  const breite = Math.min(o.b, L);
  // o.a ist der Abstand zur linken Ecke, bei von = 'r' zur rechten
  const links = o.a == null ? (L - breite) / 2 : o.von === 'r' ? L - breite - o.a : o.a;
  const ab = Math.max(0, Math.min(L - breite, links));
  const von = [a[0] + ux * ab, a[1] + uy * ab];
  return { von, bis: [von[0] + ux * breite, von[1] + uy * breite], ux, uy, breite, ab };
}

function rahmen(g) {
  const xs = g.punkte.map(p => p[0]), ys = g.punkte.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, b: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
const markenOrt = (g, m) => { const r = rahmen(g); return [r.x + m.x * r.b, r.y + m.y * r.h]; };

// Drehpunkt, Gegenseite und offenes Türblatt. "links" und "innen" von innen gesehen.
function tuerLage(raum, g, o) {
  const { von, bis, ux, uy, breite } = lage(raum, g, o);
  const dreh = o.anschlag === 'r' ? bis : von, ende = o.anschlag === 'r' ? von : bis;
  const richtung = (Math.sign(umlauf(g.punkte)) || 1) * (o.richtung === 'aussen' ? -1 : 1);
  const auf = [dreh[0] - uy * richtung * breite, dreh[1] + ux * richtung * breite];
  const bogen = (auf[0] - dreh[0]) * (ende[1] - dreh[1]) - (auf[1] - dreh[1]) * (ende[0] - dreh[0]) > 0 ? 1 : 0;
  return { dreh, ende, auf, bogen, breite };
}

function element(name, attribute, text) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attribute)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}

const strecke = (a, b, klasse, dicke) => element('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: klasse, 'stroke-width': dicke });

// Innenwinkel an jeder Ecke, mit kleinem Bogen
function winkelZeichnen(ziel, punkte, u, massfaktor = 1) {
  const n = punkte.length, sinn = Math.sign(umlauf(punkte)) || 1;
  punkte.forEach((e, i) => {
    const v = punkte[(i + n - 1) % n], w = punkte[(i + 1) % n];
    const zuV = Math.atan2(v[1] - e[1], v[0] - e[0]), zuW = Math.atan2(w[1] - e[1], w[0] - e[0]);
    // von der nächsten zur vorigen Wand, durch das Rauminnere
    const winkel = (((zuV - zuW) * sinn) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    const ort = (w2, r) => [e[0] + Math.cos(w2) * r * u, e[1] + Math.sin(w2) * r * u];
    ziel.append(element('path', { d: `M${ort(zuW, 16)} A${16 * u} ${16 * u} 0 ${winkel > Math.PI ? 1 : 0} ${sinn > 0 ? 1 : 0} ${ort(zuV, 16)}`, class: 'bogen', 'stroke-width': 1.5 * u }));
    const [x, y] = ort(zuW + sinn * winkel / 2, 32);
    ziel.append(element('text', { x, y, class: 'winkel', 'font-size': 12 * massfaktor * u }, Math.round(winkel * 180 / Math.PI) + '°'));
  });
}

// Zeichnet den Grundriss in ein Feld von breite × hoehe Bildpunkten.
// u = Meter je Bildpunkt, damit Schrift und Linien immer gleich groß erscheinen.
function grundriss(svg, raum, { breite, hoehe, ziel = null, klein = false, wandfaktor = 1, massfaktor = 1, zoom = null, deckenmasse = false }) {
  const g = loese(raum);
  // Nach außen öffnende Türen brauchen auch Platz
  const ecken = [...g.punkte, ...(raum.oeffnungen ?? []).filter(o => o.typ === 'tuer' && o.richtung === 'aussen').map(o => tuerLage(raum, g, o).auf)];
  const xs = ecken.map(p => p[0]), ys = ecken.map(p => p[1]);
  const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
  // Mit Türen oder Fenstern braucht es außen Platz für zwei Maßketten
  const rand = klein ? 4 : (raum.oeffnungen?.length ? 76 : 48) * massfaktor;
  // Beim Zoomen bleiben Schrift und Striche gleich groß, nur der Ausschnitt ändert sich
  const u = Math.max(bw / (breite - 2 * rand), bh / (hoehe - 2 * rand)) / (zoom?.k ?? 1);
  const mx = (Math.max(...xs) + Math.min(...xs)) / 2 + (zoom?.x ?? 0), my = (Math.max(...ys) + Math.min(...ys)) / 2 + (zoom?.y ?? 0);
  svg.setAttribute('viewBox', [mx - breite * u / 2, my - hoehe * u / 2, breite * u, hoehe * u].join(' '));
  svg.replaceChildren(element('polygon', { points: g.punkte.join(' '), class: 'boden' }));
  const sinn = Math.sign(umlauf(g.punkte)) || 1;

  g.punkte.forEach((a, i) => {
    const b = g.punkte[(i + 1) % g.punkte.length];
    const gewaehlt = ziel?.art === 'wand' && ziel.i === i;
    svg.append(strecke(a, b, gewaehlt ? 'wand wahl' : 'wand', (klein ? 2.5 : (gewaehlt ? 8 : 5) * wandfaktor) * u));
    if (klein) return;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (b[1] - a[1]) / l * sinn, ny = -(b[0] - a[0]) / l * sinn;   // nach außen
    const versetzt = (p, d) => [p[0] + nx * d * u, p[1] + ny * d * u];
    let winkel = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    if (winkel >= 90) winkel -= 180;
    if (winkel < -90) winkel += 180;
    const beschrifte = ([x, y], text, klasse, px) => svg.append(element('text', { x, y, class: klasse, 'font-size': px * massfaktor * u, transform: `rotate(${winkel} ${x} ${y})` }, text));
    const mitte = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    // Maßlinie außen mit Endstrichen; an Innenecken kürzen, damit sich nichts kreuzt
    const n = g.punkte.length;
    const innenecke = k => {
      const v = g.punkte[(k + n - 1) % n], e = g.punkte[k], w = g.punkte[(k + 1) % n];
      return ((e[0] - v[0]) * (w[1] - e[1]) - (e[1] - v[1]) * (w[0] - e[0])) * sinn < -1e-9;
    };
    const vorne = innenecke(i) ? 14 : 0, hinten = innenecke((i + 1) % n) ? 14 : 0;
    const laengs = (p, d) => [p[0] + (b[0] - a[0]) / l * d * u, p[1] + (b[1] - a[1]) / l * d * u];
    const masslinie = (von, bis, abstand) => {
      svg.append(strecke(versetzt(von, abstand), versetzt(bis, abstand), 'mass', u));
      for (const p of [von, bis]) svg.append(strecke(versetzt(p, abstand - 5), versetzt(p, abstand + 5), 'mass', u));
    };
    // Innen die Kette Abstand, Breite, Abstand; außen das Gesamtmaß der Wand
    const offen = (raum.oeffnungen ?? []).map((o, j) => ({ o, j })).filter(t => t.o.wand === i)
      .map(t => ({ ...t, ...lage(raum, g, t.o) })).sort((x, y) => x.ab - y.ab);
    const gesamt = offen.length ? 16 + 28 * massfaktor : 16;
    if (offen.length) {
      const L = g.laengen[i], stuecke = [];
      let bisher = 0;
      for (const { o, ab, breite: br } of offen) {
        if (ab - bisher > 0.005) stuecke.push({ von: bisher, bis: ab, gemessen: bisher === 0 && o.gemessen?.a && o.von !== 'r' });
        stuecke.push({ von: ab, bis: ab + br, gemessen: o.gemessen?.b });
        bisher = Math.max(bisher, ab + br);
      }
      const letzte = offen.at(-1).o;
      if (L - bisher > 0.005) stuecke.push({ von: bisher, bis: L, gemessen: letzte.gemessen?.a && letzte.von === 'r' });
      const punkt = m => [a[0] + (b[0] - a[0]) / l * m, a[1] + (b[1] - a[1]) / l * m];
      for (const t of stuecke) masslinie(punkt(t.von), punkt(t.bis), 16);
      // Kurze Stücke: Zahlen auseinanderschieben, in Leserichtung der Schrift
      const richtung = Math.cos(Math.atan2(b[1] - a[1], b[0] - a[0]) - winkel * Math.PI / 180) < 0 ? -1 : 1;
      const mitten = stuecke.map(t => richtung * (t.von + t.bis) / 2);
      const folge = mitten.map((_, k) => k).sort((x, y) => mitten[x] - mitten[y]);
      const orte = entzerrt(folge.map(k => mitten[k]), 44 * massfaktor * u);
      folge.forEach((k, nr) => beschrifte(versetzt(punkt(richtung * orte[nr]), 16 + 11 * massfaktor), zahl(stuecke[k].bis - stuecke[k].von) + ' m', stuecke[k].gemessen ? '' : 'grau', 12));
    }
    const von = laengs(a, vorne), bis = laengs(b, -hinten);
    masslinie(von, bis, gesamt);
    const gemessen = raum.masse[i] != null;
    const text = gemessen ? zahl(raum.masse[i]) + ' m' : g.fest ? `(${zahl(g.laengen[i])})` : '?';
    // An sehr kurzen Wänden würden sich die Zahlen überdecken; dort erst nach Antippen oder Zoomen
    if (l / u >= 44 || gewaehlt) beschrifte(versetzt(laengs(mitte, vorne - hinten), gesamt + 13 * massfaktor), text, (gemessen ? '' : 'grau') + (gewaehlt ? ' wahl' : ''), 14);
    beschrifte(versetzt(mitte, -13), buchstabe(i) + (raum.wandnotizen?.[i] ? ' ✎' : ''), gewaehlt ? 'wahl' : 'grau', 11);
  });

  raum.oeffnungen.forEach((o, j) => {
    const { von, bis, ux, uy } = lage(raum, g, o);
    const gewaehlt = ziel?.art === 'oeff' && ziel.j === j ? ' wahl' : '';
    const ix = -uy * sinn, iy = ux * sinn;   // nach innen
    svg.append(strecke(von, bis, 'luecke', (klein ? 3 : Math.max(9, 5 * wandfaktor + 2)) * u));
    if (o.typ === 'fenster') {
      for (const d of klein ? [0] : [-3, 3]) {
        svg.append(strecke([von[0] + ix * d * u, von[1] + iy * d * u], [bis[0] + ix * d * u, bis[1] + iy * d * u], 'fenster' + gewaehlt, (gewaehlt ? 3 : 1.5) * u));
      }
    } else {
      const t = tuerLage(raum, g, o);
      svg.append(element('path', { d: `M${t.dreh} L${t.auf} A${t.breite} ${t.breite} 0 0 ${t.bogen} ${t.ende}`, class: 'tuer' + gewaehlt, 'stroke-width': (gewaehlt ? 3 : 1.5) * u }));
    }
  });
  if (!klein) deckeZeichnen(svg, raum, g, { u, massfaktor, ziel, masse: deckenmasse });
  // Nummerierte Markierungen, Lage relativ zum Umriss
  if (!klein) (raum.marken ?? []).forEach((m, k) => {
    const [x, y] = markenOrt(g, m);
    const gewaehlt = ziel?.art === 'marke' && ziel.k === k;
    svg.append(element('circle', { cx: x, cy: y, r: (gewaehlt ? 13 : 10) * u, class: 'nadel' }));
    svg.append(element('text', { x, y, class: 'nadel', 'font-size': 12 * u }, k + 1));
  });
  return { g, u };
}
