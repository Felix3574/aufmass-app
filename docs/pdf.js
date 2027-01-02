// PDF-Datei selbst erzeugen und herunterladen (jsPDF)
'use strict';

const FARBEN = { tinte: [23, 32, 43], leise: [93, 105, 119], boden: [232, 237, 243], mass: [120, 135, 154], fenster: [43, 123, 201], haupt: [43, 58, 77], kante: [212, 218, 226], laser: [224, 48, 43] };

// Überträgt die Zeichnung aus grundriss() als Vektorgrafik an die Stelle x/y (mm)
function planInsPdf(doc, svg, x, y, breite) {
  const [vx, vy, vw] = svg.getAttribute('viewBox').split(' ').map(Number);
  const f = breite / vw;
  const P = (px, py) => [x + (px - vx) * f, y + (py - vy) * f];
  const zahlVon = (e, name) => Number(e.getAttribute(name));
  const linie = (punkte, farbe, dicke, zu = false) => {
    doc.setDrawColor(...farbe).setLineWidth(dicke * f);
    for (let i = 1; i < punkte.length; i++) doc.line(...P(...punkte[i - 1]), ...P(...punkte[i]));
    if (zu) doc.line(...P(...punkte[punkte.length - 1]), ...P(...punkte[0]));
  };
  for (const e of svg.children) {
    const klasse = e.getAttribute('class') ?? '';
    if (e.tagName === 'polygon') {
      const p = e.getAttribute('points').split(' ').map(s => P(...s.split(',').map(Number)));
      doc.setFillColor(...FARBEN.boden);
      doc.lines(p.slice(1).map((q, i) => [q[0] - p[i][0], q[1] - p[i][1]]), p[0][0], p[0][1], [1, 1], 'F', true);
    } else if (e.tagName === 'line') {
      const farbe = klasse === 'wand wahl' ? FARBEN.fenster : klasse.startsWith('wand') ? FARBEN.tinte : klasse === 'luecke' ? [255, 255, 255] : klasse.startsWith('fenster') ? FARBEN.fenster : klasse.startsWith('deckenzeichen') ? FARBEN.tinte : FARBEN.mass;
      doc.setLineCap(klasse.startsWith('wand') ? 'projecting' : 'butt');
      if (klasse === 'mass hilfe') doc.setLineDashPattern([0.6, 0.8], 0);
      linie([[zahlVon(e, 'x1'), zahlVon(e, 'y1')], [zahlVon(e, 'x2'), zahlVon(e, 'y2')]], farbe, zahlVon(e, 'stroke-width'));
      doc.setLineDashPattern([], 0);
    } else if (e.tagName === 'path') {
      // Tür: Blatt und Viertelkreis um den Anschlag
      const [vonX, vonY, aufX, aufY, r, , , , sweep, bisX, bisY] = e.getAttribute('d').match(/-?[\d.]+(e-?\d+)?/g).map(Number);
      const start = Math.atan2(aufY - vonY, aufX - vonX);
      const bogen = Array.from({ length: 13 }, (_, i) => {
        const w = start + (sweep ? 1 : -1) * Math.PI / 2 * i / 12;
        return [vonX + r * Math.cos(w), vonY + r * Math.sin(w)];
      });
      bogen[12] = [bisX, bisY];
      linie([[vonX, vonY], ...bogen], FARBEN.tinte, zahlVon(e, 'stroke-width'));
    } else if (e.tagName === 'circle' && klasse === 'drehknopf') {
      doc.setDrawColor(...FARBEN.tinte).setLineWidth(zahlVon(e, 'stroke-width') * f).circle(...P(zahlVon(e, 'cx'), zahlVon(e, 'cy')), zahlVon(e, 'r') * f, 'S');
    } else if (e.tagName === 'circle' && klasse.startsWith('decke')) {
      doc.setDrawColor(...FARBEN.tinte).setFillColor(255, 255, 255).setLineWidth(zahlVon(e, 'stroke-width') * f).circle(...P(zahlVon(e, 'cx'), zahlVon(e, 'cy')), zahlVon(e, 'r') * f, 'FD');
    } else if (e.tagName === 'circle') {
      doc.setFillColor(...(klasse === 'loch' ? FARBEN.tinte : FARBEN.laser)).circle(...P(zahlVon(e, 'cx'), zahlVon(e, 'cy')), zahlVon(e, 'r') * f, 'F');
    } else if (e.tagName === 'rect') {
      const fuellung = { wandflaeche: [244, 246, 249], fenster: [227, 240, 251], tuer: [255, 255, 255], dose: [255, 255, 255] }[klasse];
      doc.setDrawColor(...(klasse === 'fenster' ? FARBEN.fenster : klasse === 'tuer' ? FARBEN.leise : FARBEN.tinte)).setLineWidth(zahlVon(e, 'stroke-width') * f);
      if (fuellung) doc.setFillColor(...fuellung);
      doc.rect(...P(zahlVon(e, 'x'), zahlVon(e, 'y')), zahlVon(e, 'width') * f, zahlVon(e, 'height') * f, fuellung ? 'FD' : 'S');
    } else if (e.tagName === 'text') {
      const hoehe = zahlVon(e, 'font-size') * f;   // mm
      const winkel = Number(/rotate\((-?[\d.]+)/.exec(e.getAttribute('transform') ?? '')?.[1] ?? 0);
      const w = winkel * Math.PI / 180;
      const farbe = klasse.includes('nadel') ? [255, 255, 255] : klasse.includes('grau') ? FARBEN.leise : FARBEN.tinte;
      doc.setFont('helvetica', klasse.includes('grau') ? 'normal' : 'bold').setFontSize(hoehe * 72 / 25.4).setTextColor(...farbe);
      const [cx, cy] = P(zahlVon(e, 'x'), zahlVon(e, 'y'));
      const inhalt = e.textContent.replace(' ✎', ' *');   // Schrift kennt das Stiftzeichen nicht
      const halb = doc.getTextWidth(inhalt) / 2, ab = hoehe * 0.35;
      doc.text(inhalt, cx - Math.cos(w) * halb - Math.sin(w) * ab, cy - Math.sin(w) * halb + Math.cos(w) * ab, { angle: -winkel });
    }
  }
}

// Einfacher Seitenaufbau: Überschrift, Zeichnung, Tabellen, Text
function neuesPdf() {
  const doc = new jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  const rand = 14, breite = 210 - 2 * rand;
  let y = rand, leer = true;
  const platz = h => { if (y + h > 297 - rand) { doc.addPage(); y = rand; } };
  const schrift = (pt, art = 'normal', farbe = FARBEN.tinte) => doc.setFont('helvetica', art).setFontSize(pt).setTextColor(...farbe);
  return {
    doc,
    seite(titel, unter) {
      if (!leer) doc.addPage();
      leer = false; y = rand;
      schrift(17, 'bold', FARBEN.haupt).text(titel, rand, y + 5);
      schrift(9, 'normal', FARBEN.leise).text(unter, rand, y + 11);
      doc.setDrawColor(...FARBEN.haupt).setLineWidth(0.6).line(rand, y + 14, rand + breite, y + 14);
      y += 19;
    },
    deckblatt(d, fotos, raumnamen) {
      if (!leer) doc.addPage();
      leer = false; y = rand;
      // Bild einpassen, ohne es zu verzerren; gibt die genutzte Höhe zurück
      const bild = (daten_, x, oben, maxB, maxH, mittig) => {
        const m = doc.getImageProperties(daten_), f = Math.min(maxB / m.width, maxH / m.height);
        doc.addImage(daten_, 'JPEG', mittig ? x + (maxB - m.width * f) / 2 : x, oben, m.width * f, m.height * f);
        return m.height * f;
      };
      if (fotos[d.logo]) y += bild(fotos[d.logo], rand, y, 60, 28) + 10;
      else y += 10;
      schrift(11, 'bold', FARBEN.leise).text('AUFMASS', rand, y + 4);
      y += 12;
      const absatz = (text, pt, art, farbe, hoch) => {
        schrift(pt, art, farbe);
        for (const z of doc.splitTextToSize(text, breite)) { platz(hoch); doc.text(z, rand, y + hoch * 0.7); y += hoch; }
      };
      if (d.titel) absatz(d.titel, 26, 'bold', FARBEN.haupt, 11);
      if (d.untertitel) absatz(d.untertitel, 14, 'normal', FARBEN.leise, 7);
      y += 3;
      doc.setDrawColor(...FARBEN.haupt).setLineWidth(0.8).line(rand, y, rand + breite, y);
      y += 8;
      if (fotos[d.foto]) y += bild(fotos[d.foto], rand, y, breite, 110, true) + 8;
      const zeile = (name, text) => {
        platz(7);
        schrift(11, 'normal', FARBEN.leise).text(name + ':', rand, y + 5);
        schrift(11, 'bold').text(doc.splitTextToSize(text, breite - 34), rand + 34, y + 5);
        y += 7 * doc.splitTextToSize(text, breite - 34).length;
      };
      if (d.datum) zeile('Datum', d.datum.split('-').reverse().join('.'));
      if (d.bearbeiter) zeile('Bearbeitet', d.bearbeiter);
      const block = (name, text) => {
        y += 5; platz(12);
        schrift(11, 'normal', FARBEN.leise).text(name + ':', rand, y + 4); y += 6;
        absatz(text, 11, 'normal', FARBEN.tinte, 5.5);
      };
      if (d.bemerkung) block('Bemerkung', d.bemerkung);
      if (d.raumliste && raumnamen.length) block('Räume', raumnamen.join(', '));
    },
    plan(svg, seitenverhaeltnis, b = 160) {
      platz(b / seitenverhaeltnis);
      planInsPdf(doc, svg, rand + (breite - b) / 2, y, b);
      y += b / seitenverhaeltnis + 4;
    },
    // Links Bezeichnung und Wert, rechts eine kleine Zeichnung (quadratisch)
    kennwerte(zeilen, svg, groesse) {
      platz(groesse);
      zeilen.forEach(([name, w], i) => {
        schrift(10).text(name + ':', rand, y + 5 + i * 7);
        schrift(10, 'bold').text(w, rand + 42, y + 5 + i * 7);
      });
      planInsPdf(doc, svg, rand + breite - groesse, y, groesse);
      y += groesse + 3;
    },
    // Fotos zu dritt nebeneinander, mit Beschriftung darunter
    fotos(liste) {
      const b = (breite - 8) / 3, h = 37;
      for (let i = 0; i < liste.length; i += 3) {
        platz(h + 8);
        liste.slice(i, i + 3).forEach(({ bild, text }, j) => {
          const m = doc.getImageProperties(bild), f = Math.min(b / m.width, h / m.height);
          const x = rand + j * (b + 4);
          doc.addImage(bild, 'JPEG', x, y, m.width * f, m.height * f);
          schrift(9, 'normal', FARBEN.leise).text(text, x, y + h + 4);
        });
        y += h + 8;
      }
    },
    tabelle(kopf, zeilen, anteile) {
      const summe = anteile.reduce((a, b) => a + b);
      const spalten = anteile.map(a => a / summe * breite);
      const zeile = (werte, art) => {
        schrift(9, art);
        const texte = werte.map((w, i) => doc.splitTextToSize(String(w), spalten[i] - 3));
        const h = Math.max(...texte.map(t => t.length)) * 4 + 2.4;
        if (y + h > 297 - rand) { doc.addPage(); y = rand; }
        let x = rand;
        texte.forEach((t, i) => { doc.text(t, x + 1.5, y + 4); x += spalten[i]; });
        y += h;
        doc.setDrawColor(...FARBEN.kante).setLineWidth(0.2).line(rand, y, rand + breite, y);
      };
      platz(16);
      zeile(kopf, 'bold');
      for (const z of zeilen) zeile(z, 'normal');
      y += 5;
    },
    text(inhalt) {
      schrift(9, 'normal', FARBEN.leise);
      for (const z of doc.splitTextToSize(inhalt, breite)) { platz(4); doc.text(z, rand, y + 3); y += 4; }
    },
  };
}
