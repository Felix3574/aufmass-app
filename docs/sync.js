// Abgleich zwischen Geräten über den App-Ordner in Google Drive
'use strict';

// Die Client-ID ist öffentlich; Google lässt sie nur von den eingetragenen Adressen aus zu
const CLIENT_ID = '230953226124-4l7uojnqqef6qhar60tjg20ob6b5cdln.apps.googleusercontent.com';
const BEREICH = 'https://www.googleapis.com/auth/drive.appdata';   // nur der eigene App-Ordner
const DATEI = 'aufmass.json';
const S_AN = 'aufmass-drive', S_TOKEN = 'aufmass-token', S_BASIS = 'aufmass-basis', S_ZEIT = 'aufmass-abgeglichen', S_GESENDET = 'aufmass-gesendet';

let laeuft = false, nochmal = false, offen = false, syncUhr, syncFehler = '';

const aktiv = () => localStorage.getItem(S_AN) === '1';
function gueltigerToken() {
  try {
    const t = JSON.parse(localStorage.getItem(S_TOKEN));
    return t && t.bis > Date.now() + 60000 ? t.wert : null;
  } catch { return null; }
}

// Öffnet bei Bedarf das Google-Fenster; muss dann direkt aus einem Tipp heraus aufgerufen werden
function anmelden() {
  return new Promise((fertig, fehler) => {
    if (!window.google?.accounts) return fehler(new Error('Google ist nicht erreichbar. Besteht eine Internetverbindung?'));
    google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: BEREICH,
      callback: a => {
        if (!a.access_token || !google.accounts.oauth2.hasGrantedAllScopes(a, BEREICH)) return fehler(new Error('Der Zugriff auf Drive wurde nicht erlaubt.'));
        localStorage.setItem(S_TOKEN, JSON.stringify({ wert: a.access_token, bis: Date.now() + a.expires_in * 1000 }));
        fertig(a.access_token);
      },
      error_callback: () => fehler(new Error('Anmeldung abgebrochen.')),
    }).requestAccessToken({ prompt: '' });
  });
}

async function drive(token, adresse, optionen = {}) {
  const antwort = await fetch('https://www.googleapis.com/' + adresse, { ...optionen, cache: 'no-store', headers: { ...optionen.headers, Authorization: 'Bearer ' + token } });
  if (antwort.status === 401) { localStorage.removeItem(S_TOKEN); throw new Error('Bitte noch einmal anmelden.'); }
  if (!antwort.ok) throw new Error(`Google Drive meldet Fehler ${antwort.status}.`);
  return antwort;
}

/* Vergleich mit dem Stand beim letzten Abgleich (basis):
   nur eine Seite geändert → diese gilt; beide geändert → zusammenführen (zusammen.js).
   Nur wenn dieselbe Stelle verschieden geändert wurde: Drive gilt, der eigene Stand bleibt als Kopie. */
function zusammenfuehren(hier, dort, basis) {
  const text = p => p ? fest(p) : null;
  const ids = [...new Set([...hier, ...dort].map(p => p.id))];
  return ids.flatMap(id => {
    const h_ = hier.find(p => p.id === id), d = dort.find(p => p.id === id);
    const stand = basis[id] ? JSON.parse(basis[id]) : null, alt = text(stand);
    if (text(h_) === text(d)) return [h_];
    if (text(h_) === alt) return d ? [d] : [];        // hier unverändert
    if (text(d) === alt) return h_ ? [h_] : [];       // in Drive unverändert
    if (!h_) return [d];                              // gelöscht gegen geändert: behalten
    if (!d) return [h_];
    const beides = stand && projektZusammen(h_, d, stand);
    if (beides) return [beides];
    const geraet = /Android|iPhone/.test(navigator.userAgent) ? 'Handy' : 'PC';
    return [d, { ...h_, id: neueId(), name: `${h_.name} (Stand vom ${geraet})` }];
  });
}

// Jedes Foto ist eine eigene Datei im App-Ordner, damit nicht bei jeder Änderung alle übertragen werden
async function fotosAbgleichen(token, projekte) {
  const ids = fotoIds(projekte);
  if (!ids.length) return;
  const dort = new Map();
  let seite = '';
  do {
    const q = new URLSearchParams({ spaces: 'appDataFolder', q: "name contains 'foto-'", fields: 'nextPageToken,files(id,name)', pageSize: '1000' });
    if (seite) q.set('pageToken', seite);
    const antwort = await (await drive(token, 'drive/v3/files?' + q)).json();
    for (const f of antwort.files) dort.set(f.name, f.id);
    seite = antwort.nextPageToken;
  } while (seite);
  let geholt = false;
  for (const id of ids) {
    const name = 'foto-' + id, hier = await fotoLaden(id);
    if (hier && !dort.has(name)) {
      await driveAnlegen(token, name, 'text/plain', hier);
    } else if (!hier && dort.has(name)) {
      const bild = await (await drive(token, `drive/v3/files/${dort.get(name)}?alt=media`)).text();
      if (istFoto(bild)) { await fotoAblegen(id, bild); geholt = true; }
    }
  }
  if (geholt && ansicht.seite === 'wand' && !$('foto').open && !spur) zeigen();
}

async function driveAnlegen(token, name, art, inhalt) {
  const trenner = 'aufmass' + Date.now();
  const teil = (typ, daten_) => `--${trenner}\r\nContent-Type: ${typ}; charset=UTF-8\r\n\r\n${daten_}\r\n`;
  await drive(token, 'upload/drive/v3/files?uploadType=multipart', {
    method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + trenner },
    body: teil('application/json', JSON.stringify({ name, parents: ['appDataFolder'] })) + teil(art, inhalt) + `--${trenner}--`,
  });
}

// leise: regelmäßiges Nachschauen, ohne die Anzeige flackern zu lassen
async function abgleichen(token, leise = false) {
  if (laeuft) { if (!leise) nochmal = true; return; }
  laeuft = true; syncFehler = '';
  if (!leise) zeigeSync();
  try {
    const q = new URLSearchParams({ spaces: 'appDataFolder', q: `name='${DATEI}'`, fields: 'files(id)' });
    const { files } = await (await drive(token, 'drive/v3/files?' + q)).json();
    let dort = [];
    if (files.length) {
      const inhalt = await (await drive(token, `drive/v3/files/${files[0].id}?alt=media`)).json();
      if (inhalt.app !== 'aufmass') throw new Error('Die Datei in Drive ist beschädigt.');
      dort = inhalt.projekte;
      dort.forEach(p => p.raeume.forEach(anpassen));
    }
    // Nicht mitten in eine Eingabe hineinplatzen
    if (spur || $('dialog').open || ansicht.seite === 'zeichnen') { nochmal = true; return; }

    let basis = JSON.parse(localStorage.getItem(S_BASIS) || '{}');
    // Kam beim letzten Mal keine Antwort, obwohl Drive die Daten schon hatte, gilt das Gesendete als letzter Stand
    const gesendet = localStorage.getItem(S_GESENDET);
    if (gesendet && fest(JSON.parse(gesendet)) === fest(dort)) basis = Object.fromEntries(dort.map(p => [p.id, JSON.stringify(p)]));
    const ergebnis = zusammenfuehren(daten.projekte, dort, basis);
    uebernehmen(ergebnis);

    const inhalt = JSON.stringify({ app: 'aufmass', version: 1, projekte: ergebnis });
    const neueBasis = Object.fromEntries(ergebnis.map(p => [p.id, JSON.stringify(p)]));
    if (JSON.stringify(dort) !== JSON.stringify(ergebnis)) {
      localStorage.setItem(S_GESENDET, JSON.stringify(ergebnis));
      if (files.length) {
        await drive(token, `upload/drive/v3/files/${files[0].id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: inhalt });
      } else {
        await driveAnlegen(token, DATEI, 'application/json', inhalt);
      }
    }
    localStorage.setItem(S_BASIS, JSON.stringify(neueBasis));
    localStorage.removeItem(S_GESENDET);
    localStorage.setItem(S_ZEIT, new Date().toISOString());
    await fotosAbgleichen(token, ergebnis);
    offen = JSON.stringify(daten.projekte) !== JSON.stringify(ergebnis);
  } catch (e) {
    syncFehler = e.message;
  } finally {
    laeuft = false;
    zeigeSync();
    if (nochmal) { nochmal = false; planeAbgleich(); }
  }
}

// Ergebnis anzeigen, ohne das offene Projekt zu wechseln
function uebernehmen(projekte) {
  if (JSON.stringify(projekte) === JSON.stringify(daten.projekte)) return;
  const offen = projekt()?.id;
  daten.projekte = projekte;
  verlauf = [];   // „Rückgängig“ darf keinen alten Stand zurückholen
  localStorage.setItem(SPEICHER, JSON.stringify(daten));
  const p = daten.projekte.findIndex(x => x.id === offen);
  if (p >= 0) ansicht.p = p;
  else if (ansicht.seite !== 'projekte') ansicht.seite = 'projekte';
  ziel = null;
  zeigen();
}

// Nach Änderungen leise abgleichen, solange die Anmeldung noch gilt
function planeAbgleich(warte = 2000) {
  clearTimeout(syncUhr);
  if (!aktiv()) return;
  syncUhr = setTimeout(() => {
    const token = gueltigerToken();
    if (token) abgleichen(token);
    else zeigeSync();
  }, warte);
}

// Nach einer eigenen Änderung: merken, dass noch etwas hochzuladen ist
function geaendert() {
  if (!aktiv()) return;
  offen = true;
  zeigeSync();
  planeAbgleich();
}

// Solange die App zu sehen ist, regelmäßig nach Änderungen vom anderen Gerät schauen
function nachschauen() {
  const token = gueltigerToken();
  if (aktiv() && !document.hidden && navigator.onLine && token) abgleichen(token, true);
  else zeigeSync();
}
setInterval(nachschauen, 15000);

async function jetztAbgleichen() {
  try {
    const token = gueltigerToken() ?? await anmelden();
    localStorage.setItem(S_AN, '1');
    await abgleichen(token);
    if (!syncFehler) toast('Mit Google Drive abgeglichen.');
  } catch (e) {
    syncFehler = e.message;
    zeigeSync();
  }
}

function syncText() {
  if (laeuft) return 'Wird abgeglichen …';
  if (syncFehler) return syncFehler + ' Antippen zum Wiederholen.';
  if (!aktiv()) return 'Mit Google Drive verbinden';
  if (!gueltigerToken()) return 'Antippen, um mit Google Drive abzugleichen';
  const zeit = localStorage.getItem(S_ZEIT);
  return zeit ? `Mit Drive abgeglichen um ${new Date(zeit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr` : 'Jetzt abgleichen';
}

function zeigeSync() {
  const knopf = $('sync');
  if (knopf) knopf.textContent = '☁ ' + syncText();
  // Wolke in der Kopfzeile: grün = auf dem neuesten Stand, gelb = antippen oder noch unterwegs
  const wolke = $('wolke');
  wolke.hidden = !aktiv();
  wolke.className = offen || syncFehler || !gueltigerToken() ? 'gelb' : 'gruen';
  wolke.ariaLabel = wolke.title = syncText();
}

addEventListener('online', () => planeAbgleich(200));
addEventListener('focus', () => planeAbgleich(200));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return planeAbgleich(200);
  // Beim Weglegen sofort hochladen, was noch offen ist
  const token = gueltigerToken();
  if (offen && aktiv() && token) abgleichen(token);
});
$('wolke').onclick = jetztAbgleichen;
zeigeSync();
planeAbgleich(200);
