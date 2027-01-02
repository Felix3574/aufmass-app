// Vorgaben zum Arbeiten (Reiter Elektro, Maße und PDF der Einstellungen); gelten nur auf diesem Gerät
'use strict';

const S_VORGABEN = 'aufmass-vorgaben';
const ARTEN = {
  steckdose: [['Netzwerk', 'LAN'], ['Antenne', 'TV'], ['Herd', 'HERD']],
  schalter: [['Aus', 'A'], ['Wechsel', 'W'], ['Serie', 'S'], ['Taster', 'T']],
  regler: [['Dimmer', 'DIM'], ['Thermostat', 'RT']],
};
const PDF_HAKEN = {
  mitDeckblatt: 'Deckblatt', mitTabellen: 'Maßtabellen', mitElektro: 'Elektro (Dosen, Schalter, Lampen, Melder)', mitWaende: 'Wandansichten',
  mitBemassung: 'Maße in den Wandzeichnungen', mitFotos: 'Fotos', mitNotizen: 'Notizen und Markierungen', mitStueckliste: 'Stückliste',
};

function vorgaben() {
  let g = {};
  try { g = JSON.parse(localStorage.getItem(S_VORGABEN)) ?? {}; } catch { /* Voreinstellung */ }
  const mass = (w, sonst) => Number.isFinite(w) && w >= 0 && w <= 20 ? w : sonst;
  return {
    hoehe: { steckdose: mass(g.hoehe?.steckdose, 0.3), schalter: mass(g.hoehe?.schalter, 1.05), regler: mass(g.hoehe?.regler, 1.05) },
    anzahl: [1, 2, 3, 4, 5].includes(g.anzahl) ? g.anzahl : 1,
    hoch: g.hoch === true,
    tuer: { b: mass(g.tuer?.b, 0.885), h: mass(g.tuer?.h, 2.01), br: 0 },
    fenster: { b: mass(g.fenster?.b, 1.2), h: mass(g.fenster?.h, 1.2), br: mass(g.fenster?.br, 0.9) },
    raumhoehe: mass(g.raumhoehe, null),
    eigene: Array.isArray(g.eigene) ? g.eigene.filter(a => ARTEN[a?.typ] && typeof a.name === 'string' && typeof a.kurz === 'string') : [],
    aus: Array.isArray(g.aus) ? g.aus : [],   // ausgeblendete Arten als „typ:Name“
    pdf: Object.fromEntries(Object.keys(PDF_HAKEN).map(k => [k, typeof g.pdf?.[k] === 'boolean' ? g.pdf[k] : k !== 'mitTabellen'])),
  };
}

function aendereVorgaben(aendern) {
  const v = vorgaben();
  aendern(v);
  try { localStorage.setItem(S_VORGABEN, JSON.stringify(v)); } catch { /* gilt dann nicht */ }
}

// Alle Arten eines Bauteils, mitgelieferte und eigene
function alleArten(typ, v = vorgaben()) {
  return [...ARTEN[typ].map(([name, kurz]) => ({ typ, name, kurz })), ...v.eigene.filter(a => a.typ === typ).map(a => ({ ...a, eigen: true }))];
}
// Die angehakten, wie sie in der Wandansicht zur Auswahl stehen
const aktiveArten = (typ, v = vorgaben()) => alleArten(typ, v).filter(a => !v.aus.includes(typ + ':' + a.name));

// ---- Oberfläche ----
const neu = (tag, eigenschaften = {}, ...kinder) => {
  const e = Object.assign(document.createElement(tag), eigenschaften);
  e.append(...kinder);
  return e;
};
const gruppe = (titel, ...kinder) => neu('section', {}, neu('h3', { textContent: titel }), ...kinder);
const alsText = (w, stellen) => w == null ? '' : w.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: stellen });

// Zeile mit Maß in Metern; leer ist nur erlaubt, wenn optional
function massZeile(name, wert, setze, { optional = false, nullErlaubt = false } = {}) {
  const eingabe = neu('input', { inputMode: 'decimal', autocomplete: 'off', value: alsText(wert, 3), placeholder: optional ? 'offen' : '' });
  eingabe.onchange = () => {
    const text = eingabe.value.trim().replace(',', '.'), zahl_ = Number(text);
    const gut = text === '' ? optional : zahl_ <= 20 && (zahl_ > 0 || (nullErlaubt && zahl_ === 0));
    if (gut) { wert = text === '' ? null : zahl_; aendereVorgaben(v => setze(v, wert)); }
    eingabe.value = alsText(wert, 3);
  };
  return neu('label', { className: 'vzeile' }, neu('span', { textContent: name }), eingabe, neu('i', { textContent: 'm' }));
}

function hakenZeile(text, an, setze) {
  const haken = neu('input', { type: 'checkbox', checked: an });
  haken.onchange = () => setze(haken.checked);
  return neu('label', { className: 'vzeile haekchen' }, haken, neu('span', { textContent: text }));
}

function umschalter(titel, werte, aktuell, setze) {
  const name = 'v-' + titel;
  const knoepfe = werte.map(([wert, text]) => {
    const knopf = neu('input', { type: 'radio', name, checked: wert === aktuell });
    knopf.onchange = () => setze(wert);
    return neu('label', {}, knopf, neu('span', { textContent: text }));
  });
  return neu('fieldset', { className: 'reihig' }, neu('legend', { textContent: titel }), neu('div', {}, ...knoepfe));
}

function elektroSeite() {
  const v = vorgaben();
  const hoehen = Object.entries(BAUTEILE).map(([typ, b]) => massZeile(b.name, v.hoehe[typ], (x, w) => { x.hoehe[typ] = w; }, { nullErlaubt: true }));
  const arten = Object.entries(BAUTEILE).map(([typ, b]) => neu('div', {}, neu('h4', { textContent: b.name }), ...alleArten(typ, v).map(a => {
    const zeile = hakenZeile(`${a.name} (${a.kurz})`, !v.aus.includes(typ + ':' + a.name), an => aendereVorgaben(x => {
      x.aus = x.aus.filter(s => s !== typ + ':' + a.name);
      if (!an) x.aus.push(typ + ':' + a.name);
    }));
    if (!a.eigen) return zeile;
    const weg = neu('button', { type: 'button', className: 'gefahr', textContent: 'Löschen', ariaLabel: `${a.name} löschen` });
    weg.onclick = () => {
      aendereVorgaben(x => { x.eigene = x.eigene.filter(e => !(e.typ === typ && e.name === a.name)); x.aus = x.aus.filter(s => s !== typ + ':' + a.name); });
      zeigeReiter('elektro');
    };
    return neu('div', { className: 'eigen' }, zeile, weg);
  })));

  // Eigene Art anlegen
  const wohin = neu('select', { ariaLabel: 'Gehört zu' }, ...Object.entries(BAUTEILE).map(([typ, b]) => neu('option', { value: typ, textContent: b.name })));
  const name = neu('input', { placeholder: 'Name, z. B. USB', maxLength: 24, autocomplete: 'off', ariaLabel: 'Name der Art' });
  const kurz = neu('input', { placeholder: 'Kürzel', maxLength: 5, autocomplete: 'off', ariaLabel: 'Kürzel' });
  const meldung = neu('p', { role: 'status' });
  const dazu = neu('button', { type: 'button', textContent: '+ Eigene Art' });
  dazu.onclick = () => {
    const n = name.value.trim(), k = (kurz.value.trim() || n.slice(0, 3)).toUpperCase(), typ = wohin.value;
    if (!n) { meldung.textContent = 'Bitte einen Namen eintragen.'; return; }
    if (n.toLowerCase() === 'normal' || alleArten(typ).some(a => a.name.toLowerCase() === n.toLowerCase())) { meldung.textContent = 'Diese Art gibt es dort schon.'; return; }
    aendereVorgaben(x => x.eigene.push({ typ, name: n, kurz: k }));
    zeigeReiter('elektro');
  };
  const formular = neu('div', { className: 'artneu' }, wohin, name, kurz, dazu, meldung);
  // Eingabetaste soll die Art anlegen, nicht den Dialog schließen
  for (const feld of [name, kurz]) feld.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); dazu.click(); } };

  return [
    gruppe('Standardhöhen', ...hoehen),
    gruppe('Neue Bauteile',
      umschalter('Anzahl', [1, 2, 3, 4, 5].map(n => [n, String(n)]), v.anzahl, n => aendereVorgaben(x => { x.anzahl = n; })),
      umschalter('Ausrichtung', [[false, 'Quer'], [true, 'Hoch']], v.hoch, h => aendereVorgaben(x => { x.hoch = h; }))),
    gruppe('Arten in der Wandansicht', ...arten, formular),
  ];
}

function massSeite() {
  const v = vorgaben();
  const feld = (art, schluessel, name, extra) => massZeile(name, v[art][schluessel], (x, w) => { x[art][schluessel] = w; }, extra);
  return [
    gruppe('Neue Tür', feld('tuer', 'b', 'Breite'), feld('tuer', 'h', 'Höhe')),
    gruppe('Neues Fenster', feld('fenster', 'b', 'Breite'), feld('fenster', 'h', 'Höhe'), feld('fenster', 'br', 'Brüstung', { nullErlaubt: true })),
    gruppe('Raum', massZeile('Übliche Raumhöhe', v.raumhoehe, (x, w) => { x.raumhoehe = w; }, { optional: true }),
      neu('p', { className: 'hinweis', textContent: 'Neue Räume bekommen diese Höhe als Vorgabe, bis du sie misst. Leer lassen: Höhe bleibt offen.' })),
  ];
}

function pdfSeite() {
  const v = vorgaben(), deck = deckblattVorschlag();
  const merkeDeck = aenderung => {
    try { localStorage.setItem(S_DECKBLATT, JSON.stringify({ ...deckblattVorschlag(), ...aenderung })); } catch { /* nur der Vorschlag */ }
  };
  const bearbeiter = neu('input', { autocomplete: 'off', value: deck.bearbeiter ?? '' });
  bearbeiter.onchange = () => merkeDeck({ bearbeiter: bearbeiter.value.trim() });

  const bild = neu('img', { alt: 'Logo', hidden: true });
  if (deck.logo) fotoLaden(deck.logo).then(b => { if (b) { bild.src = b; bild.hidden = false; } }).catch(() => {});
  const wahl = neu('input', { type: 'file', accept: 'image/*', hidden: true });
  const meldung = neu('p', { role: 'status' });
  wahl.onchange = async () => {
    if (!wahl.files[0]) return;
    try {
      const id = neueId();
      await fotoAblegen(id, await verkleinern(wahl.files[0]));
      merkeDeck({ logo: id });
      zeigeReiter('pdf');
    } catch {
      meldung.textContent = 'Das Bild konnte nicht gespeichert werden.';
    }
  };
  const weg = neu('button', { type: 'button', className: 'gefahr', textContent: 'Logo entfernen', hidden: !deck.logo });
  weg.onclick = () => { merkeDeck({ logo: null }); zeigeReiter('pdf'); };

  return [
    gruppe('Beim Export angehakt', ...Object.entries(PDF_HAKEN).map(([id, text]) => hakenZeile(text, v.pdf[id], an => aendereVorgaben(x => { x.pdf[id] = an; })))),
    gruppe('Deckblatt-Vorgabe', neu('label', { className: 'vzeile' }, neu('span', { textContent: 'Bearbeitet von' }), bearbeiter),
      bild, neu('label', { className: 'logowahl' }, 'Logo wählen', wahl), weg, meldung,
      neu('p', { className: 'hinweis', textContent: 'Gilt für neue Deckblätter. Schon gespeicherte bleiben, wie sie sind.' })),
  ];
}

const SEITEN = { elektro: elektroSeite, masse: massSeite, pdf: pdfSeite, ton: tonSeite };
function zeigeReiter(name) {
  for (const knopf of document.querySelectorAll('#ereiter button')) knopf.setAttribute('aria-selected', knopf.dataset.reiter === name);
  for (const seite of document.querySelectorAll('#einstellungen [data-seite]')) {
    seite.hidden = seite.dataset.seite !== name;
    if (!seite.hidden && SEITEN[name]) seite.replaceChildren(...SEITEN[name]());
  }
  if (name === 'design') zeigeVorschau();
}
for (const knopf of document.querySelectorAll('#ereiter button')) {
  knopf.onclick = () => { zeigeReiter(knopf.dataset.reiter); document.getElementById('einstellungen').scrollTop = 0; };
}
