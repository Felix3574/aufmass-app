// Wandansicht: von innen auf die Wand, mit Steckdosen und Schaltern
'use strict';

const BAUTEILE = {
  steckdose: { name: 'Steckdose', y: 0.3 },
  schalter: { name: 'Schalter', y: 1.05 },
};
const RAHMEN = 0.08;   // Breite eines Einsatzes in Metern

// Mitte eines Bauteils, in Metern von der linken Ecke
const mitteX = (el, L) => el.von === 'r' ? L - el.x : el.x;

function wandansicht(svg, raum, w, { breite, hoehe, ziel = null, wandfaktor = 1, massfaktor = 1 }) {
  const g = loese(raum), L = g.laengen[w], H = raum.h ?? 2.5;
  const rand = 44;
  const u = Math.max(L / (breite - 2 * rand), H / (hoehe - 2 * rand));
  svg.setAttribute('viewBox', [L / 2 - breite * u / 2, H / 2 - hoehe * u / 2, breite * u, hoehe * u].join(' '));
  const rechteck = (x, y, b, h, klasse, dicke) => svg.append(element('rect', { x, y, width: b, height: h, class: klasse, 'stroke-width': dicke * u }));
  const schrift = (x, y, text, klasse = '', px = 13, winkel = 0) => svg.append(element('text', { x, y, class: klasse, 'font-size': px * massfaktor * u, transform: `rotate(${winkel} ${x} ${y})` }, text));
  svg.replaceChildren();
  rechteck(0, 0, L, H, 'wandflaeche', 2);
  svg.append(strecke([-10 * u, H], [L + 10 * u, H], 'wand', 5 * wandfaktor * u));
  schrift(L / 2, H + 20 * u, g.fest ? `${zahl(L)} m` : 'Wandlänge noch offen', g.fest ? '' : 'grau');
  schrift(-18 * u, H / 2, raum.h ? `${zahl(H)} m` : 'Höhe offen', raum.h ? '' : 'grau', 13, -90);

  // Türen und Fenster dieser Wand
  for (const o of raum.oeffnungen.filter(o => o.wand === w)) {
    const { ab, breite: b } = lage(raum, g, o);
    const h = Math.min(o.h, H - o.br);
    rechteck(ab, H - o.br - h, b, h, o.typ, 2);
    schrift(ab + b / 2, H - o.br - h / 2, o.typ === 'tuer' ? 'Tür' : 'Fenster', 'grau', 12);
    // Türgriff sitzt gegenüber dem Band
    if (o.typ === 'tuer') svg.append(element('circle', { cx: o.anschlag === 'r' ? ab + 0.1 : ab + b - 0.1, cy: H - Math.min(1.05, h / 2), r: 3.5 * u, class: 'loch' }));
  }

  raum.elemente.forEach((el, k) => {
    if (el.wand !== w) return;
    const x = mitteX(el, L), y = H - el.y, halb = RAHMEN / 2;
    const gewaehlt = ziel?.art === 'elem' && ziel.k === k ? ' wahl' : '';
    if (gewaehlt) {
      // Maßketten zur Bezugsecke und zum Boden
      const rand = el.von === 'r' ? L : 0;
      svg.append(strecke([rand, y], [x, y], 'hilf', 1.5 * u), strecke([x, y], [x, H], 'hilf', 1.5 * u));
      schrift((rand + x) / 2, y - 10 * u, zahl(el.x), el.gemessen.x ? 'wahl' : 'grau');
      schrift(x + 12 * u, (y + H) / 2, zahl(el.y), el.gemessen.y ? 'wahl' : 'grau', 13, -90);
    }
    // Mindestens 16 Bildpunkte groß, damit man das Zeichen erkennt
    const s = Math.max(RAHMEN, 16 * u), links = x - el.anzahl * s / 2;
    for (let i = 0; i < el.anzahl; i++) {
      const cx = links + s * (i + 0.5);
      rechteck(cx - s / 2, y - s / 2, s, s, 'dose' + gewaehlt, gewaehlt ? 2.5 : 1.5);
      if (el.typ === 'steckdose') {
        for (const d of [-0.16, 0.16]) svg.append(element('circle', { cx: cx + d * s, cy: y, r: s * 0.08, class: 'loch' }));
      } else {
        rechteck(cx - s * 0.22, y - s * 0.3, s * 0.44, s * 0.6, 'wippe', 1.2);
      }
    }
    schrift(x, y - Math.max(halb, s / 2) - 9 * u - (gewaehlt ? 14 * u : 0), k + 1, gewaehlt ? 'wahl' : 'grau', 11);
  });
  return { g, u, L, H };
}
