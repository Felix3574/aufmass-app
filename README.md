# aufmass-app

Web-App, die Messwerte von einem Bosch-Laser-Entfernungsmesser per Bluetooth empfängt.
Stand: Projekte und Räume, Grundriss passt sich den Messwerten an, Ecken und Wände verschiebbar, Winkelanzeige, Türen, Fenster, Raumhöhe, Wandflächen, Notizen und Markierungen, Wandansicht mit Steckdosen und Schaltern, Abgleich über Google Drive (`docs/sync.js`), Sicherung als Datei, PDF-Download (jsPDF, MIT, `docs/jspdf.min.js`), Einstellungen für hell/dunkel, Farbe, Schriftgröße, Hintergrund der Zeichnung, Wandstärke, Maßzahlen und Knopf-Ecken. Lässt sich in Chrome als App installieren.

## Ausprobieren

1. Die Seite läuft über GitHub Pages (Branch `main`, Ordner `/docs`).
2. Auf dem Android-Handy in Chrome öffnen. Bluetooth einschalten, Bosch-App schließen.
3. Am Messgerät Bluetooth einschalten, auf „Messgerät verbinden“ tippen, messen.
4. Kommt kein Wert an: „Protokoll kopieren“ und den Text schicken.

## Quellen zum Protokoll

- [PointerEvent/bosch-plr-demo](https://github.com/PointerEvent/bosch-plr-demo) (MIT), getestet mit PLR 50 C
- [oberbichler/bosch-plr](https://github.com/oberbichler/bosch-plr), Telegrammaufbau und Prüfsumme

## Für später (zum Schluss, wenn alles andere steht)

- App über Google Drive bereitstellen, ähnlich wie beim Kistenviewer. Vorher klären, wie der gebaut ist
  (Apps-Script-Link oder APK) und ob Bluetooth auf diesem Weg funktioniert.
