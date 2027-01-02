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
  const decke = Object.entries(DECKE).map(([typ, d]) => [d.stueck, raeume.flatMap(r => r.decke ?? []).filter(t => t.typ === typ).length]).filter(z => z[1]);
  return {
    decke,
    einsaetze: [...einsaetze.values()].sort((a, b) => a.typ - b.typ || a.art.localeCompare(b.art, 'de')).map(e => [e.name, e.n]),
    rahmen: [...rahmen].sort((a, b) => a[0] - b[0]).map(([fach, n]) => [`${fach}-fach`, n]),
  };
}

// Nur die Abschnitte, in denen etwas steht
function teileDer(raeume) {
  const { einsaetze, rahmen, decke } = zaehle(raeume);
  return [['Einsätze', einsaetze], ['Rahmen', rahmen], ['Decke', decke]].filter(t => t[1].length);
}
const belegte = raeume => raeume.filter(r => r.elemente?.length || r.decke?.length);

// Die Liste als Text zum Weiterschicken
function stuecklisteText(projektName, raeume, jeRaum) {
  const block = liste => {
    return teileDer(liste).map(([titel, zeilen]) => [titel, ...zeilen.map(([name, n]) => `${n} × ${name}`)].join('\n')).join('\n\n');
  };
  const teile = jeRaum ? belegte(raeume).map(r => `— ${r.name} —\n${block([r])}`) : [block(raeume)];
  return [`Stückliste ${projektName}`, ...teile].join('\n\n');
}

let stueckJeRaum = false, materialReiter = 'elektro';
function zeigeStueckliste() {
  const { name, raeume } = projekt();
  const zeile = ([text, n]) => h('div', { className: 'szeile' }, h('span', { textContent: text }), h('b', { textContent: String(n) }));
  const karte = (titel, liste) => h('section', {}, ...(titel ? [h('h3', { textContent: titel })] : []),
    ...teileDer(liste).flatMap(([name, zeilen]) => [h('h4', { textContent: name }), ...zeilen.map(zeile)]));
  const belegt = belegte(raeume), farbe = materialReiter === 'farbe';
  for (const [id, reiter] of [['melektro', 'elektro'], ['mfarbe', 'farbe']]) {
    $(id).setAttribute('aria-pressed', String(materialReiter === reiter));
    $(id).onclick = () => { materialReiter = reiter; $('smeldung').textContent = ''; zeigeStueckliste(); };
  }
  $('sumfang').hidden = farbe;
  $('sinhalt').replaceChildren(...(farbe ? farbeSeite(raeume, zeigeStueckliste) : !belegt.length
    ? [h('p', { className: 'leer', textContent: 'Noch keine Steckdosen, Schalter, Lampen oder Melder in diesem Projekt.' })]
    : stueckJeRaum ? belegt.map(r => karte(r.name, [r])) : [karte('', raeume)]));
  $('sganz').setAttribute('aria-pressed', String(!stueckJeRaum));
  $('sraum').setAttribute('aria-pressed', String(stueckJeRaum));
  $('sganz').onclick = () => { stueckJeRaum = false; zeigeStueckliste(); };
  $('sraum').onclick = () => { stueckJeRaum = true; zeigeStueckliste(); };
  const bedarf = farbe && farbBedarf(raeume, farbWahl());
  $('listeteilen').disabled = farbe ? !(bedarf.wand.zeilen.length || (farbWahl().decke && bedarf.decke.zeilen.length)) : !belegt.length;
  $('listeteilen').onclick = async () => {
    const text = farbe ? farbeText(name, raeume) : stuecklisteText(name, raeume, stueckJeRaum);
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
  const { einsaetze, rahmen, decke } = zaehle(raeume);
  if (!einsaetze.length && !decke.length) return;
  pdf.seite('Stückliste', `${projektName}, ${datum}`);
  if (einsaetze.length) pdf.tabelle(['Einsatz', 'Anzahl'], einsaetze, [4, 1]);
  if (rahmen.length) pdf.tabelle(['Rahmen', 'Anzahl'], rahmen, [4, 1]);
  if (decke.length) pdf.tabelle(['Decke', 'Anzahl'], decke, [4, 1]);
  const jeRaum = r => { const z = zaehle([r]); return [...z.einsaetze, ...z.decke].map(([name, n], i) => [i ? '' : r.name, name, n]); };
  if (raeume.length > 1) pdf.tabelle(['Raum', 'Teil', 'Anzahl'], belegte(raeume).flatMap(jeRaum), [2, 3, 1]);
  if (einsaetze.length) pdf.text('Nebeneinander einzeln eingezeichnete Bauteile zählen jeweils mit eigenem Rahmen.');
}
