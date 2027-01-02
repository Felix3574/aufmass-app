// Kurzer Ton, wenn ein Messwert vom Laser eingetragen wurde; gilt nur auf diesem Gerät
'use strict';

const S_TON = 'aufmass-ton';
// Je Ton: [Frequenz in Hz, Beginn und Dauer in Sekunden]
const TOENE = {
  aus: { name: 'Aus', folge: [] },
  piep: { name: 'Kurzer Piep', folge: [[1200, 0, 0.12]] },
  doppel: { name: 'Doppelpiep', folge: [[1200, 0, 0.08], [1200, 0.14, 0.08]] },
  gong: { name: 'Gong', folge: [[660, 0, 0.45], [880, 0.12, 0.5]] },
};

const tonWahl = () => { const w = localStorage.getItem(S_TON); return Object.hasOwn(TOENE, w) ? w : 'piep'; };

// Der Browser erlaubt Töne erst nach einem Antippen; der Messwert selbst zählt nicht als eines
let tonKontext;
function tonBereit() {
  const Kontext = window.AudioContext ?? window.webkitAudioContext;
  if (!Kontext) return null;
  tonKontext ??= new Kontext();
  if (tonKontext.state === 'suspended') tonKontext.resume().catch(() => {});
  return tonKontext;
}
document.addEventListener('pointerdown', () => { if (tonWahl() !== 'aus') tonBereit(); });

function spieleTon(art = tonWahl()) {
  const folge = TOENE[art].folge, k = folge.length && tonBereit();
  if (!k) return;
  for (const [hz, ab, dauer] of folge) {
    const t = k.currentTime + ab, quelle = k.createOscillator(), laut = k.createGain();
    quelle.frequency.value = hz;
    // Weich ein- und ausblenden, sonst knackt es
    laut.gain.setValueAtTime(0.0001, t);
    laut.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
    laut.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
    quelle.connect(laut).connect(k.destination);
    quelle.start(t);
    quelle.stop(t + dauer + 0.02);
  }
}

function tonSeite() {
  const hinweis = neu('p', { className: 'hinweis', textContent: 'Erklingt, wenn ein Messwert vom Laser eingetragen wurde. Beim Antippen hörst du die Probe. Die Lautstärke stellst du am Gerät ein (Medien).' });
  return [gruppe('Ton beim Übertragen',
    umschalter('Tonart', Object.entries(TOENE).map(([id, t]) => [id, t.name]), tonWahl(), id => {
      try { localStorage.setItem(S_TON, id); } catch { /* gilt dann nicht */ }
      spieleTon(id);
    }),
    hinweis)];
}
