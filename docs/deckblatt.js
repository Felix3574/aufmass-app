// Deckblatt je Projekt: ausfüllen und ins PDF zeichnen
'use strict';

// Logo und Bearbeiter gelten als Vorschlag für das nächste Projekt
const S_DECKBLATT = 'aufmass-deckblatt';
function deckblattVorschlag() {
  try { return JSON.parse(localStorage.getItem(S_DECKBLATT)) ?? {}; } catch { return {}; }
}
// Schalter in der Projektliste; ohne eigene Wahl gilt: Ja, sobald ein Deckblatt gestaltet ist
const deckblattAn = p => p.deckblattAn ?? !!p.deckblatt;
const heute = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function standardDeckblatt(p) {
  const { logo = null, bearbeiter = '' } = deckblattVorschlag();
  return { titel: p.name, untertitel: '', datum: heute(), bearbeiter, bemerkung: '', logo, foto: null, raumliste: true };
}

async function zeigeDeckblatt() {
  const p = projekt(), d = $('deckblatt'), entwurf = { ...(p.deckblatt ?? standardDeckblatt(p)) };
  const felder = ['titel', 'untertitel', 'datum', 'bearbeiter', 'bemerkung'];
  for (const name of felder) $('d' + name).value = entwurf[name] ?? '';
  $('draumliste').checked = entwurf.raumliste;
  $('dfehler').textContent = '';

  for (const art of ['logo', 'foto']) {
    const feld = $('d' + art + 'wahl'), vorschau = $('d' + art + 'bild'), weg = $('d' + art + 'weg');
    const zeigeBild = async () => {
      const bild = entwurf[art] ? await fotoLaden(entwurf[art]).catch(() => null) : null;
      vorschau.hidden = !bild;
      if (bild) vorschau.src = bild;
      weg.hidden = !entwurf[art];
    };
    feld.onchange = async () => {
      const datei = feld.files[0];
      feld.value = '';
      if (!datei) return;
      try {
        const id = neueId();
        await fotoAblegen(id, await verkleinern(datei));
        entwurf[art] = id;
        await zeigeBild();
      } catch {
        $('dfehler').textContent = 'Das Bild konnte nicht gespeichert werden.';
      }
    };
    weg.onclick = () => { entwurf[art] = null; zeigeBild(); };
    await zeigeBild();
  }

  d.returnValue = '';
  d.showModal();
  d.addEventListener('close', () => {
    if (d.returnValue !== 'ja') return;
    for (const name of felder) entwurf[name] = $('d' + name).value.trim();
    entwurf.raumliste = $('draumliste').checked;
    // Nach dem Abgleich kann das Projekt ein neues Objekt sein
    const ziel_ = daten.projekte.find(x => x.id === p.id);
    if (!ziel_) return;
    merken();
    ziel_.deckblatt = entwurf;
    speichern();
    try { localStorage.setItem(S_DECKBLATT, JSON.stringify({ logo: entwurf.logo, bearbeiter: entwurf.bearbeiter })); } catch { /* nur der Vorschlag */ }
    navigator.storage?.persist?.();
    toast('Deckblatt gespeichert.');
    zeigen();
  }, { once: true });
}
