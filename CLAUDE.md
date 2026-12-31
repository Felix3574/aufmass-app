# Aufmaß-App

Antworte auf Deutsch.

## Arbeiten mit Agenten

Der Haupt-Chat plant, verteilt und kontrolliert. Er soll diese Agenten aus `.claude/agents/` selbstständig einsetzen:

- `entwickler`: Code schreiben und ändern
- `tester`: Tests schreiben und ausführen
- `pruefer`: Änderungen vor dem Commit prüfen

Sparsam einsetzen:

- Das Durchdenken übernimmt der Haupt-Chat. Agenten bekommen fertige, enge Aufträge mit den betroffenen Dateien.
- Kleinigkeiten (kleine Änderungen, kurze Fragen) erledigt der Haupt-Chat selbst.
- So wenige Agenten wie möglich starten; mehrere gleichzeitig nur bei klar getrennten Aufgaben.
- `tester` und `pruefer` einmal am Ende einer Aufgabe, nicht nach jedem Zwischenschritt.
