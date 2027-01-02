// Einstellungen zum Design, gelten nur auf diesem Gerät. Läuft im head, damit nichts hell aufblitzt.
'use strict';

const EINSTELLUNGEN = 'aufmass-einstellungen';
// Weiße Schrift muss auf jeder Farbe gut lesbar sein; kein Rot, das steht für Maße und Löschen
const WAHL = {
  darstellung: { geraet: 'Wie das Gerät', hell: 'Hell', dunkel: 'Dunkel' },
  farbe: { blaugrau: 'Blaugrau', blau: 'Blau', gruen: 'Grün', violett: 'Violett', braun: 'Braun', petrol: 'Petrol', beere: 'Beere', anthrazit: 'Anthrazit' },
  schrift: { normal: 'Normal', gross: 'Groß', sehrgross: 'Sehr groß' },
  raster: { punkte: 'Punkte', karo: 'Karo', millimeter: 'Millimeter', linien: 'Linien', ohne: 'Ohne' },
  waende: { normal: 'Normal', fein: 'Fein', kraeftig: 'Kräftig' },
  masse: { normal: 'Normal', gross: 'Groß' },
  ecken: { rund: 'Rund', eckig: 'Eckig' },
};
const FARBTON = { blaugrau: '#2b3a4d', blau: '#1d4f8c', gruen: '#22603f', violett: '#55407a', braun: '#6b4a2b', petrol: '#14606b', beere: '#8a2f5c', anthrazit: '#333a40' };
const WANDFAKTOR = { normal: 1, fein: 0.6, kraeftig: 1.5 };
const MASSFAKTOR = { normal: 1, gross: 1.25 };
// Nur für die Zeichnung am Bildschirm; PDF und Vorschaubilder bleiben unverändert
const zeichenStil = () => ({ wandfaktor: WANDFAKTOR[einstellung.waende], massfaktor: MASSFAKTOR[einstellung.masse] });

let einstellung = {};
try { einstellung = JSON.parse(localStorage.getItem(EINSTELLUNGEN)) ?? {}; } catch { /* Voreinstellung */ }
// Fehlende oder unbekannte Werte: der erste Eintrag ist die Voreinstellung
einstellung = Object.fromEntries(Object.entries(WAHL).map(([art, werte]) =>
  [art, typeof einstellung[art] === 'string' && Object.hasOwn(werte, einstellung[art]) ? einstellung[art] : Object.keys(werte)[0]]));

const geraetDunkel = matchMedia('(prefers-color-scheme: dark)');
function anwenden() {
  const { darstellung, farbe, schrift, raster, ecken } = einstellung, wurzel = document.documentElement;
  wurzel.dataset.thema = darstellung === 'dunkel' || (darstellung === 'geraet' && geraetDunkel.matches) ? 'dunkel' : 'hell';
  wurzel.style.setProperty('--haupt', FARBTON[farbe]);
  if (schrift === 'normal') delete wurzel.dataset.schrift;
  else wurzel.dataset.schrift = schrift;
  wurzel.dataset.raster = raster;
  wurzel.dataset.ecken = ecken;
  document.querySelector('meta[name=theme-color]').content = FARBTON[farbe];
}
anwenden();
geraetDunkel.addEventListener('change', anwenden);

// Beispielraum, damit man sieht, was Hintergrund, Wandstärke und Maßzahlen bewirken
const BEISPIEL = { punkte: [[0, 0], [4, 0], [4, 1.5], [2.5, 1.5], [2.5, 2.5], [0, 2.5]], masse: [4, 1.5, 1.5, 1, 2.5, 2.5], h: 2.5, oeffnungen: [], elemente: [], wandnotizen: [], marken: [] };
function zeigeVorschau() {
  const svg = document.querySelector('#evorschau svg');
  const breite = svg.clientWidth, hoehe = svg.clientHeight;
  if (breite && hoehe) grundriss(svg, BEISPIEL, { breite, hoehe, ...zeichenStil() });
}

function speichereEinstellung() {
  anwenden();
  try { localStorage.setItem(EINSTELLUNGEN, JSON.stringify(einstellung)); } catch { /* gilt dann nur bis zum Schließen */ }
  zeigeVorschau();
}

function zeigeEinstellungen() {
  const dialog = document.getElementById('einstellungen');
  dialog.showModal();
  zeigeReiter('design');
  dialog.scrollTop = 0;
  dialog.querySelector(':checked').focus({ preventScroll: true });
}

addEventListener('DOMContentLoaded', () => {
  for (const feld of document.querySelectorAll('#einstellungen fieldset[data-art]')) {
    const art = feld.dataset.art, wahl = feld.querySelector('div');
    for (const [wert, name] of Object.entries(WAHL[art])) {
      const knopf = Object.assign(document.createElement('input'), { type: 'radio', name: art, value: wert, checked: einstellung[art] === wert });
      knopf.onchange = () => { einstellung[art] = wert; speichereEinstellung(); };
      const label = document.createElement('label');
      label.append(knopf);
      if (art === 'farbe') label.append(Object.assign(document.createElement('i'), { style: `background: ${FARBTON[wert]}` }));
      if (art === 'raster') label.append(Object.assign(document.createElement('i'), { className: 'muster m-' + wert }));
      label.append(Object.assign(document.createElement('span'), { textContent: name }));
      wahl.append(label);
    }
  }
  document.getElementById('estandard').onclick = () => {
    for (const [art, werte] of Object.entries(WAHL)) {
      einstellung[art] = Object.keys(werte)[0];
      document.querySelector(`#einstellungen input[name=${art}][value=${einstellung[art]}]`).checked = true;
    }
    speichereEinstellung();
  };
});
