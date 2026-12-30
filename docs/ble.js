// Bluetooth-Verbindung zum Bosch-Entfernungsmesser
'use strict';

// Die beiden bekannten Bosch-Varianten: [Dienst, Merkmal]
const VARIANTEN = [
  ['00005301-0000-0041-5253-534f46540000', '00004301-0000-0041-5253-534f46540000'],
  ['02a6c0d0-0451-4000-b000-fb3210111989', '02a6c0d1-0451-4000-b000-fb3210111989'],
];
const SYNC_AN = new Uint8Array([0xc0, 0x55, 0x02, 0x01, 0x00, 0x1a]);
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(' ');
function log(text) {
  $('log').textContent += new Date().toLocaleTimeString('de-DE') + '  ' + text + '\n';
}

// CRC-8, Polynom 0xA6, Startwert 0xAA
function crc8(bytes) {
  let c = 0xaa;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0xa6) & 0xff : (c << 1) & 0xff;
  }
  return c;
}

// Messwert-Telegramm: C0 55 10 <16 Datenbytes> <CRC>; Wert = float32 LE ab Byte 7, in Metern
function liesMeter(bytes) {
  if (bytes.length < 20 || bytes[0] !== 0xc0 || bytes[1] !== 0x55 || bytes[2] !== 0x10) return null;
  if (crc8(bytes.subarray(0, 19)) !== bytes[19]) { log('Prüfsumme falsch'); return null; }
  const meter = new DataView(bytes.buffer, bytes.byteOffset).getFloat32(7, true);
  return Number.isFinite(meter) && meter > 0 ? meter : null;
}

function empfangen(event) {
  const v = event.target.value;
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  log('Empfangen: ' + hex(bytes));
  const meter = liesMeter(bytes);
  if (meter !== null) neuerMesswert(meter);
}

async function findeMerkmal(server) {
  for (const [dienst, merkmal] of VARIANTEN) {
    try {
      const s = await server.getPrimaryService(dienst);
      const m = await s.getCharacteristic(merkmal);
      log('Dienst gefunden: ' + dienst);
      return m;
    } catch (e) {
      log('Nicht vorhanden: ' + dienst + ' (' + e.name + ')');
    }
  }
  return null;
}

let geraet;
async function verbinden(alleZeigen) {
  if (!navigator.bluetooth) {
    meldeStatus('aus', 'Dieser Browser kann kein Web-Bluetooth. Bitte Chrome auf Android nutzen.');
    return;
  }
  const dienste = VARIANTEN.map(v => v[0]);
  const optionen = alleZeigen
    ? { acceptAllDevices: true, optionalServices: dienste }
    : {
        filters: [...['Bosch', 'BOSCH', 'PLR', 'PLM', 'GLM'].map(namePrefix => ({ namePrefix })),
                  ...dienste.map(d => ({ services: [d] }))],
        optionalServices: dienste,
      };
  try {
    const gewaehlt = await navigator.bluetooth.requestDevice(optionen);
    if (geraet && geraet.gatt.connected) geraet.gatt.disconnect();
    geraet = gewaehlt;
    log('Gerät: ' + geraet.name);
    meldeStatus('sucht');
    geraet.addEventListener('gattserverdisconnected', getrennt);
    const merkmal = await findeMerkmal(await geraet.gatt.connect());
    if (!merkmal) {
      meldeStatus('aus', 'Unbekanntes Gerät. Bitte Protokoll kopieren und schicken.');
      return;
    }
    merkmal.addEventListener('characteristicvaluechanged', empfangen);
    await merkmal.startNotifications();
    await merkmal.writeValue(SYNC_AN);
    meldeStatus('an', 'Verbunden mit ' + geraet.name);
  } catch (e) {
    log('Fehler: ' + e.name + ': ' + e.message);
    meldeStatus('aus');
  }
}

function getrennt() {
  log('Verbindung getrennt');
  meldeStatus('aus');
}
