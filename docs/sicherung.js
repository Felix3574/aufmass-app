// Alle Projekte als Datei sichern und wieder einlesen
'use strict';

const SICHERUNG_STAND = 'aufmass-gesichert';

// Als Textdatei, weil Android nur solche Dateiarten teilen lässt
async function sicherungsDatei() {
  const fotos = await fotosSammeln(fotoIds(daten.projekte));
  const inhalt = JSON.stringify({ app: 'aufmass', version: 1, projekte: daten.projekte, fotos });
  return new File([inhalt], `Aufmass Sicherung ${new Date().toISOString().slice(0, 10)}.txt`, { type: 'text/plain' });
}

function gesichert() {
  localStorage.setItem(SICHERUNG_STAND, new Date().toISOString());
  zeigeStand();
}

function zeigeStand() {
  const stand = localStorage.getItem(SICHERUNG_STAND);
  $('sstand').textContent = stand ? `Zuletzt gesichert am ${new Date(stand).toLocaleDateString('de-DE')}.` : 'Noch nie gesichert.';
}

function zeigeSicherung() {
  zeigeStand();
  $('sicherung').showModal();
}

async function herunterladen() {
  const datei = await sicherungsDatei();
  const a = h('a', { href: URL.createObjectURL(datei), download: datei.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  gesichert();
  $('sstand').textContent = `„${datei.name}“ liegt in deinen Downloads.`;
}

$('steilen').onclick = async () => {
  const files = [await sicherungsDatei()];
  if (!navigator.canShare?.({ files })) return herunterladen();
  try {
    await navigator.share({ files });
    gesichert();
  } catch (e) {
    if (e.name !== 'AbortError') herunterladen();
  }
};
$('sladen').onclick = herunterladen;
$('slesen').onclick = () => $('sdatei').click();

// Gleiche Projekte werden ersetzt, neue ergänzt, nichts wird gelöscht
$('sdatei').onchange = async () => {
  const datei = $('sdatei').files[0];
  $('sdatei').value = '';
  if (!datei) return;
  let projekte, fotos;
  try {
    const inhalt = JSON.parse(await datei.text());
    if (inhalt.app !== 'aufmass') throw new Error();
    projekte = inhalt.projekte;
    fotos = Object.entries(inhalt.fotos ?? {}).filter(([, bild]) => istFoto(bild));
    // Jeder Raum muss sich berechnen lassen, sonst ist die Datei beschädigt
    projekte.forEach(p => { p.id ??= neueId(); p.raeume.forEach(r => kennzahlen(anpassen(r))); });
  } catch {
    $('sstand').textContent = 'Das ist keine gültige Sicherung. Bitte die Datei „Aufmass Sicherung …“ wählen.';
    return;
  }
  $('sicherung').close();
  const vorhanden = projekte.filter(p => daten.projekte.some(q => q.id === p.id)).length;
  const ok = await frage('Sicherung einlesen?', {
    text: `${projekte.length} Projekte in der Datei.` + (vorhanden ? ` ${vorhanden} davon gibt es schon; sie werden durch den Stand aus der Datei ersetzt.` : ''),
    ja: 'Einlesen',
  });
  if (!ok) return;
  try {
    for (const [id, bild] of fotos) await fotoAblegen(id, bild);
  } catch { toast('Die Fotos konnten nicht gespeichert werden.'); }
  merken();
  for (const p of projekte) {
    const i = daten.projekte.findIndex(q => q.id === p.id);
    if (i < 0) daten.projekte.push(p);
    else daten.projekte[i] = p;
  }
  speichern();
  zeigen();
  toast('Sicherung eingelesen.');
};
