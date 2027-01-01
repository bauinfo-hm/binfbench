# Einstellungen, Links und Dateien

## Adressen der Seite

| Adresse | Zweck |
|---|---|
| `index.html` | Startseite mit den Eingängen |
| `lab/index.html` | die Programmierumgebung |
| `workshop/index.html` | die Workshops |
| `ifc/` | die IFC-Modell-Umgebung |
| `moodle.html` | Links für Moodle erzeugen |
| `installieren.html` | Anleitung zum Installieren, je nach Gerät |
| `impressum.html`, `datenschutz.html`, `lizenzen.html` | Rechtsseiten |
| `anmelden-gitlab.html`, `anmelden.html` | Rückweg nach der Anmeldung bei GitLab und Microsoft, nicht zum Aufrufen gedacht |

## Zusätze im Link

Sie gehören an `lab/index.html`, zum Beispiel `lab/index.html?kurs=crashkurs&ansicht=einfach`.

| Zusatz | Wirkung |
|---|---|
| `kurs=ID` | lädt den Kurs mit dieser `id` aus `kurse.json` |
| `repo=ADRESSE` | lädt ein Git-Repo. Steht es nicht in `kurse.json`, fragt die Umgebung beim ersten Mal nach. |
| `datei=PFAD` | öffnet danach diese Datei, Pfad innerhalb des Repos. Ohne Angabe gilt `start` des Kurses. |
| `path=PFAD` | öffnet eine Datei, die schon in der Umgebung liegt |
| `ansicht=einfach` oder `experte` | legt die Ansicht fest |
| `modus=dozent` | schaltet in diesem Browser den Dozentenmodus ein |
| `uebung=ADRESSE` | öffnet nach derselben Rückfrage dieses Notebook unter „Programmieren“, ohne es auszuführen. Ohne `modell` kommt das Beispielhaus dazu. |
| `live=ID` | nimmt an einer Live-Runde teil |

An `workshop/index.html` gehen dieselben Zusätze, dazu `workshop=ID` mit einer `id` aus `workshops.json`.

### Zusätze im Link der IFC-Modell-Umgebung

Sie gehören an `ifc/`, zum Beispiel `ifc/?modell=https://raw.githubusercontent.com/name/repo/main/haus.ifc`.

| Zusatz | Wirkung |
|---|---|
| `beispiel` | öffnet das Beispielhaus |
| `modell=ADRESSE` | öffnet nach einer Rückfrage dieses Modell, mehrfach möglich. Der Server muss Zugriffe von anderen Seiten erlauben, GitHub tut das. |
| `uebung=ADRESSE` | öffnet nach derselben Rückfrage dieses Notebook unter „Programmieren“, ohne es auszuführen. Ohne `modell` kommt das Beispielhaus dazu. |
| `live=ID` | nimmt an einer Live-Runde teil |

## jupyter-lite.json

Alles hier ist öffentlich lesbar. Eigene Felder unter `jupyter-config-data`:

| Feld | Bedeutung | Leer |
|---|---|---|
| `binfFeedback` | Adresse des Feedback-Dienstes | kein Knopf „Feedback“ |
| `binfLive` | Adresse des Dienstes für Live-Runden, ohne Schrägstrich am Ende | keine Live-Runden |
| `binfOnedriveApp` | Anwendungs-ID aus Microsoft Entra | keine Sicherung im OneDrive |
| `binfOnedriveMandant` | Verzeichnis-ID der Hochschule | nur zusammen mit der App-ID nötig |
| `contentsStorageName`, `settingsStorageName`, `workspacesStorageName` | Namen der Speicher im Browser | **Nie ändern.** Alle Studierenden fänden sonst eine leere Umgebung vor. |

`binfVersion` trägt der Bau selbst ein. `overrides.json` enthält Voreinstellungen von JupyterLab, zum Beispiel Sprache und Zeilennummern.

## kurse.json

`kurse` ist die Liste der Kurse, in der Reihenfolge der Startseite:

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | steht im Moodle-Link, später nicht mehr ändern |
| `name`, `beschreibung` | ja | Kurskarte |
| `repo` | ja | Adresse des Git-Repos, mit `https://` |
| `start` | | Notebook, das sich nach dem Laden öffnet |
| `von`, `fach`, `zugang` | | weitere Zeilen der Kurskarte |

`anmeldung` ordnet einem GitLab-Server die Application ID zu. Sie ist nicht geheim.

`hinweise` beschreibt je Server, was Studierende wissen müssen:

| Feld | Bedeutung |
|---|---|
| `name` | so heißt der Server in Meldungen |
| `anmelden` | Liste der Schritte auf der Anmeldeseite |
| `nichtErreichbar` | was zu tun ist, wenn er nicht antwortet |
| `aktuell` | vorübergehende Einschränkung mit `text` und `bis` (JJJJ-MM-TT), verschwindet danach von selbst |
| `links` | weiterführende Links mit `text` und `url` |

## workshops/workshops.json

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | steht im Moodle-Link, später nicht mehr ändern |
| `name`, `beschreibung` | ja | Karte in der Workshop-Auswahl |
| `ordner` | ja | Ordner unter `workshops/` und in den Dateien der Studierenden |
| `start` | ja | Notebook, das sich öffnet |
| `dateien` | ja | alle Notebooks, die Studierende bekommen |
| `lehrende` | | Notebook, das nur im Dozentenmodus angeboten wird. Im öffentlichen Repo ist es trotzdem lesbar. |
| `von`, `fach`, `hinweis` | | weitere Zeilen der Karte |

Ändert sich ein Notebook hier, bekommen es alle neu, die ihres noch nicht bearbeitet haben. Alle anderen sehen einen Hinweis und behalten ihre Arbeit.

Das Fenster „Parcours“ öffnet sich bei jedem Notebook mit `from raspbot import …`.

## Lektionen (.lektion)

JSON-Datei neben dem Notebook, mit demselben Namen, nur für Lehrende. Normalerweise entsteht sie im Formular der Umgebung. Verbindlich ist `extensions/lektion/src/format.ts`, dort ist jedes Feld erklärt.

```json
{
  "format": "binf-lektion",
  "version": 1,
  "titel": "Funktionen",
  "notebook": "04_python_funktionen.ipynb",
  "ziele": ["eine Funktion schreiben und aufrufen"],
  "schritte": [
    {
      "art": "vorhersagen",
      "titel": "Definieren ist nicht aufrufen",
      "zellen": [{ "zelle": 2, "beginnt": "def printHello():" }],
      "frage": "Was siehst du, wenn du nur diese Zelle ausführst?",
      "antworten": ["Den Text", "Nichts", "Eine Fehlermeldung"],
      "richtig": 2,
      "minuten": 3,
      "notiz": "Nur in der Referentenansicht zu sehen."
    }
  ]
}
```

- `art`: `erklaeren`, `vorhersagen`, `nachvollziehen`, `werte`, `ordnen`, `fehler`, `gemeinsam`, `veraendern` oder `loesen`.
- `zelle` und `richtig` zählen von 1 an. `beginnt` ist der Anfang der Zelle, damit sie nach Änderungen am Notebook wiedergefunden wird.
- Eine Umfrage ohne richtige Antwort ist ein Schritt `erklaeren` mit `antworten`, aber ohne `richtig`.
- Notizen und Lösungen stehen lesbar in der Datei. Zum Weitergeben „Leeres Skript“ oder „Fürs Selbststudium“ erzeugen.

In SQL steht unter `notebook` der Name der SQL-Datei. `"beginnt": "leer"` oder `"datenbank"` legt fest, womit die Datenbank anfängt.

Vollständige Beispiele liegen in `tests/material/lektion`, `baustelle.sql` ist das für SQL.

## Weitere Dateien in der Umgebung

| Datei | Zweck |
|---|---|
| `.sql` mit `-- Datenbank: name.db` in der ersten Zeile | SQL-Dokument und die Datenbank dazu |
| `…_meine_lektion.ipynb`, `…_vorfuehrung.ipynb` | Arbeitsfassungen einer Lektion beim Ausprobieren und Vorführen, das Original bleibt unverändert |
| `…_arbeit.db` | Datenbank einer Lektion in SQL beim Ausprobieren und Vorführen |
| `…_neu…` | neue Fassung aus dem Kurs, wenn jemand die eigene Datei geändert hat |
| `Meine Aufgaben.ipynb` | Aufgaben aus „KI fragen“, „Üben“ |
| `BINF-Sicherung_….zip` | Sicherung eigener und geänderter Dateien |
| `.binf-git.json` | versteckt im Kursordner: woher das Material kommt und Prüfsummen für den Abgleich |
