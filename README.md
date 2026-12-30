# aufmass-app

Web-App, die Messwerte von einem Bosch-Laser-Entfernungsmesser per Bluetooth empfängt.
Stand: Projekte mit Räumen (Vorlagen oder selbst gezeichnet), Messwerte passen den Grundriss an, PDF-Export über die Druckfunktion.

## Ausprobieren

1. Die Seite läuft über Cloudflare (`wrangler.jsonc`); jeder Push auf `main` stellt `public/` neu bereit.
2. Auf dem Android-Handy in Chrome öffnen. Bluetooth einschalten, Bosch-App schließen.
3. Am Messgerät Bluetooth einschalten, auf „Messgerät verbinden“ tippen, messen.
4. Kommt kein Wert an: „Protokoll kopieren“ und den Text schicken.

## Quellen zum Protokoll

- [PointerEvent/bosch-plr-demo](https://github.com/PointerEvent/bosch-plr-demo) (MIT), getestet mit PLR 50 C
- [oberbichler/bosch-plr](https://github.com/oberbichler/bosch-plr), Telegrammaufbau und Prüfsumme
