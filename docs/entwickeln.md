# Entwickeln

## Voraussetzungen

- Python 3.13, genau diese Version. Die Pakete werden dafür ausgewählt.
- Node.js 22.18 oder neuer. Einige Tests lesen TypeScript direkt, das können ältere Versionen nicht.
- Git und etwa 2 GB freier Platz. Der erste Bau lädt Pyodide, Pakete und die npm-Abhängigkeiten.

Gebaut wird unter Linux, auf GitHub und beim Prüfen dieser Anleitung. macOS sollte genauso gehen. Unter Windows am besten in WSL.

## Bauen und ansehen

```bash
git clone --branch main https://github.com/bauinfo-hm/binfbench
cd binfbench
python3.13 -m venv .venv
source .venv/bin/activate
pip install --require-hashes -r requirements-build.txt
python werkzeuge/bauen.py
python -m http.server 8000 -d dist
```

Dann http://localhost:8000 öffnen. Der erste Bau dauert wenige Minuten, spätere sind schneller. Das venv muss aktiv sein, sonst finden die Erweiterungen `jupyter` nicht.

- `python werkzeuge/bauen.py --nur-cdn` lässt die Pakete der Pyodide-Distribution weg und lädt sie im Browser vom CDN. Das reicht für Arbeiten an der Oberfläche, nicht für die App und nicht zum Veröffentlichen.
- Neu gebaut wird nur, was sich geändert hat. Ohne Änderung dauert ein Bau etwa 15 Sekunden. `python werkzeuge/teile.py` baut nur die Erweiterungen, ohne die Seite zusammenzusetzen.
- Nach jeder Änderung neu bauen, einen Modus mit automatischem Neuladen gibt es nicht. Alte Fassungen hält der Browser gern fest, ein privates Fenster hilft.

## Testen

Einmalig Playwright bereitstellen. Es steht in keiner `package.json`, damit es nicht in den Bau gerät:

```bash
npm install --no-save --no-package-lock --prefix . playwright
npx playwright install chromium firefox webkit
```

**Ohne Browser**, jeweils wenige Sekunden:

```bash
node tests/sql.mjs
node tests/ki.mjs
node tests/bloecke.mjs
node tests/hilfe.mjs
node tests/lektion.mjs
node tests/umfrage.mjs
node tests/ki-bilder.mjs
node tests/skizze.mjs
python tests/raspbot.py
```

Die Warnung `MODULE_TYPELESS_PACKAGE_JSON` ist harmlos.

**Im Browser**, nach dem Bauen:

| Aufruf | Prüft |
|---|---|
| `node tests/bench.spec.mjs chromium dist` | Grundfunktionen, Kurse, Git, Sichern, Pakete |
| `node tests/app.spec.mjs chromium dist` | installierte App, Start ohne Internet, Updates |
| `node tests/geraete.spec.mjs chromium dist` | Handy und Tablet, nachgestellt |
| `node tests/design.spec.mjs chromium dist` | Kontrast in beiden Designs, Tastatur |
| `node tests/editor.spec.mjs chromium` | Vorschläge, Hinweise, Debugger |
| `node tests/bloecke.spec.mjs chromium` | Blöcke |
| `node tests/sql.spec.mjs chromium dist` | SQL und Datenbanken |
| `node tests/hilfe.spec.mjs chromium dist` | Fehlersuche |
| `node tests/feedback.spec.mjs chromium dist` | Feedback, mit nachgebildetem Dienst |
| `node tests/lektion.spec.mjs chromium dist` | Lektionen und Vorführen |
| `node tests/lektion.spec.mjs chromium dist Bildschirme` | Auswahl der Bildschirme, mit drei nachgestellten |
| `node tests/onedrive.spec.mjs chromium dist` | OneDrive, mit nachgebildetem Microsoft |
| `node extensions/ki-fragen/test.spec.mjs` | KI fragen, mit nachgebildeter KI |
| `node tests/open3d/ansicht.spec.mjs chromium dist` | Nachbau von Open3D |
| `node tests/workshop.spec.mjs chromium dist` | Roboter-Umgebung, echter Roboter (nachgestellt), getrennter Speicher |
| `python tests/roboter.py` | das Programm auf dem Raspbot, ohne Roboter |
| `node tests/ifc.spec.mjs chromium dist` | IFC-Modell-Umgebung. Mit `PFAD/hosting/bench-live` am Ende auch deren Live-Runde, `NUR=Wort` wählt aus. |
| `node tests/verstehen.spec.mjs chromium dist` | IFC verstehen: löst jede Aufgabe, prüft das Zusammenspiel von Text und Modell, Dozentenmodus, Kontrast und Handy. `NUR=Wort` davor wählt aus. |
| `node tests/ki.spec.mjs chromium dist` | KI erleben mit beiden Werkzeugen, `NUR=Wort` davor wählt aus |
| `node tests/geometrie.spec.mjs chromium dist` | Geometrie-Labor: löst jede Aufgabe, prüft Mengen, Export, Dozentenmodus, Kontrast und Handy. `NUR=Wort` davor wählt aus. |
| `node tests/zwilling.mjs` | Zwillings-Werkstatt ohne Browser: Funk, MQTT, Auswertung, jede Aufgabe lösbar |
| `node tests/zwilling.spec.mjs chromium dist` | Zwillings-Werkstatt: löst jeden Fall über das Bedienfeld, prüft Dozentenmodus, fremde Dateien, Kontrast und Handy. `NUR=Wort` davor wählt aus. |
| `node tests/live.spec.mjs PFAD/hosting/bench-live` | Live-Runden, braucht den Dienst aus dem privaten Repo |

Statt `chromium` geht auch `firefox` oder `webkit`. Ein Wort am Ende wählt Prüfungen nach ihrem Titel aus. Bei `editor.spec.mjs` und `bloecke.spec.mjs` steht es direkt hinter dem Browser, sie nehmen kein `dist`.

Die Suiten nacheinander laufen lassen. Jede startet Python mehrmals, parallel laufen Zeitgrenzen ab und Prüfungen schlagen grundlos fehl.

## Einen neuen Teil ergänzen

Der Bau soll klein bleiben, auch wenn die BINF Bench wächst. Eine neue Erweiterung oder eigene Seite ist deshalb ein eigener Ordner mit `package.json` und `package-lock.json`, kein eigener Workflow und kein zusätzlicher Schritt in `seite.yml`.

- **Erweiterung:** Ordner unter `extensions/` anlegen, wird von selbst gefunden. Dazu in `jupyter_lite_config.json` eintragen.
- **Eigene Seite:** Ordner in `teile()` in `werkzeuge/teile.py` und sein `dist/` im Zwischenspeicher `teile-…` in `seite.yml` eintragen (Pfad und Schritt `teile`). `npm run build` legt das Ergebnis nach `dist/` im eigenen Ordner, `bauen.py` kopiert es auf die Seite.
- **Nur Inhalte** wie Notebooks brauchen keinen Bau und gehören nicht in einen Teil.
- Dateien anderer Teile darf man mit `../` importieren. `teile.py` erkennt das und baut mit, wenn sie sich ändern. Andere Wege, etwa zusammengesetzte Pfade, erkennt es nicht.
- Tests ohne Browser und Dateien, die aus `node_modules` auf die Seite sollen, stehen in der `package.json` unter `binf` (`tests`, `beigaben`). Beim späteren Zusammensetzen gibt es `node_modules` oft nicht.
- Große Rechenkerne und Modelle nicht ins Repo legen, sondern als npm-Paket oder über `pakete/*.txt` beziehen.

## Einen Kurs, Text oder eine Farbe ändern

| Was | Wo |
|---|---|
| Kurse und Hinweise zum Anmelden | `kurse.json`, Felder in [nachschlagen.md](nachschlagen.md#kursejson) |
| Workshops | `workshops/`, Felder in [nachschlagen.md](nachschlagen.md#workshopsworkshopsjson) |
| Texte der Oberfläche | in der jeweiligen Erweiterung |
| fehlende deutsche Texte von JupyterLab | `werkzeuge/texte.json` |
| Farben | Variablen oben in `extension/style/index.css` und `seite/stil.css` |
| Symbole | `extension/src/symbole.ts`, für alle Erweiterungen |
| Fragen und Schritte der Fehlersuche | `extensions/hilfe/src/themen.ts` |
| Erklärungen zu Python-Fehlern | `extensions/hilfe/src/fehlertexte.ts` |
| Anweisungen an die KI | `extensions/ki-fragen/src/funktionen.ts` |

## Ein Python-Paket ergänzen

Zuerst in der laufenden BINF Bench `pip install name` versuchen. Geht das, kann man das Paket mitliefern, damit es sofort und ohne fremde Server da ist:

| Herkunft | Eintragen in |
|---|---|
| in der [Pyodide-Distribution](https://pyodide.org/en/stable/usage/packages-in-pyodide.html) enthalten | `pakete/pyodide.txt` |
| reines Python-Paket auf PyPI | `pakete/pypi.txt`, mit fester Version |
| auf PyPI nur als Quelltext | `pakete/quellen.txt` |
| fertiges Wheel von anderer Stelle | `pakete/wheels.txt`, Adresse und SHA-256 |

Der Bau bricht ab, wenn eine Abhängigkeit oder ein Lizenztext fehlt, und nennt die Datei, in die der Nachtrag gehört. Die Lizenz dabei wirklich prüfen. Danach die Tabelle „Was läuft und was nicht“ in der README ergänzen.

Pakete mit kompilierten Teilen laufen nur, wenn es sie für Pyodide gibt. Braucht schon der Start von Python ein neues Paket, muss es in `GRUNDAUSSTATTUNG` in `werkzeuge/version.py`, sonst hängt die App ohne Internet.

## Eine Erweiterung ergänzen

1. Einen Ordner unter `extensions/` nach dem Muster von `extensions/hilfe` anlegen. Gebaut wird jeder Ordner dort von selbst.
2. In `jupyter_lite_config.json` unter `federated_extensions` eintragen.
3. Knöpfe der einfachen Ansicht stehen in `extension/src/ansicht.ts`. Kommt in der Kopfzeile etwas dazu, die Breiten `SCHMAL` in `extension/src/handy.ts` anpassen.
4. Einen Test nach dem Muster der vorhandenen schreiben.

Erweiterungen rufen sich nur über Befehle auf, zum Beispiel `binfbench:fehlersuche` mit `{ thema, meldung }`. Vorher mit `commands.hasCommand` fragen, damit eine fehlende Erweiterung nichts stört.

## Einen Workshop ergänzen

`workshop/` ist allein für die Robotik. Ein Workshop zu einem anderen Thema bekommt eine eigene Umgebung: eigener Ordner unter `dist/`, eigene Namen für den Speicher (Vorbild: `workshops_bauen()`), eigener Eingang in `seite/index.html`. Für eine weitere Aufgabe zur Robotik:

1. Unter `workshops/` einen Ordner mit dem Notebook anlegen und in `workshops.json` eintragen.
2. Braucht er eine eigene Simulation, gehört sie als Python-Paket nach `pakete/`, mit Namen in `EIGEN` in `werkzeuge/lizenzen.py`.
3. Ein eigenes Fenster kommt in `extensions/workshop`. Was dort steht, lädt die Programmierumgebung nicht.
4. Lösungen und geheime Testfälle gehören nie ins Repo. Es ist öffentlich.

## Die IFC-Modell-Umgebung

Sie liegt in `ifc/`, gebaut mit Vite und TypeScript, und landet in `dist/ifc/`. Zum Entwickeln reicht `npm ci --ignore-scripts` und `npm run build` dort, danach `ifc/dist` nach `dist/ifc` kopieren.

| Datei in `ifc/src/` | Inhalt |
|---|---|
| `umgebungsseite.ts` | setzt die Seite zusammen, öffnet Dateien und Links |
| `umgebung.ts` | gemeinsamer Zustand: Modelle, Auswahl, Sichtbarkeit, Farben. Meldet Änderungen, alle Bereiche hören darauf. |
| `lesen.ts` | liest IFC mit ifc-lite, Namen, Geschosse, Eigenschaften, Mengen |
| `szene.ts` | zeichnet mit Three.js, trifft Bauteile, schneidet, misst, heftet Knöpfe an Stellen im Modell |
| `schnittflaeche.ts`, `zeichnung.ts` | Schnittfläche eines Bauteils aus seinen Dreiecken, Zeichnung als SVG |
| `oberflaeche.ts` | Symbole, Knöpfe mit Tooltip, Griffe, Menüs, Fenster |
| `aufbau.ts`, `details.ts`, `liste.ts`, `werkzeuge.ts` | Bereiche der Oberfläche |
| `pruefen.ts` | Übersicht über die Prüfungen. Eine neue erfüllt `IWerkzeug` und bekommt dort eine Kachel. |
| `ids.ts`, `kollisionen.ts`, `anmerkungen.ts` | IDS, Kollisionen, BCF |
| `check.ts`, `vergleich.ts`, `befund.ts` | Modell-Check (eine Regel ist ein Eintrag in `regeln`), Vergleich zweier Fassungen, gemeinsame Darstellung der Ergebnisse |
| `idsbau.ts` | Formular für IDS, übersetzt in beide Richtungen. Was es nicht kennt, behält es unverändert. |
| `kosten.ts` | Mengen in Gruppen, Zuordnung zur DIN 276, Preise |
| `zeilen.ts` | „So steht es in der Datei“ |
| `programm.ts`, `text.ts` | Programmierfenster mit Zellen, Anzeige von Markdown und Tabellen |
| `python/` | `rechner.ts` ist der Arbeiter mit Pyodide, `zellen.py` führt Zellen aus, `viewer.py` ist das Modul für den Code der Studierenden, `editor.ts` der Editor |
| `eingebettet.ts`, `ansicht.ts` | Fenster in einer Lektion und die Ansicht, die in deren Datei steht |
| `idslauf.ts` | prüft eine IDS, ohne Oberfläche |
| `ki/` | `ki.ts` ist das Fenster, `arbeit.ts` sagt, was die KI erfährt und tun darf (Anweisungen und Werkzeuge), `zugang.ts` der eigene Schlüssel |
| `stand.ts` | die Ansicht als kleiner Text, für Folgen, Beamer und Weiterarbeiten. Prüft auch, was von außen kommt. |
| `live.ts`, `vorn.ts`, `folgen.ts`, `beamer.ts`, `paket.ts` | Live-Runde: Einstieg, Lehrperson, Studierende, Beamerfenster, Modelle packen |
| `ablage.ts` | letzte Arbeit im Browser (IndexedDB `binf-ifc`) |
| `begriffe.ts` | deutsche Namen und Erklärungen zu IFC-Klassen und Eigenschaften |

- Die Verbindung zum Live-Dienst und die Fragen kommen aus `extensions/lektion/src/leitung.ts` und `umfrage.ts`. Wer dort etwas ändert, prüft auch `tests/ifc.spec.mjs`.
- Die Beispiele in `ifc/public/` erzeugen `beispielhaus.py`, `beispieltechnik.py` und `beispielfassung.py` mit IfcOpenShell. Nach `beispielhaus.py` muss auch `beispielfassung.py` laufen, sonst passen die GlobalIds nicht zusammen. Sie sind eingecheckt, der Bau braucht die Skripte nicht.
- Knöpfe zeigen hier nur das Symbol. Das Wort gehört trotzdem hinein (`bildtaste`): Screenreader lesen es, der Tooltip zeigt es, und „Beschriftungen“ blendet es ein.
- Das Programmierfenster benutzt dasselbe Pyodide unter `static/pyodide/` wie die Programmierumgebung. Eine neue Funktion in `viewer.py` schickt einen Befehl, `viewer()` in `programm.ts` führt ihn aus. Die Übungen in `ifc/public/uebungen/` sind gewöhnliche Notebooks, Titel und Reihenfolge stehen in `programm.ts`.
- Das Gespräch mit der KI führt `extensions/ki-fragen/src/gespraech.ts`, derselbe Code wie in der Programmierumgebung. Der Dialog für den Schlüssel ist nachgebaut, weil der dortige JupyterLab braucht. Die Liste der Anbieter steht deshalb an zwei Stellen. Alles, was Angaben aus dem Modell enthält, hängt in `arbeit.ts` an `frei`. Ein neues Werkzeug zum Lesen gehört in `LESEN`, sonst umgeht es die Zustimmung. Antworten der KI zeigt `markdown()`, das nie HTML und Bilder durchlässt.
- Die Versionen von ifc-lite sind fest. Das Projekt ändert seine Schnittstellen oft, nach dem Anheben alle Prüfungen laufen lassen.

### IFC verstehen

`ifc/?verstehen` ist ein eigener Bereich in `ifc/src/verstehen/`. Er lädt nur mit diesem Zusatz und teilt mit der Modellansicht das Zeichnen (`umgebung.ts`, `szene.ts`), sonst nichts.

| Datei | Inhalt |
|---|---|
| `verstehen.ts` | Übersicht, Ablauf einer Übung, Arbeitsplatz aus Modell, Text, Tabelle und Beziehungen |
| `step.ts` | zerlegt den Text bei jeder Änderung, prüft ihn gegen das Schema von ifc-lite, sucht Bauteile zu einer Zeile, erkennt gelöste Aufgaben. Ohne Oberfläche. |
| `textbild.ts`, `werte.ts`, `netz.ts` | Editor, Tabelle der Werte, Bild der Verweise |
| `woerter.ts` | Erklärungen zu Klassen und Attributen |
| `satz.ts` | liest, prüft und schreibt die Inhaltsdatei, Format in [Nachschlagen](nachschlagen.md#datei-mit-übungen-für-ifc-verstehen) |
| `erstellen.ts` | eigene Übungen (nur Dozentenmodus, lädt erst dann) |

- Inhaltliches gehört in `ifc/public/verstehen/grundlagen.json`, nicht in den Code. Jede Aufgabe mit `ziele` braucht eine `loesung`, `tests/verstehen.spec.mjs` löst damit alle im Browser.
- `gartenhaus.ifc` und `formen.ifc` sind von Hand geschrieben, damit jede Zeile zu lesen ist. Nach einer Änderung mit `ifcopenshell.validate` prüfen, auch mit `express_rules=True`. Die Zeilennummern stehen in den Übungen.
- Mit einem Fehler im Text bleibt das letzte Modell stehen. Meldungen nennen die Zeile und sagen, wie es richtig wäre.

### Das Modell in eine andere Seite einbetten

`ifc/?eingebettet` zeigt in einem `iframe` nur das Modell. Alles andere bestimmt die Seite darum herum. Gemerkt wird nichts, „Weiterarbeiten“ bleibt unberührt. Gedacht ist es für ein Fenster, das über alle Schritte einer Lektion stehen bleibt.

Beide Seiten sprechen über `postMessage`, nur unter derselben Adresse (`location.origin`) und nur mit der Seite direkt darum herum. Jede Nachricht trägt `binfIfc: 1`.

**Aufträge** schickt die Seite darum herum als `{ binfIfc: 1, nr, tun, … }`. Auf jeden kommt genau eine Antwort mit derselben `nr`: `{ art: 'antwort', nr, ergebnis }` oder `{ art: 'fehler', nr, text }`. Der Text ist deutsch und darf so angezeigt werden. Aufträge laufen nacheinander.

| `tun` | dazu | Ergebnis |
|---|---|---|
| `modelle` | `modelle: [{ name, daten: Blob }]` | `{ modelle: [{ name, bauteile }] }`. Danach sind genau diese zu sehen, ohne Schnitt, Farben und Auswahl. Schon gelesene Modelle bleiben bis 60 MB im Speicher, der Wechsel zurück geht dann sofort. |
| `ansicht` | `ansicht`, `weich: false` springt statt zu fliegen | `{ fehlen }`: wie viele GlobalIds es in den Modellen nicht gibt |
| `ansichtLesen` | | `{ ansicht }` |
| `werkzeuge` | `werkzeuge: []` | `{}`. Möglich: `waehlen`, `eigenschaften`, `uebersicht`, `schnitt`, `messen`, `farben`, `ausblenden`. Leer heißt nur ansehen, Drehen und Zoomen gehen immer. |
| `design` | `design: 'hell'` oder `'dunkel'` | `{}` |
| `pruefen` | `ids: 'Text der Datei'`, `einfaerben: false` lässt die Farben weg | `{ titel, erfuellt, anforderungen: [{ name, lage, geprueft, hinweis, durchgefallen: [{ guid, name, grund }], durchgefallenGesamt }] }`. `lage` ist `gut`, `schlecht`, `leer` (kein Bauteil betroffen) oder `fehler`. `erfuellt` gilt nur, wenn alle `gut` sind. In `durchgefallen` stehen höchstens 200. |
| `neuZeichnen` | | `{}` |

**Von selbst** kommen:

| `art` | wann |
|---|---|
| `bereit` | einmal nach dem Laden. Erst danach Aufträge schicken. |
| `ohne3d` | statt `bereit`, wenn der Browser kein WebGL kann |
| `auswahl` | jemand wählt etwas: `auswahl: [{ guid, name, klasse, modell }]`, leer beim Aufheben |
| `geaendert` | jemand dreht, schneidet oder blendet aus, höchstens viermal in der Sekunde. Was ein Auftrag ändert, zählt nicht. |

**Die Ansicht** ist für Dateien gedacht, die Menschen lesen und aufheben. Bauteile stehen mit der GlobalId darin und finden sich nach einem neuen Export wieder. Alles außer `ifcAnsicht` darf fehlen.

```json
{
  "ifcAnsicht": 1,
  "kamera": { "ort": [20, -15, 12], "ziel": [5, 4, 2], "format": 1.95 },
  "schnitt": { "achse": "hoehe", "lage": 1.2, "umgekehrt": false },
  "farben": "LoadBearing",
  "auswahl": ["0vusBcb2z8FgdHq2ZzEmb8"],
  "verborgen": [],
  "durchsicht": false,
  "mass": [[0, 0, 0], [5, 0, 0]]
}
```

- Längen sind Meter in den Koordinaten der IFC-Datei. `format` ist Breite durch Höhe beim Speichern, ein schmaleres Fenster geht dann etwas zurück. Ohne `kamera` ist das ganze Modell zu sehen.
- `achse` ist `hoehe`, `laengs` oder `quer`. `farben` ist ein Wert aus `MODI` in `farben.ts`.
- Statt `farben` gehen eigene Gruppen: `"gruppen": { "titel": "…", "liste": [{ "name": "…", "farbe": "#0072b2", "bauteile": ["…"] }] }`, höchstens 14.
- Statt `verborgen` geht `nur`, dann ist alles andere ausgeblendet. Räume und Öffnungen sind immer aus, außer sie stehen in `eingeblendet` oder `nur`.
- Ändert sich das Format, zählt `ifcAnsicht` hoch, und die alte Fassung muss lesbar bleiben.

**Spiegeln auf den Beamer:** Das Bild ist `canvas.modellbild`, `captureStream()` liefert es ohne ein zweites Modell. Gezeichnet wird nur, wenn sich etwas ändert. Nach dem Verbinden deshalb einmal `neuZeichnen` schicken. Legende, Maßzahl und Schnittgriff liegen als HTML darüber und sind im gespiegelten Bild nicht dabei. Die Lektionen lesen sie über `.legende` (`p`, `button`, `i`, `span.name`) und `.masszahl`. Wer diese Namen ändert, passt `extensions/lektion` mit an.

## Geometrie-Labor

Liegt in `geometrie/`, gebaut mit Vite und TypeScript, und landet in `dist/geometrie/`. Zum Entwickeln reicht `npm ci --ignore-scripts` und `npm run build` dort, danach `geometrie/dist` nach `dist/geometrie` kopieren.

| Datei in `geometrie/src/` | Inhalt |
|---|---|
| `haupt.ts` | Auswahl, Ablauf eines Themas (vermuten, Aufgaben, mitnehmen), Rückgängig, Inhalte laden |
| `satz.ts` | liest, prüft und schreibt die Inhaltsdatei. Kennt das Format, sonst niemand. |
| `station.ts` | was eine Station ist, und die Bedienelemente dafür |
| `stationen/` | ein Werkzeug je Datei, Liste in `index.ts` |
| `kern.ts` | Manifold: Körper rechnen, Netze holen, OBJ und STL schreiben. Immer innerhalb von `rechnen()`, das gibt den Speicher wieder frei. |
| `buehne.ts`, `brett.ts` | 3D-Ansicht mit Griffen, Zeichenfläche |
| `skizze.ts` | Skizzen und der Löser für Bedingungen, ohne Oberfläche, geprüft von `tests/skizze.mjs` |
| `skizzenbrett.ts` | Zeichenfläche für Skizzen |
| `formung.ts` | aus Skizzen werden Körper, und die werden verrechnet |
| `kiplan.ts`, `stationen/ki.ts` | Bauplan der KI lesen, prüfen und zurückgeben, Gespräch und Oberfläche |
| `druck.ts`, `mitnehmen.ts` | für den 3D-Druck prüfen, Dateien speichern |
| `ifc.ts` | schreibt IFC4 |
| `bilder.ts` | Bilder der Karten |
| `erstellen.ts` | Inhalte zusammenstellen (nur Dozentenmodus, lädt erst dann) |

- **Neue Station:** Datei in `stationen/` mit `start`, `felder`, `werte` und `auf()`, Eintrag in `index.ts`, Bild in `bilder.ts`. Startzustand, Dozentenmodus und prüfbare Ziele gehen damit von selbst.
- Inhaltliches gehört in `public/beispiele/grundlagen.json`, nicht in den Code. Wer dort eine Aufgabe ändert, trägt in `tests/geometrie.spec.mjs` auch die Lösung nach. So ist sicher, dass sie lösbar ist.
- Was aus einer fremden Datei kommt, geht durch `lesen()` und `zustandLesen()` und nur als Text auf die Seite.
- **Löser:** Jede Bedingung ist eine Gleichung, die null werden muss. Gauß-Newton verschiebt dabei so wenig wie möglich, der Rang der Ableitungen ergibt die Freiheiten. Eine neue Bedingung ist ein Eintrag in `BEDINGUNGEN` und ein Zweig in `gleichungen()`.
- **KI:** Sie antwortet mit JSON nach `anweisung()` in `kiplan.ts`. Code führt die Seite nie aus. `ausPlan()` begrenzt Zahlen und Längen, `maengel()` rechnet nach und gibt Fehler höchstens zweimal zurück. Anbieter und Schlüssel stehen für alle Umgebungen in `extensions/ki-fragen/src/anbieter.ts`.
- Umrisse für `extrude` laufen gegen den Uhrzeiger, sonst kommt ein leerer Körper heraus.

## Zwillings-Werkstatt

Liegt in `zwilling/`, gebaut wie das Geometrie-Labor, und landet in `dist/zwilling/`. Bausteine, Aussehen und die Prüfung der Aufgaben kommen aus `geometrie/src/` (`helfer.ts`, `stil.css`, `satz.ts`). Dafür braucht es `npm ci --ignore-scripts` nur in `zwilling/`.

Der Weg eines Werts: `Welt` (was wirklich ist) → Sensor mit Rauschen und Defekten → Netz mit Verlust, Puffer und Ausfall → Zwilling (was zu erwarten war) → Meldung. Alles ist bei gleicher `saat` immer gleich.

| Datei in `zwilling/src/` | Inhalt |
|---|---|
| `welt.ts` | Messgrößen, Orte, Ereignisse und die Wirklichkeit im Takt von zehn Minuten |
| `netz.ts` | Funk, Sendezeit, Batterie, Kosten, Nutzdaten, echte MQTT-Bytes, Themen mit `+` und `#` |
| `deutung.ts` | der Zwilling: lernt den Zusammenhang mit Temperatur und Uhrzeit, meldet, ordnet ein. Dazu Kennzahlen (`WERTE`) und Prüfstand. |
| `stand.ts` | alles, was eingestellt ist, und die Prüfung fremder Angaben |
| `satz.ts` | liest, prüft und schreibt die Inhaltsdatei |
| `haupt.ts` | Auswahl, Ablauf eines Falls, Zeit, Rückgängig, gewürfelte Fälle |
| `tafel.ts` | Bedienfeld mit Messen, Übertragen, Verstehen, Erproben |
| `szene.ts`, `kurven.ts`, `netzbild.ts` | 3D mit Wirklichkeit und Zwilling, Messkurven, Netz |
| `erstellen.ts` | Inhalte zusammenstellen (nur Dozentenmodus, lädt erst dann) |

- **Neues Ereignis:** Eintrag in `ARTEN` und seine Wirkung in `Welt.reihe()`. Für gewürfelte Fälle außerdem in `auswuerfeln()` eintragen, welche Sensoren es bemerken.
- **Neue prüfbare Zahl:** Eintrag in `WERTE` und Berechnung in `kennzahlen()`. Dozentenmodus und Ziele kennen sie dann von selbst.
- Ob eine Meldung stimmt, entscheidet eine zweite Rechnung ohne Schäden und Defekte. Der Zwilling selbst sieht die Wirklichkeit nie.
- Fälle gehören in `public/beispiele/grundlagen.json`, ihre Lösung in `tests/zwilling-loesungen.mjs`.
- `welt`, `netz`, `deutung`, `stand` und `satz` lädt Node direkt für den Test. Dort geht nur TypeScript, das sich durch Weglassen der Typen ergibt.

## KI erleben

Liegt in `ki/`, reines JavaScript ohne Bau und ohne npm. `bauen.py` kopiert den Ordner nach `dist/ki/`. Zum Ansehen reicht ein Ordner mit `seite/design.js`, `seite/logo.svg` und `ki/`.

`index.html` ist die Auswahl, `stil.css` gilt für alle. Jedes Werkzeug hat einen eigenen Ordner. Ein neues bekommt dort eine Karte und in der Übersicht darunter eine Spalte.

### Bilder erkennen (`ki/bilder/`)

| Datei | Inhalt |
|---|---|
| `netz.js` | das Netz: vier Suchmuster mit 7 × 7 Feldern, Mittelwert, gewichtete Summe, Lernen, Rückverfolgung aufs Bild |
| `haupt.js` | Oberfläche und Zustand |
| `satz.js` | liest, prüft und schreibt Fotosätze. Kennt das Format, sonst niemand. |
| `motive.js` | Fallen, die gezeichnet werden |
| `fotos.js`, `erstellen.js` | Fotosatz wählen, eigenen zusammenstellen (nur Dozentenmodus, lädt erst dann) |
| `eingebettet.js` | Fenster in einer anderen Seite |

- Inhaltliches gehört in den Fotosatz, nicht in den Code. Namen und Texte daraus sind fremd und gehen nur durch `esc()` oder `textContent` auf die Seite.
- Aussagen wie „fällt jetzt seltener herein“ hängen an gemessenen Werten. Wer am Netz dreht, prüft mit `tests/ki.spec.mjs`, ob sie noch stimmen.

### Sprache (`ki/sprache/`)

| Datei | Inhalt |
|---|---|
| `haupt.js` | Oberfläche |
| `satz.js` | liest, prüft und schreibt Textsätze |
| `arbeiter.js` | eigener Worker: holt das Modell, merkt es sich im Browser, erledigt Aufträge der Oberfläche |
| `rechnen.js`, `zerlegen.js` | Modell im Speicher, Text in Stücke zerlegen |
| `kern/kern.c` | der Rechenkern. Nach einer Änderung `kern/bauen.sh`, das Ergebnis `kern.wasm` ist eingecheckt. |

- Das Modell steht nicht im Repo. `node werkzeuge/sprachmodell.mjs` legt es unter `.cache/sprachmodell` ab, der Bau kopiert es nach `dist/ki/sprache/modell`. Zum Ansehen ohne Bau dort einen Verweis anlegen: `ln -s ../../.cache/sprachmodell ki/sprache/modell`.
- Ein anderes Modell: Was zu ändern ist, steht oben in `werkzeuge/sprachmodell.mjs`.
- Was die Seite übers Innere sagt, ist gemessen. `tests/ki-sprache.mjs` prüft es bei jedem Bau am echten Modell.
- Zielwörter vorher ausprobieren. „Helm“ oder „Kaffee“ erreicht dieses Modell, „Beton“ kaum.

### Bilder erkennen in eine andere Seite einbetten

`ki/bilder/?eingebettet` arbeitet wie das [eingebettete Modell](#das-modell-in-eine-andere-seite-einbetten), mit `binfKi: 1` statt `binfIfc: 1`.

| `tun` | dazu | Ergebnis |
|---|---|---|
| `satz` | `daten: Blob`, der Fotosatz | `{}`. Muss zuerst kommen. |
| `zustand` | `zustand` | `{}`. `{ "station": "austricksen" }` genügt, dann lernt die KI vorher schnell. |
| `zustandLesen` | | `{ zustand }`, samt Zahlen der KI und Bild, etwa 50 KB bis 200 KB. Ein zweites Fenster zeigt damit genau dasselbe. |
| `design` | `design: 'hell'` oder `'dunkel'` | `{}` |

Von selbst kommen `bereit` und, höchstens etwa siebenmal in der Sekunde, `geaendert`. Der Zustand trägt `version: 1`, alle Felder darin sind freiwillig.

## Regeln

- **Nie von selbst Code aus geladenen Dateien ausführen.** Zugänge zu GitLab und KI liegen im Browser, fremder Code könnte sie lesen. Inhalte aus Repos und ZIP-Dateien gelten als fremd (`extension/src/vertrauen.ts`).
- **Keine Geheimnisse ins Repo.** Alles in `dist/` ist öffentlich, auch `jupyter-lite.json`.
- **Nichts nach außen senden ohne Klick.** Kommt eine Verbindung dazu, gehört sie in `seite/datenschutz.html`.
- **Zusatzdienste dürfen ausfallen.** Ohne Adresse in `jupyter-lite.json` ist von ihnen nichts zu sehen.
- **Funktionen für Lehrende nur im Dozentenmodus** zeigen (`istDozent()` in `extensions/lektion/src/dozent.ts`).
- **Farben nur über die Variablen**, sonst bricht das dunkle Design. Der Kontrast muss `tests/design.spec.mjs` bestehen.
- **Texte** auf Deutsch, per Du, kurz, ohne Fachwörter, wo es geht. Knöpfe tragen Symbol und Wort.
- **Hilfen erklären, sie verraten keine Lösung.**
- Actions auf Commits festlegen, Werkzeuge mit Prüfsummen, npm nur mit `npm ci --ignore-scripts`.

## Fallen

- **Neue Ablagen im Browser** (`localStorage`, IndexedDB) teilen sich Programmierumgebung und Workshops. Soll eine getrennt sein, den Namen mit `eigenerName()` aus `extension/src/bereich.ts` bilden. Bestehende Namen nie ändern.
- **Hochgeladene Notebooks** liefert `contents.get` als Base64-Text, nicht als JSON. Immer auch mit echtem Hochladen testen.
- **Der Editor einer Zelle** entsteht in Firefox und WebKit erst, wenn sie zu sehen ist. Vorher ist `zelle.editor` `null`.
- **Der Debugger in Tests** braucht den Service Worker (`serviceWorkers: 'allow'`), sonst hält er nie an.
- **Blockly** beim Bauen nicht noch einmal verkleinern (`extensions/bloecke/webpack.config.cjs`), sonst brechen Verbindungen zwischen Blöcken.
- **Start ohne Internet** mit ausgeschaltetem HTTP-Cache prüfen, sonst fallen fehlende Dateien nicht auf.
- **JupyterLite** meldet den Service Worker beim zweiten Start ab und neu an. Offline bliebe Safari dann hängen, deshalb setzt `extension/src/app.ts` den Versionsmerker selbst.
- **Rückgängig** im Notebook geht nur über den Befehl `editmenu:undo`, nicht über nachgestellte Tasten.
- **axe-core** meldet in JupyterLab keine Kontrastfehler. Verlässlich ist nur `tests/design.spec.mjs`.
- **ifc-lite** mit `enableInstancing: false` starten. Sonst fehlt ab etwa 2 MB Dateigröße die Geometrie.
- **Vordefinierter Typ** in ifc-lite: `getPredefinedType` ist bei selbst gelesenen Dateien leer. `lesen.ts` nimmt deshalb das Attribut.
- **Große Koordinaten** (Gauß-Krüger, UTM) zieht `lesen.ts` ab, sonst zittert das Bild. Jedes weitere Modell bekommt denselben Versatz wie das erste, sonst liegen sie nicht übereinander.
- **Modelle im Browserspeicher** nicht als Blob ablegen, Safari nimmt ihn im privaten Fenster nicht an.
- **Firefox** zeigt im Test ohne Fenster kein 3D. Ohne Bildschirm hilft `xvfb-run node tests/ifc.spec.mjs firefox dist`.
- **IfcOpenShell** bleibt auf 0.8.5. Mit 0.9.0 stürzt Python beim Öffnen einer Datei ab.

## Versionen anheben

JupyterLite, Pyodide, Python und IfcOpenShell hängen zusammen und gehen nur gemeinsam:

1. Prüfen, ob es IfcOpenShell [für den Browser](https://ifcopenshell.github.io/wasm-wheels/) in der neuen Python-Version gibt.
2. Versionen in `requirements-build.in` ändern, dann den Befehl aus dessen erster Zeile ausführen. Er braucht `pip-tools`. `requirements-build.txt` nie von Hand ändern.
3. In `werkzeuge/pyodide_holen.py` `KERN_SHA256`, `UMGEBUNG` und `--python-version` anpassen, in `jupyter-lite.json` den Pfad `python3.13`, in `.github/workflows/seite.yml` die Python-Version.
4. `pakete/wheels.txt` und die Versionen in `pakete/pypi.txt` nachziehen. `ipywidgets`, `anywidget` und `plotly` müssen dort und in `requirements-build.in` gleich sein.
5. Alle Tests in allen drei Browsern laufen lassen. Meldet `bauen.py` „nicht gefunden. Hat sich JupyterLite geändert?“, passt eine Ersetzung nicht mehr.

## Pull Requests

Ein Pull Request nach `main` je Thema, mit einem Satz, was sich für Studierende oder Lehrende ändert, und was geprüft wurde. Ändert sich die Bedienung, gehört die README dazu, sonst die passende Anleitung in `docs/`.
