# Einstellungen, Links und Dateien

## Adressen der Seite

| Adresse | Zweck |
|---|---|
| `index.html` | Startseite mit den Eingängen |
| `lab/index.html` | die Programmierumgebung |
| `workshop/index.html` | die Roboter-Umgebung |
| `roboter/raspbot_bench.py` | Programm für den Raspbot, siehe [roboter.md](roboter.md) |
| `ifc/` | die IFC-Modell-Umgebung |
| `ki/` | KI erleben |
| `geometrie/` | das Geometrie-Labor |
| `zwilling/` | die Zwillings-Werkstatt |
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
| `live=ID` | nimmt an einer Live-Runde teil |

An `workshop/index.html` gehen dieselben Zusätze, dazu `workshop=ID` mit einer `id` aus `workshops.json`.

### Zusätze im Link der IFC-Modell-Umgebung

Sie gehören an `ifc/`, zum Beispiel `ifc/?modell=https://raw.githubusercontent.com/name/repo/main/haus.ifc`.

| Zusatz | Wirkung |
|---|---|
| `beispiel` | öffnet das Beispielhaus |
| `eingebettet` | nur das Modell, als Fenster in einer anderen Seite von uns, siehe [Entwickeln](entwickeln.md#das-modell-in-eine-andere-seite-einbetten) |
| `modell=ADRESSE` | öffnet nach einer Rückfrage dieses Modell, mehrfach möglich. Der Server muss Zugriffe von anderen Seiten erlauben, GitHub tut das. |
| `uebung=ADRESSE` | öffnet nach derselben Rückfrage dieses Notebook unter „Programmieren“, ohne es auszuführen. Ohne `modell` kommt das Beispielhaus dazu. |
| `live=ID` | nimmt an einer Live-Runde teil |
| `verstehen` | öffnet „IFC verstehen“, mit `#3` am Ende gleich die dritte Übung |
| `verstehen=ADRESSE` | dasselbe mit eigenen Übungen von dort, nach einer Rückfrage |

### Zusätze im Link von „KI erleben“

Sie gehören an `ki/bilder/` oder `ki/sprache/`. An `ki/` führen sie zu den Bildern, damit ältere Links weiter gehen.

| Zusatz | Wirkung |
|---|---|
| `satz=ADRESSE` | lädt nach einer Rückfrage diesen Foto- oder Textsatz. Nur mit `https`, und der Server muss Zugriffe von anderen Seiten erlauben, GitHub tut das. |
| `modus=dozent` | schaltet in diesem Browser den Dozentenmodus ein |
| `eingebettet` | nur `ki/bilder/`: als Fenster in einer anderen Seite von uns, siehe [Entwickeln](entwickeln.md#bilder-erkennen-in-eine-andere-seite-einbetten) |

### Zusätze im Link des Geometrie-Labors

| Zusatz | Wirkung |
|---|---|
| `satz=ADRESSE` | lädt nach einer Rückfrage diese Inhalte. Nur mit `https`, und der Server muss Zugriffe von anderen Seiten erlauben, GitHub tut das. |
| `modus=dozent` | schaltet in diesem Browser den Dozentenmodus ein |
| `#3` am Ende | öffnet gleich das dritte Thema |

### Zusätze im Link der Zwillings-Werkstatt

Dieselben wie beim Geometrie-Labor: `satz=ADRESSE`, `modus=dozent` und `#3` für den dritten Fall.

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

JSON-Datei neben dem Notebook oder der SQL-Datei, nur für Lehrende. Normalerweise entsteht sie im Formular der Umgebung. Jedes Feld und die Regeln für Erweiterungen stehen in [lektion-format.md](lektion-format.md).

## Fotosätze für „KI erleben“ (.json)

Ein Fotosatz legt fest, was die KI lernt. Zusammenstellen lässt er sich im Dozentenmodus ohne diese Tabelle. Das Beispiel steht in [ki/bilder/beispiele/risse.json](../ki/bilder/beispiele/risse.json).

| Feld | Bedeutung |
|---|---|
| `format`, `version` | immer `"binf-ki-bilder"` und `1` |
| `titel` | höchstens 80 Zeichen |
| `gruppen` | genau zwei, die zweite ist die gesuchte. Je `name`, `bilder` (14 bis 300), freiwillig `mehrzahl` und `motiv`. Die letzten zwei Siebtel der Bilder dienen zum Prüfen. |
| `untergrund` | leere Flächen zum Bemalen, freiwillig |
| `fallen` | freiwillig. Entweder `motiv` (`riss`, `schatten`, `fuge`, `loch`, `gesicht`, wird gezeichnet) oder `name` und mindestens 5 `bilder`. `richtig` ist die Gruppe, in die es gehört, `0` oder `1`. |
| `stationen` | Auswahl aus `malen`, `zeigen`, `lernen`, `hineinschauen`, `austricksen`, `mitnehmen`. Ohne Angabe alle. |
| `texte` | freiwillig: `malen`, `untergrund`, `leicht`, `warum`, `abwaegen`, `verantworten` |
| `quelle`, `quelleLink` | Herkunft der Bilder |

Bilder stehen als `data:`-Adresse (JPEG, PNG oder WebP) in der Datei. Die KI sieht sie mit 32 × 32 Bildpunkten in Grau.

## Textsätze für „KI erleben“ (.json)

Ein Textsatz legt alle Sätze und Fragen in „Sprache“ fest. Zusammenstellen lässt er sich im Dozentenmodus. Das Beispiel steht in [ki/sprache/beispiele/bau.json](../ki/sprache/beispiele/bau.json). Listen haben 1 bis 30 Einträge mit höchstens 300 Zeichen, alle Felder sind nötig.

| Feld | Bedeutung |
|---|---|
| `format`, `version` | immer `"binf-ki-sprache"` und `1` |
| `titel` | höchstens 80 Zeichen |
| `raten` | Satzanfänge, das letzte Wort fehlt |
| `schreiben` | Anfänge zum Weiterschreiben |
| `ziele` | Wörter, zu denen man die KI bringen soll |
| `lerntext` | Text, aus dem die kleine KI lernt, höchstens 20.000 Zeichen |
| `saetze` | Sätze zum Hineinschauen |
| `woerter` | Wörter für „Was liegt nah beieinander?“ |
| `fragen` | je `anfang` und `wahr`, also was stimmt |
| `vergleiche` | je zwei Anfänge `a` und `b` |

## Datei mit Übungen für „IFC verstehen“

Eine `.json`-Datei. Am einfachsten entsteht sie im Dozentenmodus unter „Eigene Übungen“. Zeilennummern stehen immer ohne `#`. Alles außer `text` darf in einem Schritt fehlen.

| Feld | Inhalt |
|---|---|
| `format`, `version` | immer `"binf-ifc-verstehen"` und `1` |
| `titel`, `ueberschrift`, `text` | Name der Sammlung, Überschrift und Text der Übersicht |
| `modelle` | je Kürzel `{ name, text }` mit dem ganzen Text der IFC-Datei. Mitgeliefert sind `{ name, datei: "gartenhaus.ifc" }` und `formen.ifc`. |
| `kapitel` | Liste aus `titel`, `text` und `uebungen` |
| `uebungen` | Liste aus `titel`, `kurz`, `modell` (Kürzel), `schritte`, `mitnehmen` und `begriffe` (`wort`, `heisst`) |

| Feld in `schritte` | Inhalt |
|---|---|
| `text` | `**fett**`, `` `Code` `` und `#12` als Link auf diese Zeile. Ein Zeilenumbruch beginnt einen Absatz. |
| `zeilen` | markierte Zeilen, die erste ist gewählt |
| `netz` | Bild der Beziehungen als Liste von Spalten, `[[100], [510], [500]]`. Ohne Angabe sind die Nachbarn der gewählten Zeile zu sehen. |
| `hin` | Bauteile, auf die die Kamera zufährt |
| `neu` | `true` stellt vorher den ursprünglichen Text wieder her |
| `frage` | `frage`, `antworten` (zwei bis sechs), `richtig` (0 ist die erste), `danach` |
| `finde` | eine dieser Zeilen muss jemand anklicken, im Text oder im Modell |
| `ziele` | woran die Seite eine Änderung als gelöst erkennt, alle müssen stimmen |
| `loesung` | Liste aus `zeile` und `text`. Ein leerer Text löscht die Zeile, eine neue Nummer kommt dazu. |
| `tipp`, `danach` | Hilfe auf Klick, Text nach dem Lösen |

Ein Ziel nennt `zeile` mit `attribut` (bei Koordinaten dazu `stelle`, ab 1), `klasse` für deren Anzahl oder `bauteil` mit `satz` und `merkmal`. Dazu kommen `ist` (`genau`, `mindestens`, `hoechstens`, `enthaelt`, `ohne`, `fehlt`) und `wert`:

```json
{ "zeile": 206, "attribut": "Depth", "ist": "genau", "wert": 3 }
{ "zeile": 80, "attribut": "RelatedElements", "ist": "ohne", "wert": "#400" }
{ "bauteil": 100, "satz": "Pset_WallCommon", "merkmal": "FireRating", "ist": "genau", "wert": "F90" }
```

## Inhalte für das Geometrie-Labor (.json)

Die Datei legt fest, welche Themen es gibt und was darin gefragt wird. Zusammenstellen lässt sie sich im Dozentenmodus ohne diese Tabelle. Das Beispiel steht in [geometrie/public/beispiele/grundlagen.json](../geometrie/public/beispiele/grundlagen.json).

| Feld | Bedeutung |
|---|---|
| `format`, `version` | immer `"binf-geometrie"` und `1` |
| `titel`, `ueberschrift`, `text` | Name der Inhalte, Überschrift und Einleitung der Auswahl |
| `kapitel` | je `titel`, `text` und `blaetter`, das sind die Themen |

Ein Thema braucht nur `station`, alles andere ist freiwillig:

| Feld | Bedeutung |
|---|---|
| `station` | das Werkzeug: `netz`, `rundung`, `kurven`, `freiform`, `ziehen`, `verbinden`, `schnitt`, `bewegen`, `kette`, `exemplare`, `wand`, `treppe`, `darstellungen`, `ki` oder `werkstatt` |
| `titel`, `kurz`, `text` | Titel, Satz auf der Karte, Text im Bedienfeld |
| `zustand` | womit das Werkzeug beginnt. Was fehlt, kommt aus dem Code der Station (`start`), Unpassendes wird übergangen. |
| `varianten` | Beispiele zum Umschalten, je `name` und `zustand` |
| `vermuten` | `frage`, `antworten` (2 bis 6), `richtig` (0 ist die erste), `danach` |
| `aufgaben` | je `text`, `ziele`, `tipp`, `danach`. Ohne `ziele` prüft die Seite nichts und lässt gleich weitergehen. |
| `mitnehmen`, `begriffe` | Merksatz und Begriffe mit `wort` und `heisst` |

**Skizzen bei `ziehen` und `ki`:** `zustand` enthält `koerper` (der Reihe nach verrechnet), `jetzt` (welcher gewählt ist, ab 0) und `einheit` (`m` oder `mm`). Am einfachsten zeichnest du und nimmst „Stand als Anfang“. Je Körper:

| Feld | Bedeutung |
|---|---|
| `name`, `op`, `an` | Name, `plus`, `minus` oder `schnitt`, mitrechnen oder nicht |
| `art` | `extrusion`, `rotation`, `bahn` oder `loft`, dazu `laenge`, `neigung`, `oben`, `verdrehung`, `winkel`, `oberkante` |
| `richtung`, `x`, `y`, `z`, `w` | `hoch`, `vorn` oder `seite`, Lage und Drehung |
| `skizze`, `bahn`, `ende` | Skizzen mit `punkte`, `elemente` und `bedingungen` |

In einer Skizze ist Punkt 0 immer der Nullpunkt. Ein Element hat `art` (`linie`, `kreis`, `bogen`), `p` mit drei Nummern von Punkten (Linie: Anfang, Ende; Kreis: Mitte; Bogen: Mitte, Anfang, Ende gegen den Uhrzeiger; Leeres ist -1), `r` beim Kreis und `hilf` für Hilfslinien. Eine Bedingung hat `art`, `a` mit drei Nummern und `wert`. Welche es gibt und was sie brauchen, steht oben in `geometrie/src/skizze.ts`.

Ein Ziel ist `{ "wert": "volumen", "ist": "genau", "zahl": 3.3, "toleranz": 0.01 }`. `ist` kann `genau`, `mindestens` oder `hoechstens` sein. Welche Werte eine Station prüfen kann, zeigt die Auswahl im Dozentenmodus. Im Code stehen sie unter `werte`.

## Inhalte für die Zwillings-Werkstatt (.json)

Die Datei legt fest, welche Anwendungsfälle es gibt. Zusammenstellen lässt sie sich im Dozentenmodus ohne diese Tabelle. Das Beispiel steht in [zwilling/public/beispiele/grundlagen.json](../zwilling/public/beispiele/grundlagen.json). `format` ist `"binf-zwilling"`, `version` ist `1`. `titel`, `ueberschrift`, `text`, `kapitel`, `vermuten`, `aufgaben`, `mitnehmen` und `begriffe` funktionieren wie beim [Geometrie-Labor](#inhalte-für-das-geometrie-labor-json). Ein Fall in `blaetter` hat außerdem:

| Feld | Bedeutung |
|---|---|
| `titel` | nötig, alles andere ist freiwillig |
| `reiter` | sichtbare Bereiche: `messen`, `uebertragen`, `verstehen`, `erproben`. Der erste ist offen. |
| `ansicht` | `bauwerk` oder `netz` |
| `verdeckt` | `true`: Was passiert, bleibt geheim, bis die Diagnose steht |
| `zufall` | `true`: Jedes Mal ein anderer Fall mit den Sensoren aus `stand` |
| `diagnose` | wie `vermuten`, kommt nach den Aufgaben |
| `stand` | womit es losgeht, siehe unten. Unpassendes wird übergangen. |

| Feld in `stand` | Bedeutung |
|---|---|
| `bauwerk`, `jahreszeit`, `tage`, `saat` | `bruecke` oder `haus`, `winter` bis `herbst`, 20 bis 120 Tage, Zahl für den Zufall |
| `sensoren` | je `id`, `platz`, `groesse`, wahlweise eigenes `funk`, `intervall` und `roh` (Schwingung als Rohdaten) |
| `netz` | `funk` (`kabel`, `wlan`, `lora`, `mobil`), `sf` (7, 9, 12), `abstand` in km, `intervall` in Minuten (10, 60, 360, 1440), `format` (`json`, `kompakt`), `qos`, `puffer`, `sicher` |
| `deutung` | `art` (`fest`, `zwilling`), `lernen` in Tagen, `grenze`, `folge`, `quer`, `stumm`, `vorsicht` |
| `ereignisse` | je `art`, `tag`, `dauer`, `staerke` (1 ist üblich), `platz` oder `sensor`. Welche es gibt, steht unter `ARTEN` in `zwilling/src/welt.ts`. |
| `abo` | womit das Mithören beginnt, etwa `bruecke/feld2/#` |

Prüfbare Ziele wie `schaden`, `fehlalarme`, `kosten` oder `batterie` stehen unter `WERTE` in `zwilling/src/deutung.ts`.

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
