# Schießtraining

Web-App für das Pistolentraining auf Ringscheiben. Läuft im Browser und lässt sich auf dem Home-Bildschirm installieren.

- **Scheibe auswerten:** Beschossene Scheibe fotografieren. Die App erkennt Scheibe und Einschüsse und zählt die Ringe.
- **Lasertraining:** Die Kamera erkennt Laserpulse als Schüsse. Kalibrierung über den Schwerpunkt von 10 Schuss.
- **Sessions:** Beide Modi sammeln mehrere Karten in einer Session, mit gemeinsamer Auswertung des Schussbilds.
- **Statistik:** Punkte, Schussbild und Verlauf über alle Karten, Zeitraum einstellbar. Alle Daten bleiben auf dem Gerät.

## Aufbau

- `app/`: Quellcode (`vision.js` Bilderkennung, `targets.js` Scheiben und Wertung, `app.js` Oberfläche)
- `pwa/`: Icons, Schriften, Service Worker und Bauskript
- `docs/`: fertige App für GitHub Pages, nicht von Hand ändern
- `test/`: Tests

Nach jeder Änderung an `app/`: `python3 pwa/build.py app docs`

Tests: `node test/erkennung.mjs`. Die Browsertests (`e2e`, `gesten`, `pwa`, `sessions`) brauchen Playwright und Google Chrome; `cam.mjs` erzeugt vorher ein Kameravideo in `/tmp`.

Schriften: Barlow und Barlow Condensed (SIL Open Font License 1.1).
