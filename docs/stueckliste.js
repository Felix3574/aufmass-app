// Stückliste: Einsätze und Rahmen eines Projekts zusammenzählen
'use strict';

// Ein 3-fach-Bauteil sind drei Einsätze in einem 3-fach-Rahmen
function zaehle(raeume) {
  const einsaetze = new Map(), rahmen = new Map();
  const reihenfolge = Object.keys(BAUTEILE);
  for (const el of raeume.flatMap(r => r.elemente ?? [])) {
    const name = BAUTEILE[el.typ].name + (el.art ? ` · ${el.art}` : '');
    const e = einsaetze.get(name) ?? { name, typ: reihenfolge.indexOf(el.typ), art: el.art ?? '', n: 0 };
    e.n += el.anzahl;
    einsaetze.set(name, e);
    rahmen.set(el.anzahl, (rahmen.get(el.anzahl) ?? 0) + 1);
  }
  return {
    einsaetze: [...einsaetze.values()].sort((a, b) => a.typ - b.typ || a.art.localeCompare(b.art, 'de')).map(e => [e.name, e.n]),
    rahmen: [...rahmen].sort((a, b) => a[0] - b[0]).map(([fach, n]) => [`${fach}-fach`, n]),
  };
}

// Die Liste als Text zum Weiterschicken
function stuecklisteText(projektName, raeume, jeRaum) {
  const block = liste => {
    const { einsaetze, rahmen } = zaehle(liste);
    return ['Einsätze', ...einsaetze.map(([name, n]) => `${n} × ${name}`), '', 'Rahmen', ...rahmen.map(([name, n]) => `${n} × ${name}`)].join('\n');
  };
  const teile = jeRaum ? raeume.filter(r => r.elemente?.length).map(r => `— ${r.name} —\n${block([r])}`) : [block(raeume)];
  return [`Stückliste ${projektName}`, ...teile].join('\n\n');
}

let stueckJeRaum = false;
function zeigeStueckliste() {
  const { name, raeume } = projekt();
  const zeile = ([text, n]) => h('div', { className: 'szeile' }, h('span', { textContent: text }), h('b', { textContent: String(n) }));
  const karte = (titel, liste) => {
    const { einsaetze, rahmen } = zaehle(liste);
    return h('section', {}, ...(titel ? [h('h3', { textContent: titel })] : []),
      h('h4', { textContent: 'Einsätze' }), ...einsaetze.map(zeile), h('h4', { textContent: 'Rahmen' }), ...rahmen.map(zeile));
  };
  const belegt = raeume.filter(r => r.elemente?.length);
  $('sinhalt').replaceChildren(...(!belegt.length
    ? [h('p', { className: 'leer', textContent: 'Noch keine Steckdosen, Schalter oder Regler in diesem Projekt.' })]
    : stueckJeRaum ? belegt.map(r => karte(r.name, [r])) : [karte('', raeume)]));
  $('sganz').setAttribute('aria-pressed', String(!stueckJeRaum));
  $('sraum').setAttribute('aria-pressed', String(stueckJeRaum));
  $('sganz').onclick = () => { stueckJeRaum = false; zeigeStueckliste(); };
  $('sraum').onclick = () => { stueckJeRaum = true; zeigeStueckliste(); };
  $('listeteilen').disabled = !belegt.length;
  $('listeteilen').onclick = async () => {
    const text = stuecklisteText(name, raeume, stueckJeRaum);
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      $('smeldung').textContent = 'Kopiert. Du kannst die Liste jetzt einfügen.';
    } catch {
      $('smeldung').textContent = 'Teilen und Kopieren geht in diesem Browser nicht.';
    }
  };
  const d = $('stueckliste');
  if (!d.open) {
    $('smeldung').textContent = '';
    d.showModal();
    d.scrollTop = 0;
  }
}

// Eigene PDF-Seite je Projekt, über die ausgewählten Räume
function stuecklistePdf(pdf, projektName, raeume, datum) {
  const { einsaetze, rahmen } = zaehle(raeume);
  if (!einsaetze.length) return;
  pdf.seite('Stückliste', `${projektName}, ${datum}`);
  pdf.tabelle(['Einsatz', 'Anzahl'], einsaetze, [4, 1]);
  pdf.tabelle(['Rahmen', 'Anzahl'], rahmen, [4, 1]);
  const belegt = raeume.filter(r => r.elemente?.length);
  if (raeume.length > 1) pdf.tabelle(['Raum', 'Einsatz', 'Anzahl'], belegt.flatMap(r => zaehle([r]).einsaetze.map(([name, n], i) => [i ? '' : r.name, name, n])), [2, 3, 1]);
  pdf.text('Nebeneinander einzeln eingezeichnete Bauteile zählen jeweils mit eigenem Rahmen.');
}
