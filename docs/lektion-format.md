# Format einer Lektion (.lektion), Fassung 1

Eine Lektion beschreibt, in welchen Schritten man durch eigenes Material geht. Die Inhalte bestimmt allein die Lehrperson: Die BINF Bench bringt keine Lektionen mit, sie führt nur aus, was hier steht.

Normalerweise entsteht die Datei im Formular („Mehr“, dann „Lektion zu diesem Notebook …“). Diese Seite ist für alle, die Lektionen von Hand, mit einem Skript oder mit einer KI schreiben. Verbindlich ist [format.ts](../extensions/lektion/src/format.ts), ein Test hält beide gleich.

## Beispiel

```json
{
  "format": "binf-lektion",
  "version": 1,
  "titel": "Funktionen",
  "notebook": "funktionen.ipynb",
  "ziele": ["eine Funktion schreiben und aufrufen"],
  "schritte": [
    {
      "art": "vorhersagen",
      "titel": "Definieren ist nicht aufrufen",
      "zellen": [{ "zelle": 2, "beginnt": "def gruss():" }],
      "frage": "Was siehst du, wenn du nur diese Zelle ausführst?",
      "antworten": ["Den Text", "Nichts", "Eine Fehlermeldung"],
      "richtig": 2,
      "minuten": 3,
      "notiz": "Nur in der Referentenansicht zu sehen."
    }
  ]
}
```

Vollständige Beispiele: [Python](../tests/material/lektion/04_python_funktionen.lektion), [SQL](../tests/material/lektion/baustelle.lektion).

## Die Datei

UTF-8, JSON, Endung `.lektion`, im selben Ordner wie das Notebook oder die SQL-Datei.

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `format` | ja | immer `"binf-lektion"` |
| `version` | ja | immer `1` |
| `titel` | | Name der Lektion |
| `notebook` | ja | Dateiname des Notebooks (`.ipynb`) oder der SQL-Datei (`.sql`) |
| `beginnt` | | nur SQL: `"leer"` oder `"datenbank"`, also womit die Datenbank anfängt. Ohne Angabe leer, wenn die SQL-Datei ihre Tabellen selbst anlegt |
| `ziele` | | Liste von Lernzielen |
| `auswertung` | | `true`: Nach einer Live-Runde bietet die BINF Bench an, Anzahlen und Anteile zu speichern |
| `schritte` | ja | Liste der Schritte, in dieser Reihenfolge |

## Ein Schritt

Pflicht sind nur `art` und `titel`. Alles andere ist freiwillig und lässt sich frei kombinieren.

| `art` | Was geschieht |
|---|---|
| `erklaeren` | Text und Code zeigen, Zeile für Zeile erklären. Mit `antworten` wird daraus eine Frage oder Umfrage |
| `vorhersagen` | erst überlegen, dann ausführen und vergleichen |
| `nachvollziehen` | zusehen, wie sich die Variablen ändern, nur Python |
| `werte` | eine Wertetabelle ausfüllen, nur Python |
| `ordnen` | gemischte Zeilen in die richtige Reihenfolge bringen |
| `fehler` | die fehlerhafte Zeile suchen und verbessern |
| `gemeinsam` | Code mit Lücken, die ihr zusammen füllt |
| `veraendern` | vorhandenen Code anpassen |
| `loesen` | selbst programmieren |

### Was zu sehen ist

| Feld | Bedeutung |
|---|---|
| `titel` | Überschrift des Schritts |
| `zellen` | Liste von Verweisen auf Zellen des Notebooks, siehe unten |
| `auftrag` | eigener Text in Markdown, wenn er nicht im Notebook steht |
| `start` | eigener Code, mit dem man beginnt |
| `merke` | ein Satz, der hängen bleiben soll, auch im Rückblick |

### IFC-Modell

Das Modell steht neben dem Notebook und beim Vorführen auf dem Beamer.

| Feld | Bedeutung |
|---|---|
| `modell` | Name einer `.ifc`-Datei aus demselben Ordner, oder eine Liste davon |
| `ansicht` | womit der Schritt beginnt: Blick, Schnitt, Farben, Ausgeblendetes. Entsteht im Formular mit „Ansicht einstellen …“. Aufbau: [entwickeln.md](entwickeln.md). Ohne sie ist das ganze Modell zu sehen |
| `werkzeuge` | was man am Modell tun darf: `waehlen`, `eigenschaften`, `uebersicht`, `schnitt`, `messen`, `farben`, `ausblenden`. Ohne Angabe die ersten drei |
| `gesucht` | Liste von GlobalIds. Man wählt Bauteile im Modell und lässt die Auswahl prüfen |

Beispiel: `{ "art": "loesen", "titel": "Tragende Wand", "auftrag": "Welche Wand trägt?", "modell": "haus.ifc", "gesucht": ["0vusBcb2z8FgdHq2ZzEmb8"] }`

### Andere Anwendungen der BINF Bench

| Feld | Bedeutung |
|---|---|
| `anwendung` | `{ "name": "ki-bilder", "datei": "risse.json", "start": { "station": "austricksen" } }`, statt eines IFC-Modells |

- `name`: bisher nur `ki-bilder`, „Bilder erkennen“ aus „KI erleben“. Adressen nimmt eine Lektion nicht an.
- `datei`: Fotosatz aus demselben Ordner. Ohne Angabe das mitgelieferte Beispiel.
- `start`: womit der Schritt beginnt. Entsteht im Formular mit „Anfang einstellen …“, von Hand genügt die Station (`malen`, `zeigen`, `lernen`, `hineinschauen`, `austricksen` oder `mitnehmen`). Ohne Angabe geht es dort weiter, wo der Schritt davor aufgehört hat.

Im Leeren Skript, im Selbststudium und in der Live-Runde stecken Modelle und Fotosätze im Notebook. Zusammen dürfen sie gepackt 8 MB haben, in der Live-Runde 5 MB.

### Fragen und Übungen

| Feld | Bedeutung |
|---|---|
| `frage` | die Frage |
| `antworten` | Liste von Antworten zur Auswahl. Ohne sie schreibt man die Vorhersage selbst |
| `richtig` | Nummer der richtigen Antwort, von 1 an. Ohne sie ist es eine Umfrage |
| `tabelle` | für `werte`: `{ "namen": ["a"], "zeilen": [{ "zeile": 1, "werte": ["3"] }] }`. `"–"` heißt: Die Variable gibt es hier noch nicht |
| `fehlerzeile` | für `fehler`: Nummer der Zeile, in der er steckt |
| `luecken` | für `gemeinsam`: `{ "von": 2, "bis": 3, "text": "für alle", "notiz": "nur für dich", "beginnt": "Anfang der Zeile" }` |
| `arbeitszeit` | Eigenarbeit in Minuten, beim Vorführen mit Uhr auf dem Beamer |

### Helfen und prüfen

| Feld | Bedeutung |
|---|---|
| `erklaerungen` | `{ "zeile": 3, "text": "…" }`, erscheinen einzeln. Ohne `zeile` gilt der Satz dem ganzen Code |
| `tipps` | Liste von Texten, einzeln aufdeckbar |
| `loesung` | Verweise auf Zellen mit der Lösung, bis zum Aufdecken verborgen |
| `code` | Lösung oder fertiger Code, wenn er nicht im Notebook steht. `loesung` geht vor |
| `pruefungen` | `{ "ausdruck": "beton(2)", "erwartet": "(0.6, 1.0, 0.4)", "hinweis": "…" }`. In SQL ist `ausdruck` eine Abfrage |

### Nur für die Lehrperson

| Feld | Bedeutung |
|---|---|
| `notiz` | steht in der Referentenansicht |
| `hinweise` | Liste von Texten, beim Vorführen auf Klick einzublenden |
| `varianten` | `{ "name": "Ohne return", "code": "…" }`, auf Klick in die Zelle und wieder zurück |
| `minuten` | geplante Dauer |

Diese Felder und die Lösungen stehen lesbar in der Datei. Gib Studierenden deshalb nie die `.lektion`, sondern „Leeres Skript“ oder „Fürs Selbststudium“.

### Verweise auf Zellen

`{ "zelle": 4, "beginnt": "print(" }`: die Nummer der Zelle, von 1 an, und der Anfang ihrer ersten Zeile (ohne Leerzeichen davor, höchstens 80 Zeichen). Ändert sich das Notebook, zählt der Anfang mehr als die Nummer. Bei SQL zählen Blöcke wie Zellen: Ein Block endet mit `;` und einer Leerzeile, ein Kommentar für sich ist Text.

## Was für künftige Erweiterungen gilt

1. Jede Lektion nach dieser Beschreibung bleibt gültig. Niemand muss etwas umwandeln.
2. Neues kommt nur als freiwilliges Feld dazu. Ohne das Feld verhält sich eine Lektion wie vorher.
3. Felder, die die BINF Bench nicht kennt, übergeht sie und behält sie beim Speichern.
4. `version` steigt nur, wenn eine ältere BINF Bench die Datei falsch verstehen würde. Sie lehnt sie dann mit einer verständlichen Meldung ab.
