// Lampenauslässe und Rauchmelder im Grundriss.
// Gespeichert wird je Teil der Abstand zu zwei Wänden: ref = [{ wand, d, gemessen }, …],
// damit ein gemessenes Maß auch dann stimmt, wenn sich Wandlängen ändern.
'use strict';

const DECKE = { lampe: { name: 'Lampe', stueck: 'Lampenauslass' }, melder: { name: 'Rauchmelder', stueck: 'Rauchmelder' } };
const cm = v => Math.round(v * 100) / 100;

// Ecke a und Richtung ins Rauminnere n der Wand i
function wandLinie(g, i) {
  const a = g.punkte[i], b = g.punkte[(i + 1) % g.punkte.length];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, sinn = Math.sign(umlauf(g.punkte)) || 1;
  return { a, b, n: [-(b[1] - a[1]) / l * sinn, (b[0] - a[0]) / l * sinn] };
}
const wandAbstand = (g, i, q) => { const { a, n } = wandLinie(g, i); return (q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1]; };
const schraeg = (g, i, j) => { const m = wandLinie(g, i).n, n = wandLinie(g, j).n; return Math.abs(m[0] * n[1] - m[1] * n[0]); };

// Wo liegt das Teil? Schnittpunkt der beiden Parallelen zu den Bezugswänden
function deckenOrt(g, t) {
  const [e, f] = t.ref, A = wandLinie(g, e.wand), B = wandLinie(g, f.wand);
  const c = e.d + A.n[0] * A.a[0] + A.n[1] * A.a[1], k = f.d + B.n[0] * B.a[0] + B.n[1] * B.a[1];
  const det = A.n[0] * B.n[1] - A.n[1] * B.n[0];
  // Wurden die Wände durch Umformen gleichlaufend, zählt nur die erste
  if (Math.abs(det) < 0.05) return [(A.a[0] + A.b[0]) / 2 + A.n[0] * e.d, (A.a[1] + A.b[1]) / 2 + A.n[1] * e.d];
  return [(c * B.n[1] - A.n[1] * k) / det, (A.n[0] * k - c * B.n[0]) / det];
}

// Liegt q der Wand i gegenüber, sodass man dort mit dem Laser rechtwinklig messen kann?
function gegenueber(g, i, q) {
  const { a, b } = wandLinie(g, i), dx = b[0] - a[0], dy = b[1] - a[1];
  const t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy);
  return t >= 0 && t <= 1 && wandAbstand(g, i, q) >= 0;
}

// Bezugswände für eine Stelle: die nächste gegenüberliegende Wand und die nächste quer dazu
function deckenBezug(g, q) {
  const waende = g.punkte.map((_, i) => ({ i, passt: gegenueber(g, i, q), nah: abstandZu(q, wandLinie(g, i).a, wandLinie(g, i).b) }))
    .sort((x, y) => y.passt - x.passt || x.nah - y.nah);
  const erste = waende[0].i;
  const zweite = (waende.find(w => schraeg(g, erste, w.i) > 0.5) ?? waende.find(w => w.i !== erste)).i;
  // Zuerst die eher senkrechte Wand, also das Maß von der Seite
  return [erste, zweite].sort((i, j) => Math.abs(wandLinie(g, j).n[0]) - Math.abs(wandLinie(g, i).n[0]))
    .map(wand => ({ wand, d: cm(wandAbstand(g, wand, q)), gemessen: false }));
}

// Neue Stelle bei gleichen Bezugswänden (verschieben, Raummitte)
function deckeSetzen(g, t, q) {
  t.ref = t.ref.map(b => ({ wand: b.wand, d: cm(wandAbstand(g, b.wand, q)), gemessen: false }));
}

function raumMitte(g) {
  const p = g.punkte, f = umlauf(p);
  const summe = achse => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + (a[achse] + b[achse]) * (a[0] * b[1] - b[0] * a[1]); }, 0);
  return [summe(0) / (3 * f), summe(1) / (3 * f)];
}

// ---- Zeichnen (auf dem Bildschirm und im PDF) ----
function deckeZeichnen(svg, raum, g, { u, massfaktor, ziel, masse }) {
  (raum.decke ?? []).forEach((t, k) => {
    const q = deckenOrt(g, t), gewaehlt = ziel?.art === 'decke' && ziel.k === k, wahl = gewaehlt ? ' wahl' : '';
    if (gewaehlt || masse) t.ref.forEach(b => {
      const { n } = wandLinie(g, b.wand), d = wandAbstand(g, b.wand, q);
      const fuss = [q[0] - n[0] * d, q[1] - n[1] * d];
      let winkel = Math.atan2(n[1], n[0]) * 180 / Math.PI;
      if (winkel >= 90) winkel -= 180;
      if (winkel < -90) winkel += 180;
      svg.append(strecke(fuss, q, 'mass hilfe' + wahl, u));
      const x = (fuss[0] + q[0]) / 2 + (Math.abs(n[0]) < 0.5 ? 12 * u : 0), y = (fuss[1] + q[1]) / 2 - (Math.abs(n[0]) < 0.5 ? 0 : 9 * u);
      svg.append(element('text', { x, y, class: (b.gemessen ? '' : 'grau') + wahl, 'font-size': 12 * massfaktor * u, transform: `rotate(${winkel} ${x} ${y})` }, zahl(Math.abs(d))));
    });
    const r = (gewaehlt ? 13 : 10) * u;
    svg.append(element('circle', { cx: q[0], cy: q[1], r, class: 'decke' + wahl, 'stroke-width': 2 * u }));
    if (t.typ === 'lampe') {
      const s = r * 0.7;
      for (const v of [1, -1]) svg.append(strecke([q[0] - s, q[1] - s * v], [q[0] + s, q[1] + s * v], 'deckenzeichen' + wahl, 1.5 * u));
    } else svg.append(element('text', { x: q[0], y: q[1], class: wahl.trim(), 'font-size': 9 * u }, 'RM'));
    svg.append(element('text', { x: q[0], y: q[1] + r + 10 * u, class: wahl.trim(), 'font-size': 11 * massfaktor * u }, `${k + 1}${t.text ? ' ' + t.text : ''}`));
  });
}

// ---- Bedienen ----
function deckeNeu(typ) {
  merken();
  const r = raum(), g = loese(r), q = raumMitte(g);
  // Nicht genau auf ein vorhandenes Teil legen
  while (r.decke.some(t => { const o = deckenOrt(g, t); return Math.hypot(o[0] - q[0], o[1] - q[1]) < 0.25; })) q[0] += 0.4;
  r.decke.push({ typ, text: '', ref: deckenBezug(g, q) });
  ziel = { art: 'decke', k: r.decke.length - 1, feld: 0 };
  speichern();
  zeigen();
}

async function deckeText(k) {
  const r = raum(), t = r.decke[k];
  const text = await frage(`${DECKE[t.typ].name} ${k + 1} beschriften`, { wert: t.text });
  if (text !== null) { merken(); t.text = text.trim(); speichern(); }
  zeigen();
}

// Von einer anderen Wand messen; die Lage bleibt, das Maß gilt dann als ungemessen
function andereWand(t, feld) {
  const r = raum(), g = loese(r), q = deckenOrt(g, t), sonst = t.ref[1 - feld].wand, n = r.punkte.length;
  for (let s = 1; s < n; s++) {
    const wand = (t.ref[feld].wand + s) % n;
    if (schraeg(g, wand, sonst) < 0.5) continue;
    merken();
    t.ref[feld] = { wand, d: cm(wandAbstand(g, wand, q)), gemessen: false };
    speichern();
    return zeigen();
  }
  toast('Dafür gibt es keine andere passende Wand.');
}

function deckenPanel(kopf, wertTaste, taste) {
  const r = raum(), k = ziel.k, t = r.decke[k];
  const felder = t.ref.map((b, i) => h('button', {
    className: [ziel.feld === i ? 'aktiv' : '', b.gemessen ? '' : 'schaetz'].join(' '),
    onclick: () => { ziel = { ...ziel, feld: i }; zeigen(); },
  }, h('small', { textContent: 'Von Wand ' + buchstabe(b.wand) }), h('b', { textContent: zahl(b.d) })));
  return [
    kopf(`${DECKE[t.typ].name} ${k + 1}${t.text ? ' · ' + t.text : ''}`, 'Bis zur Mitte messen', wertTaste()),
    h('div', { className: 'reihe felder' }, ...felder),
    h('div', { className: 'reihe' },
      taste(t.text ? 'Text ändern' : '✎ Beschriften', () => deckeText(k)),
      taste('⇄ Andere Wand', () => andereWand(t, ziel.feld)),
      taste('Raummitte', () => { merken(); const g = loese(r); deckeSetzen(g, t, raumMitte(g)); speichern(); zeigen(); })),
    h('div', { className: 'reihe' },
      taste('Entfernen', () => { merken(); r.decke.splice(k, 1); ziel = null; speichern(); zeigen(); }, { className: 'gefahr' }),
      taste('Fertig', () => { waehleOffene(0); zeigen(); }, { className: 'haupt' })),
  ];
}
