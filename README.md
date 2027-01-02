# BINF Bench

Programmierumgebung für Bauinformatik 1 und 2 im Browser: https://bauinfo-hm.github.io/binfbench/

Notebooks, Python, Terminal und Debugger laufen vollständig auf dem Rechner der Studierenden. Es gibt keinen Rechenserver und keine Anmeldung. GitHub Pages liefert nur Dateien aus.

Diese Seite beschreibt alle Funktionen. Anleitungen stehen im Ordner [docs](docs/README.md):

- **[Für Lehrende](docs/lehrende.md): vom eigenen Notebook zur Vorlesung, Schritt für Schritt**
- [Aufbau und Entscheidungen](docs/aufbau.md): wie alles zusammenhängt und warum
- [Einrichten](docs/einrichten.md): eine eigene BINF Bench aufsetzen
- [Betrieb](docs/betrieb.md): veröffentlichen, Einstellungen bei GitHub, regelmäßige Aufgaben, Störungen
- [Entwickeln](docs/entwickeln.md): bauen, testen, Pakete und Funktionen ergänzen
- [Nachschlagen](docs/nachschlagen.md): Einstellungen, Zusätze im Link, Dateiformate
- [Dienste](docs/dienste.md): Schnittstellen für Feedback und Live-Runden

## In Moodle einbinden

1. Öffne [Links für Moodle](https://bauinfo-hm.github.io/binfbench/moodle.html).
2. Wähle einen Kurs aus oder trage die Adresse eines öffentlichen Git-Repos ein und, wenn du magst, das Notebook, das sich gleich öffnen soll. Ohne Repo öffnet der Link die leere Umgebung.
3. Kopiere die Adresse und lege in Moodle eine Aktivität „Link/URL“ damit an.
4. Studierende sehen zuerst die einfache Ansicht mit dem Nötigsten. Der Knopf „Expertenansicht“ oben rechts zeigt das volle Jupyter. Der Linkgenerator kann eine Ansicht fest vorgeben.
5. Wähle unter „Darstellung“ die Option „Neues Fenster“. In Moodle eingebettet trennen Browser den Speicher ab, und Dateien können verloren gehen.

Der erste Klick lädt das Material in den Browser. Spätere Klicks holen Neues nach. Wer eine Datei selbst geändert hat, behält sie, und die neue Fassung liegt mit `_neu` im Namen daneben.

## Als App installieren

Die BINF Bench lässt sich auf Windows, Mac, Linux, Android, iPhone und iPad als App mit eigenem Symbol und Fenster installieren, ohne App Store und ohne Konto. Für Moodle gibt es dazu eine Seite, die Gerät und Browser erkennt und nur die passenden Schritte zeigt: https://bauinfo-hm.github.io/binfbench/installieren.html

- In der Umgebung steht derselbe Weg unter „Mehr“ und auf der Startseite. Chrome und Edge installieren mit einem Klick.
- Beim ersten Öffnen legt die App eine Kopie der Grundausstattung an (Oberfläche, Python, numpy, pandas, matplotlib) und startet danach auch ohne Internet. Die übrigen Pakete kommen auf dem Computer im Hintergrund dazu, auf dem Handy beim ersten Benutzen oder über „Mehr“, „Alle Pakete für unterwegs laden“.
- Mit Internet fragt die App bei jedem Start nach der neuesten Version. In einer offenen App erscheint wie im Browser „Neue Version laden“.
- Auf iPhone, iPad und in Safari auf dem Mac hat die App einen eigenen Speicher und beginnt leer. Eigene Dateien nimmt man mit „Sichern“ und „Sicherung laden“ mit.
- Texte und Geräteerkennung stehen in `seite/installieren.js`, das Anlegen der Kopie in `extension/src/app.ts`, der Start daraus in `seite/offline.js`. Was zur Grundausstattung gehört, legt `werkzeuge/version.py` fest.

## Kurse pflegen

Die Kurse auf der Startseite stehen in [kurse.json](kurse.json). Du kannst die Datei direkt auf GitHub mit dem Stift bearbeiten. Nach ein bis zwei Minuten ist die Änderung online, ein Tippfehler stoppt die Veröffentlichung mit einer Fehlermeldung unter „Actions“.

```json
{
  "id": "crashkurs",
  "name": "Python-Crashkurs",
  "von": "von Prof. Preidel",
  "fach": "Bauinformatik 1 und Bauinformatik 2",
  "beschreibung": "Ein Satz, worum es geht.",
  "zugang": "Nur für Studierende der Hochschule München.",
  "repo": "https://gitlab.lrz.de/cpreidel/python_crashkurs",
  "start": "01_basics/01_python_einfuehrung.ipynb"
}
```

- `id` steht im Moodle-Link (`?kurs=crashkurs`) und sollte sich nicht mehr ändern. `start` ist das Notebook, das sich nach dem Laden öffnet, und darf fehlen.
- `von`, `fach` und `zugang` stehen auf der Kurskarte und dürfen fehlen. `zugang` ist nur ein Hinweis, wer den Kurs wirklich sieht, regelst du im Repo.
- Ein Kurs liegt nur einmal in der Umgebung. Wer ihn noch einmal lädt, auch mit `git clone` oder über einen Link, bekommt den vorhandenen Ordner aktualisiert.
- Öffentliche Repos laden ohne Anmeldung. Für andere siehe [Kurse mit Anmeldung](#kurse-mit-anmeldung).
- Neues Material lädst du wie gewohnt in dieses Repo. Studierende bekommen es beim nächsten Öffnen von selbst. Was sie bearbeitet haben, bleibt, und die neue Fassung liegt mit `_neu` im Namen daneben.
- Dateien über 5 MB laden im Hintergrund nach, Dateien über 50 MB gar nicht.

### Kurse mit Anmeldung

Kurse auf einem GitLab-Server müssen nicht öffentlich sein. Die BINF Bench fragt dann beim Laden nach der Anmeldung, und nur dann. Studierende melden sich beim GitLab selbst an, die BINF Bench sieht kein Passwort. Dafür braucht es einmal je Server eine Anwendung in GitLab:

1. In GitLab auf dein Profilbild, „Edit profile“, dann „Access“ und „Applications“ (in älteren Fassungen direkt „Applications“), „Add new application“.
2. Name: `BINF Bench`. Redirect URI: `https://bauinfo-hm.github.io/binfbench/anmelden-gitlab.html`.
3. Den Haken bei „Confidential“ entfernen, bei den Scopes nur `read_api` setzen, speichern.
4. Die „Application ID“ in `kurse.json` unter `anmeldung` beim Server eintragen. Sie ist nicht geheim. Das „Secret“ wird nicht gebraucht und gehört nicht ins Repo.
5. Das Kurs-Repo in GitLab unter Settings, General, Visibility auf „Internal“ stellen. Dann können es alle lesen, die sich dort anmelden dürfen und nicht als extern geführt werden. Das sind laut LRZ über 100.000 Personen an mehreren Münchner Hochschulen, nicht nur die HM. Bei „Private“ sehen es nur Mitglieder, du musst die Studierenden also selbst eintragen, am besten in einer Gruppe.

### Wenn ein Server nicht antwortet

Das LRZ-GitLab ist zeitweise nur im Netz der Hochschule oder mit VPN erreichbar. Die BINF Bench wartet höchstens 12 Sekunden auf eine Antwort und sagt dann, was zu tun ist. Die Texte dafür und die Schritte zur Anmeldung stehen in `kurse.json` unter `hinweise`. Eine vorübergehende Einschränkung trägst du dort unter `aktuell` ein. Sie verschwindet nach dem Tag `bis` von selbst.

Als Ausweg kannst du das Kursmaterial als ZIP in Moodle stellen: im GitLab-Repo auf „Code“, dann „zip“. Studierende öffnen es ohne Anmeldung über „ZIP öffnen“ in der Fehlermeldung oder über „Laden“. Es landet im selben Kursordner wie sonst, eigene Änderungen bleiben, und der nächste Abgleich mit GitLab macht dort weiter.

## Roboter-Umgebung

Neben der Programmierumgebung gibt es auf der Startseite die Roboter-Umgebung, in derselben Oberfläche, aber mit getrennten Dateien.

Darin liegt der Robotik-Workshop, die Modularbeit in Bauinformatik 2. Studierende programmieren im Notebook einen Inspektionsrover. Im Fenster „Parcours“ sehen sie jede Fahrt, können zurückspulen und an jeder Stelle nachsehen, was der Rover gemessen hat.

| Befehl | Was er tut |
|---|---|
| `fahren(run)` | fährt eine Runde auf der eigenen Strecke, mit `strecke=42` auf einer anderen |
| `testen(run)` | fährt die Strecken 1, 2, 3, 42 und 2026 nacheinander |
| `abgabe(run)` | schreibt `controller.py` aus der Zelle mit `run` und prüft, ob sie für sich allein läuft |
| `strecke_zeigen()` | zeigt die Strecke, ohne zu fahren |

Dasselbe Programm fährt danach auf einem echten Raspbot V2, auch ohne Internet: [Echte Raspbots anschließen](docs/roboter.md).

Direktlink für Moodle: `workshop/index.html?workshop=robotik`. Wie Lehrende damit arbeiten, steht in der [Anleitung für Lehrende](docs/lehrende.md#8-den-robotik-workshop-einsetzen).

## Git im Terminal

```
git clone https://github.com/name/repo
cd repo
git pull
git status
```

`help` zeigt alle Befehle. Dasselbe wie `git clone` macht der Knopf „Git-Repo“ oben rechts.

- Es gehen öffentliche Repos auf GitHub und auf GitLab-Servern, die Zugriffe aus dem Browser erlauben, nach der Anmeldung auch andere Repos auf eingetragenen GitLab-Servern. `git push` geht nicht, die BINF Bench darf nur lesen.
- Dateien über 50 MB und versteckte Dateien werden nicht geladen.
- GitHub erlaubt je Internetanschluss 60 Abfragen pro Stunde. Darüber kommt die Dateiliste von jsDelivr und kann einige Stunden alt sein. Lade neues Material deshalb am Vortag hoch.

## Programmieren mit Blöcken

Der Knopf „Blöcke“ zeigt die gewählte Codezelle als Blöcke, wie bei Scratch. Der Python-Code steht daneben.

- Beide Seiten gehören zusammen: Ein verschobener Block ändert den Code, getippter Code ändert die Blöcke. „Nur Blöcke“, „Beides“ und „Nur Python“ schalten um.
- Ein Klick auf einen Block markiert seine Zeile im Code und umgekehrt. Der Debugger zeigt den Block, der gerade an der Reihe ist.
- Code ohne eigenen Block, zum Beispiel `[x ** 2 for x in liste]`, steht wörtlich in einem grauen Python-Block. Es geht nichts verloren.
- Bei einem Schreibfehler im Code warten die Blöcke, bis er behoben ist.
- Die Ansicht wird im Notebook gespeichert. So lassen sich Aufgaben vorbereiten, die sich gleich als Blöcke öffnen.

## Lektionen: Notebooks Schritt für Schritt

Eine Lektion ist eine Datei neben dem Notebook, mit demselben Namen und der Endung `.lektion`. Sie legt fest, in welchen Schritten man durch das Notebook geht. Damit genügt eine Fassung des Notebooks. Das Original ändert sich nie.

Die `.lektion` ist nur für Lehrende. Studierende bekommen ein Notebook, das die Schritte schon enthält, siehe „Weitergeben“. Ins Kurs-Repo gehört also dieses Notebook, nicht die Lektion und nicht das Original mit den Lösungen. Ohne Dozentenmodus lässt sich eine `.lektion` nicht starten.

Jeder Schritt hat eine Art:

| Art | Was Studierende tun |
|---|---|
| Erklären | Code lesen, Zeile für Zeile erklärt |
| Vorhersagen | überlegen, was herauskommt, dann ausführen |
| Nachvollziehen | im Debugger zusehen, wie sich Variablen ändern |
| Werte eintragen | selbst festhalten, was nach jeder Zeile in den Variablen steht |
| Zeilen ordnen | gemischte Zeilen in die richtige Reihenfolge bringen |
| Fehler finden | die falsche Zeile suchen, verbessern und prüfen |
| Gemeinsam programmieren | Lücken im Code zusammen mit der Lehrperson füllen |
| Verändern | vorhandenen Code anpassen |
| Selbst lösen | Aufgabe zerlegen und selbst programmieren |

Dazu kommen je nach Bedarf Antworten zur Auswahl, Erklärungen zu einzelnen Zeilen, Tipps, Prüfungen, Varianten des Codes und ein Merksatz.

### Für Lehrende

Zum Einstieg gibt es eine [Anleitung für Lehrende](docs/lehrende.md), hier stehen die Einzelheiten.

Alles für Lehrende erscheint erst im Dozentenmodus, auch der Hinweis, dass es zu einem Notebook eine Lektion gibt. Man schaltet ihn unter „Mehr“ ein und aus oder öffnet einmal https://bauinfo-hm.github.io/binfbench/lab/index.html?modus=dozent. Er gilt dann für diesen Browser und, bei Chrome und Edge, auch für die daraus installierte App. Ohne ihn sieht man nur den Schalter. Er ist kein Schutz, sondern hält die Ansicht der Studierenden einfach.

1. Notebook öffnen, „Mehr“, „Lektion zu diesem Notebook …“. Ein Vorschlag für die Schritte steht schon da.
2. Schritte im Formular anpassen, dazu Notizen, geplante Minuten, Varianten und Hinweise zum Einblenden. Mit „Eigenarbeit in Minuten“ startet beim Vorführen eine Uhr auf dem Beamer, sobald man „Weiter“ drückt. Das nächste „Weiter“ beendet sie. Im Selbststudium steht die Zeit als Richtwert da.
3. Den Bildschirm auf „Erweitern“ stellen, nicht auf „Duplizieren“, dann „Vorführen“. Eine Skizze zeigt die Bildschirme, dort wählt man, wo die Studierenden zusehen und wo die Referentenansicht steht. Der erste Klick auf „Weiter“ macht das Bild für die Studierenden zum Vollbild. Unter „Bildschirme“ lässt es sich jederzeit ändern. Das geht in Chrome und Edge. Firefox und Safari verraten die Bildschirme nicht, dort zieht man das Fenster auf den Beamer und klickt darin. „Vorführen auf einem Bildschirm“ zeigt stattdessen alles groß und ohne Notizen.
4. Die Knöpfe der Referentenansicht sind Piktogramme, beim Zeigen mit der Maus erscheint, was sie tun.
5. Am Ende „Mitschrift herunterladen“: ein gewöhnliches Notebook mit allem, was zu sehen war, auch dem live geschriebenen Code.

Dein Notebook gibt vor, was die Studierenden sehen: Rollst du, rollt der Beamer mit, die oberste Zeile ist in beiden Fenstern dieselbe. Passt wegen der größeren Schrift weniger auf den Beamer, zeigt eine gestrichelte Linie in deinem Notebook, wo das Bild dort endet. Fragen und Antworten werden so weit verkleinert, bis sie ganz auf den Beamer passen.

Weiter und zurück geht es mit Bild ab und Bild auf, also auch mit einem Presenter. B schaltet den Beamer schwarz.

**Der vorgeführte Tab:** Was gerade auf dem Beamer ist, erkennt man am blauen Tab mit dem Beamer-Zeichen. Liegt ein anderer Tab darüber, sagt das die Referentenansicht, und „Zurück zur Vorführung“ holt die Lektion wieder nach vorn.

**Gemeinsam programmieren:** Im Formular klickt man die Zeilen an, die erst in der Vorlesung entstehen, und beschreibt, was dort hineinkommt. Auf dem Beamer und im Skript der Studierenden steht an der Stelle „# Lücke 2: …“, den Code sieht nur die Referentenansicht. „Weiter“ springt zur nächsten Lücke und markiert sie. Dort stehen die Musterlösung und die eigene Erklärung dazu. Ob man selbst tippt oder die Lösung einsetzt, entscheidet man in dem Moment: Das nächste „Weiter“ füllt eine leere Lücke, der Knopf daneben ersetzt auch einen angefangenen Versuch, „Alle füllen“ erledigt den Rest auf einmal. In SQL (`%%sql` oder eine Abfrage in dreifachen Anführungszeichen) heißt die Markierung „-- Lücke 2: …“, damit die Abfrage nach dem Füllen läuft.

**Weitergeben:** Lösungen und Notizen stehen lesbar in der Lektion und im Original-Notebook. Für Studierende lädt man auf der Seite der Lektion eines von zwei Notebooks herunter:

- „Leeres Skript“ für die Vorlesung: mit denselben Schritten und Lücken wie auf dem Beamer. Lösungen, Inhalte der Lücken und Notizen fehlen auch im Text der Datei. Nur „Zeilen ordnen“ und „Werte eintragen“ enthalten, womit sie prüfen.
- „Fürs Selbststudium“: mit allen Schritten, ohne Notizen, Hinweise und Zeitplan. Lösungen lassen sich darin aufdecken, stehen also auch in der Datei.

### Lektionen in SQL

Grundlage ist eine gewöhnliche SQL-Datei, gerechnet wird direkt in der Datenbank, ohne Python. Rechts neben dem SQL steht immer die Datenbank, im Programmierfenster und auf dem Beamer: alle Tabellen mit ihren Zeilen oder die Beziehungen dazwischen. Nach jeder Anweisung ist Neues grün, Geändertes gelb und Gelöschtes durchgestrichen. Die Referentenansicht hat dafür zwei Piktogramme, „Tabellen“ und „Beziehungen“.

- SQL-Datei öffnen, „Mehr“, „Lektion zu dieser SQL-Datei …“. Alles Weitere ist wie bei Notebooks.
- Eine Leerzeile nach dem Semikolon trennt die Teile, die man im Formular auswählt. Ein Kommentar, der für sich allein steht (`/* … */`), erscheint als Text, auch mit Überschriften in Markdown.
- Jeder Lauf beginnt auf demselben Stand: leer, wenn die SQL-Datei ihre Tabellen selbst anlegt, sonst mit dem Inhalt der Datenbank daneben. Umstellen lässt sich das im Formular. Gearbeitet wird in einer eigenen Datei (`…_arbeit.db`), das Original bleibt unberührt.
- Führt man ein `INSERT` oder `UPDATE` noch einmal aus, geht die Datenbank vorher auf den Stand vor dieser Zelle zurück. Springt man zu einem späteren Schritt, läuft der Code davor von selbst, für offene Aufgaben die Lösung. „Zurücksetzen“ stellt den Stand vor dem Schritt wieder her.
- „Prüfen“ braucht nur eine Lösung: Verglichen wird, was herauskommt, oder bei Änderungen der Inhalt der Tabellen. Es zählt also nicht, wie jemand die Abfrage schreibt.
- „Leeres Skript“ und die Mitschrift sind SQL-Dateien. „Fürs Selbststudium“ und das Material der Live-Runde bringen die Datenbank daneben mit.
- „Nachvollziehen“ und „Werte eintragen“ gibt es nur in Python. Die Datenbank darf höchstens 3 MB groß sein.

### Live-Runde

In der Vorlesung alle mitmachen lassen, freiwillig und ohne Namen. Das Piktogramm „Live-Runde starten“ in der Referentenansicht fragt einmal nach dem Dozentenschlüssel und zeigt dann QR-Code und ID groß auf dem Beamer, später klein in der Ecke.

- Studierende nehmen am Handy teil (QR-Code) oder in der Bench über den Knopf „Live“ oben (auf dem Handy unten, in der Expertenansicht über die Befehlspalette) oder einen Link mit `?live=ID`. Rechts öffnet sich dann die Seitenleiste, auf dem Handy unten eine schmale Leiste, in der ein Tipp auf „Notebook“ die Auswahl zum Mitgehen öffnet. Das eigene Notebook bleibt offen.
- Jeder Schritt mit Antworten lässt sich mit „Abstimmen lassen“ zur Frage machen, auch eine Umfrage ohne richtige Antwort. Zeilen ordnen, Werte eintragen und Fehler finden lösen alle in der Seitenleiste, bei den anderen Aufgaben melden sie „Ich bin fertig“. Zeilen ordnen und Werte eintragen gehen nur in der Bench, nicht auf der Handyseite. Das Ergebnis steht erst nach dem Schließen auf dem Beamer, die richtige Antwort erst mit der Auflösung.
- Wer beitritt, wird gefragt: „Möchtest du das Notebook laden?“ Es kommt ohne Lösungen und Notizen, die `.lektion` bleibt bei der Lehrperson. Was verteilt wird, auch weitere Dateien, ändert sie unter „Ändern“. Wer später kommt, bekommt dasselbe. Was jemand schon bearbeitet hat, wird nie überschrieben, eine neue Fassung liegt daneben. Alles steht im Ordner `Live-Material`.
- Danach entscheiden Studierende selbst und jederzeit neu: „Folgen“ holt Code, Schritt und Zeile von vorn von selbst ins Notebook. Ob jemand dabei Blöcke oder Python sieht, stellt jede Person nur bei sich ein, auch in den Blöcken ist die Stelle von vorn markiert. Bei „Selbst programmieren“ ändert sich nichts von selbst, unter jeder Zelle lässt sich ansehen und übernehmen, was vorn steht.
- Steht irgendwo etwas anderes als vorn, sagt die Seitenleiste, in wie vielen Zellen. „Unterschiede ansehen“ ändert nichts und zeigt darin nur die abweichenden Zeilen. „Übernehmen und ausführen“ holt genau diese Zellen, einzeln oder alle auf einmal, und führt sie aus. Was sie aus früherem Code brauchen, läuft unsichtbar mit. Eigene Lösungen zählen nicht, solange die Aufgabe vorn noch offen ist.
- „Auf Stand bringen“ gleicht das Notebook dem an, was vorn zu sehen ist. Weicht eigener Code ab, kommt vorher eine Warnung, und er bleibt als Kopie darunter (mit `#` davor, läuft nicht mit). Noch offene Lücken kommen ohne Lösung. Ausgeführt wird nichts ohne Klick, „Früheren Code ausführen“ holt den Code früherer Schritte nach.
- Gehört die ID zu einer Runde in der IFC-Modell-Umgebung, führt ein Knopf dorthin.
- Kommentare sind anonymer Text bis 200 Zeichen, den nur die Referentenansicht zeigt. Ein Filter hält Beleidigungen, Links und Nummern ab, erkennt aber nicht alles. „Ausschalten“ daneben stellt sie für alle ab, „Einschalten“ wieder an.
- Höchstens 50 Personen je Runde, Laptops und Handys werden getrennt gezählt.
- Vier feste Rückmeldungen, zum Beispiel „Ich komme nicht mit“, sieht nur die Referentenansicht, als Anzahl und höchstens zwei Minuten lang.
- Die „Live-Ansicht“ in der Referentenansicht zeigt alle Fragen der Runde mit Ergebnis und bei welchem Schritt welche Rückmeldungen kamen.
- Der Punkt am Piktogramm zeigt, ob der Dienst läuft und das Netz ihn durchlässt: grün bereit, rot mit Ausrufezeichen nicht. Der Tooltip nennt den Grund. Geprüft wird jede Minute, ohne eine Runde anzulegen.
- Übertragen werden von Studierenden nur kurze feste Zeichen (`umfrage.ts`): Buchstaben, Zeilennummern, je Tabellenfeld stimmt oder nicht, „fertig“, diese Rückmeldungen, eine Zufallsnummer des Fensters und abgesendete Kommentare. Von der Lehrperson die Aufgabe, das Notebook und der Code, der vorn zu sehen ist. Kein Code der Studierenden, keine Dateien, kein Name. Der Dienst speichert nichts davon auf der Platte.
- Ohne Verbindung läuft die Vorführung normal weiter. Mit ihrem Ende ist die Runde gelöscht.

Der Dienst dazu läuft auf einem Server des iabi e.V. Seine Adresse steht in der `jupyter-lite.json` unter `binfLive`. Ist sie leer, ist von alldem nichts zu sehen. Code: `live.ts` (Lehrperson), `teilnehmen.ts` (Studierende), `umfrage.ts` (Fragen und Auswertung), `material.ts` (Notebook verteilen), `mitgehen.ts` und `stand.ts` (Folgen und auf Stand bringen), `leitung.ts` (Verbindung). Tests: `tests/umfrage.mjs`, `tests/live.spec.mjs`.

### Aufbau

`extensions/lektion/src/format.ts` beschreibt das Format und baut daraus das Arbeits-Notebook, `ablauf.ts` geht die Schritte durch, `uebungen.ts` enthält die Übungen zum Anfassen, `luecken.ts` das Leeren und Füllen von Lücken, `publikum.ts` spiegelt sie in das Fenster für den Beamer, `gleichlauf.ts` ordnet die Stellen beider Fenster einander zu, `regie.ts` ist die Referentenansicht, `bildschirme.ts` die Auswahl der Bildschirme. Für SQL liest `sql.ts` die SQL-Datei und vergleicht Ergebnisse, `extensions/sql/src/lektion.ts` rechnet, `bild.ts` zeigt die Datenbank. Der Selbstcheck liegt in `pakete/binf/src/binf/lektion.py`. Eine Zelle wird über ihre Nummer und ihren Anfang gefunden, kleine Änderungen am Notebook stören also nicht. Ein Beispiel liegt in `tests/material/lektion`.

## SQL und Datenbanken

Der Start-Knopf „SQL und Datenbanken“ legt eine SQL-Datei an (`.sql`). Links stehen die Tabellen, oben das SQL, unten das Ergebnis. Umschalt+Enter führt die Anweisung am Cursor aus. Anlegen geht auch per Rechtsklick in der Dateiliste: „Neue SQL-Datei“ und „Neue Datenbank“.

- Die Datenbank ist eine SQLite-Datei (`.db`, `.sqlite`) in der Dateiliste. Ein Doppelklick zeigt ihre Tabellen, Werte lassen sich dort direkt ändern, und das passende SQL steht dabei.
- Welche Datenbank zu einer SQL-Datei gehört, steht in ihrer ersten Zeile: `-- Datenbank: baustelle.db`. Aufgaben lassen sich so als `.sql` mit oder ohne `.db` ins Kurs-Repo legen. Fehlt die Datei, entsteht sie mit der ersten Änderung.
- Dieselbe Datei geht in Python mit `sqlite3`, pandas oder `%sql`. Änderungen kommen nach jedem `commit()` auf der anderen Seite an.
- Eine TinyDB-Datei namens `db.json` öffnet sich ebenfalls als Tabellen, nur zum Ansehen und Abfragen. Bei anderen Namen: Rechtsklick, „Öffnen mit“, „TinyDB als Tabellen“.
- „Rückgängig“ nimmt die letzten Änderungen an der Datenbank zurück, solange sie geöffnet ist.
- Wie in Python prüft SQLite Fremdschlüssel erst nach `PRAGMA foreign_keys = ON;`. Datenbanken auf einem Server (MySQL, PostgreSQL) erreicht der Browser nicht.

## IFC-Modell-Umgebung

Unter https://bauinfo-hm.github.io/binfbench/ifc/ lassen sich IFC-Modelle ansehen, prüfen und gemeinsam durchgehen, ohne Programm und ohne Anmeldung. Sie ist eine eigene Seite neben der Programmierumgebung und lädt nur, wenn man sie öffnet. Gerechnet und gezeichnet wird auf dem eigenen Gerät (WebAssembly und WebGL), die Modelle bleiben dort.

| Bereich | Was geht |
|---|---|
| Aufbau | ein oder mehrere Modelle öffnen (`.ifc`, `.ifczip`, IFC2x3 bis IFC4.3), nach Geschoss oder Bauteilart durchgehen, suchen, ein- und ausblenden |
| Eigenschaften | alles, was die Datei über das gewählte Bauteil weiß, deutsch und mit dem Namen aus IFC. „So steht es in der Datei“ zeigt die Zeile selbst, mit Zeilennummer und anklickbaren Verweisen. |
| Werkzeuge | Hinzoomen, Ausblenden, Nur das, Durchsicht, Messen, Einfärben nach Bauteilart, Geschoss, Material, Modell, Feuerwiderstand, tragend, außen. Der Würfel oben rechts und die Tasten 1 bis 6 zeigen das Modell von einer Seite. |
| Schnitt | waagrecht, längs oder quer, mit schraffierten Schnittflächen. Verschieben geht am Griff im Modell, am Regler oder mit einem Klick auf ein Geschoss. „Zeichnung“ macht daraus einen Grundriss oder Schnitt im Maßstab als SVG auf A3. |
| Prüfen: Modell-Check | acht häufige Fehler, gleich beim Öffnen von „Prüfen“, etwa doppelte Bauteile, fehlendes Geschoss, fehlende Eigenschaften, mit Erklärung und Abhilfe |
| Prüfen: Anforderungen | eine IDS-Datei prüfen und das Ergebnis einfärben, Anforderungen im Formular selbst schreiben, bearbeiten und als `.ids` speichern |
| Prüfen: Kollisionen | Bauteile finden, die ineinanderstecken oder zu eng stehen, auch zwischen zwei Modellen |
| Prüfen: Fassungen | was zwischen zwei Ständen eines Modells neu, geändert oder weg ist, mit Farben, Vorher und Nachher und einer Liste der Änderungen |
| Anmerkungen | auf eine Stelle klicken und aufschreiben, was auffällt. Im Modell sitzt dort eine nummerierte Nadel, Blick und Bild sind dabei. Antworten, Status, als BCF speichern und laden. Fehler aus einer Prüfung werden auf Klick zu Anmerkungen. |
| Liste | Bauteile und Mengen als Tabelle unter dem Modell: filtern (auch „Material: Beton“), gruppieren mit Zwischensummen, Spalten wählen, sortieren, das Modell nach einer Spalte einfärben. „Mengen und Kosten“ fasst nach Kostengruppe (DIN 276), Material, Bauteilart, Typ oder Geschoss zusammen und rechnet mit eigenen Preisen. Beides als CSV. |
| Programmieren | Python mit IfcOpenShell direkt am geöffneten Modell, in Zellen wie in Jupyter. Das Modul `viewer` zeigt Ergebnisse im Bild: einfärben, auswählen, ausblenden, beschriften. Fünf Übungen sind dabei, Notebooks (`.ipynb`) lassen sich öffnen und speichern. |
| KI fragen | Fragen zum Modell in eigenen Worten. Die KI sucht im Modell, färbt ein und verlinkt Bauteile in ihrer Antwort. Unter „Bauen“ schreibt sie mit dir Skripte ins Programmierfenster. |
| Live | gemeinsam dasselbe Modell aus demselben Blickwinkel ansehen |

- **IFC verstehen** (`ifc/?verstehen`) ist ein eigener Bereich daneben: 13 Übungen zum Aufbau der Datei, zu Attributen, Merkmalen und Typen, zu Beziehungen und zu Ort und Form. Modell, Text der Datei, die Bedeutung jedes Werts und ein Bild der Verweise zeigen immer dieselbe Zeile. Wer den Text ändert, sieht das Modell sofort neu. Eine eigene IFC-Datei bis 5 MB lässt sich genauso aufschlüsseln. Lehrende stellen im Dozentenmodus eigene Übungen zusammen.
- Zum Üben gibt es ein Beispielhaus, dazu eine umgeplante Fassung zum Vergleichen, eine Haustechnik mit fünf absichtlichen Kollisionen und eine IDS-Datei, von deren sechs Anforderungen das Haus drei nicht erfüllt.
- Die Ränder zwischen den Fenstern lassen sich ziehen, auch mit den Pfeiltasten. Ein Doppelklick stellt die übliche Größe wieder her.
- Die Knöpfe zeigen Symbole. Was sie tun, steht im Tooltip, am Handy bei langem Drücken. „Beschriftungen“ unten links blendet die Wörter dauerhaft ein.
- Schnitt, Messen und Farben schaltet derselbe Knopf ein und wieder aus. Was an ist, steht oben links im Bild und lässt sich dort schließen, auch Escape schaltet es aus.
- **Programmieren:** Python lädt erst beim Öffnen des Bereichs (rund 30 MB, danach aus dem Zwischenspeicher). `ifcopenshell.open("name.ifc")` findet jedes offene Modell. Schreibt der Code eine neue IFC-Datei, lässt sie sich mit einem Klick im Bild öffnen, unter „Fassungen“ mit der alten vergleichen und speichern. „Anhalten“ startet Python neu. Öffnen führt nie etwas aus, und gemerkt werden nur Code und Text, keine Ausgaben.
- **KI fragen:** Nötig ist ein eigener Schlüssel, zum Beispiel von der GWDG. Er ist derselbe wie in der Programmierumgebung, einmal verbinden reicht. Bevor die KI etwas aus einem Modell erfährt, fragt die Seite nach und nennt, was an wen geht. Die IFC-Datei selbst wird nie verschickt. Das Augensymbol nimmt die Freigabe zurück. Neue Zellen laufen erst nach einem Klick auf „Ausführen“, eigene Zellen ändert die KI nur nach Nachfrage. Ohne Schlüssel lässt sich die Frage für Gemini oder Copilot kopieren.
- Die letzte Arbeit merkt sich der Browser. „Weiterarbeiten“ auf der Anfangsseite holt sie zurück, „Vergessen“ löscht sie.
- Ein Link kann ein Modell öffnen, zum Beispiel aus Moodle, siehe [Zusätze im Link](docs/nachschlagen.md#zusätze-im-link-der-ifc-modell-umgebung).
- **Live-Runde:** Im Dozentenmodus startet man sie unter „Live“ mit demselben Dozentenschlüssel wie in der Programmierumgebung. Ein zweites Fenster für den Beamer zeigt nur das Modell, dazu ID und QR-Code. „Modelle verteilen“ gibt eigene Dateien an alle in der Runde, gepackt höchstens 5 MB. Modelle mit öffentlicher Adresse holt sich jeder selbst dort. Studierende sehen Blick, Auswahl, Schnitt, Farben und Anmerkung von vorn. Wer selbst dreht, schaut allein weiter und kommt mit einem Klick zurück. Abstimmen, Rückmeldungen und Kommentare gehen wie in der Programmierumgebung.
- Der Vergleich ordnet Bauteile über die GlobalId zu. Vergibt ein Programm beim Exportieren neue, geht er nicht, und die Seite sagt das.
- Die Kostengruppe ist abgeleitet aus Bauteilart, `IsExternal`, `LoadBearing` und dem vordefinierten Typ, außer die Datei enthält eine Klassifikation nach DIN 276. Fehlt ein Volumen in der Datei, rechnet die Seite es aus dem Körper und schreibt das dazu.
- Das IDS-Formular kennt Bauteilart, eine Einschränkung und Angaben wie Eigenschaft, Attribut, Material und Klassifikation. Aufwendigere Anforderungen einer geladenen Datei bleiben unverändert erhalten.
- Grenzen: Ändern lassen sich Modelle nur mit Python. Zeichnungen zeigen nur die Linien, ohne Maße und Beschriftung, und gehen bis 4000 geschnittene oder sichtbare Bauteile. Modelle ab etwa 400 MB nimmt die Seite nicht an. Der Browser braucht WebGL 2.

Code und Hinweise zur Entwicklung: [docs/entwickeln.md](docs/entwickeln.md#die-ifc-modell-umgebung).

## KI erleben

Unter https://bauinfo-hm.github.io/binfbench/ki/ probiert man KI selbst aus und schaut in sie hinein. Alles rechnet auf dem eigenen Gerät, ohne Anmeldung und ohne Verbindung nach außen.

**Sprache:** ein echtes deutsches Sprachmodell (87 MB, lädt auf Klick und nur einmal). Man rät mit, würfelt Wörter, lenkt es zu einem Zielwort, folgt einem Satz durch alle zwölf Schichten, schaltet Schichten ab und ertappt es beim Erfinden.

**Bilder erkennen:** Man bringt einer winzigen KI bei, Bilder zu unterscheiden. Sie lernt in Sekunden.

| Station | Was passiert |
|---|---|
| Malen | Die ungelernte KI rät, während man malt. |
| Zeigen | acht Bilder selbst einsortieren, den Rest dazulegen |
| Lernen | zusehen, wie sie Treffer sammelt, auch mit nur acht oder mit vertauschten Beispielen |
| Hineinschauen | die vier Suchmuster über das Bild schieben, abschalten und die Rechnung ansehen |
| Austricksen | Bilder finden, auf die sie hereinfällt, ihr davon Beispiele zeigen und sehen, was dabei schlechter wird |
| Mitnehmen | was davon für jede KI gilt |

- Was sie lernt, bestimmt ein Fotosatz. Dabei ist „Risse im Beton“. Im Dozentenmodus lassen sich eigene zusammenstellen: Bilder, Namen, Fallen, Stationen und Texte. Sie sind eine Datei für Moodle, hochgeladen wird nichts.
- Anleitung: [docs/lehrende.md](docs/lehrende.md#10-ki-erleben). Dateiformat: [docs/nachschlagen.md](docs/nachschlagen.md#fotosätze-für-ki-erleben-json).
- Grenzen: zwei Gruppen, graue Bilder mit 32 × 32 Punkten. Was sich nur an Farbe oder Form im Großen unterscheidet, lernt sie nicht.

## Geometrie-Labor

Unter https://bauinfo-hm.github.io/binfbench/geometrie/ fasst man geometrische Modellierung an: an Ecken ziehen, Körper abziehen, Modelle aufschneiden und kaputt machen. Zu jedem Thema gehören eine Vermutung vorab, Aufgaben, die die Seite selbst erkennt, und ein Satz zum Mitnehmen. Alles rechnet auf dem eigenen Gerät, ohne Anmeldung. Nur wer mit KI baut, schickt etwas hinaus, und zwar erst auf Klick.

| Kapitel | Themen |
|---|---|
| Woraus besteht eine Form? | Ecken, Kanten und Flächen mit der echten Datei daneben, Rundungen aus Dreiecken, Kurven, freie Flächen |
| Wie entsteht ein Körper? | Skizzen mit Bedingungen und Maßen, Profile ziehen, drehen, entlangführen und überblenden, Körper verbinden und abziehen, nach Vorlage bauen, Schnitt und Grundriss |
| Wo liegt etwas? | Reihenfolge beim Bewegen, Ketten von Lagen, Typ und Exemplar |
| Was weiß das Modell? | Bauanleitung oder Netz, Regeln am Beispiel der Treppe, Netz, Würfel und Punktwolke im Vergleich |
| Werkstatt | mit KI bauen, frei konstruieren, aus Grundkörpern bauen, mitnehmen als STL, OBJ oder IFC |

- **Skizzen:** Linien, Kreise und Bögen zeichnen und festlegen, was gelten soll, etwa parallel, tangential, symmetrisch oder 2,50 m lang. Ein Löser hält die Skizze zusammen, zeigt, was noch beweglich ist, und sagt bei einem Widerspruch, woran es liegt. Aus jeder Skizze wird ein Körper, und mehrere Körper lassen sich verbinden, abziehen und schneiden.
- **Mit KI bauen:** beschreiben, was entstehen soll, Rückfragen anklicken, ansehen, ändern lassen. Nötig ist ein eigener Schlüssel, zum Beispiel von der GWDG, derselbe wie in den anderen Umgebungen. Ohne Schlüssel lässt sich der Auftrag in eine andere KI kopieren. Die KI liefert einen Bauplan aus Skizzen, keinen Code. Deshalb bleibt alles von Hand änderbar. Sie macht Fehler: Maße und Passungen vor dem Drucken prüfen.
- **3D-Druck:** verkleinern oder in Originalgröße lassen, günstig hinlegen, Stand, Überhang und dünnste Stelle prüfen, als STL in Millimetern speichern. Die dünnste Stelle ist eine Stichprobe.
- Themen, Reihenfolge, Startwerte, Fragen und Aufgaben stehen in einer Datei. Im Dozentenmodus lässt sie sich ohne Programmieren ändern, die Studierenden öffnen sie aus Moodle oder über einen Link.
- Anleitung: [docs/lehrende.md](docs/lehrende.md#11-geometrie-labor). Dateiformat: [docs/nachschlagen.md](docs/nachschlagen.md#inhalte-für-das-geometrie-labor-json).
- Grenzen: Gerechnet wird mit Netzen, Rundungen sind also fein geteilte Vielecke. Die IFC-Datei enthält das Ergebnis als Netz, nicht die Schritte. Grenzwerte wie bei der Treppe sind Beispiele für den Unterricht und ersetzen keine Norm.

## Zwillings-Werkstatt

Unter https://bauinfo-hm.github.io/binfbench/zwilling/ baut man einer Brücke oder einem Haus einen digitalen Zwilling: Sensoren setzen, Werte durchs Netz schicken, auswerten und entscheiden, ob es das Wetter, ein kaputter Sensor oder ein echter Schaden ist. Alles rechnet auf dem eigenen Gerät, ohne Anmeldung und ohne echte Sensoren.

| Bereich | Was man einstellt |
|---|---|
| Messen | 13 Messgrößen an sieben Orten der Brücke und sechs im Haus, mit Kosten |
| Übertragen | Kabel, WLAN, LoRaWAN oder Mobilfunk, Takt, JSON oder kompakt, MQTT mit QoS, Puffer, Verschlüsselung. Jede Nachricht lässt sich Byte für Byte auspacken, am Broker kann man mithören. |
| Verstehen | feste Grenzen oder Erwartung des Zwillings, Lernzeit, Empfindlichkeit, Vergleich der Sensoren |
| Erproben | Wetter, Schäden, Defekte und Ausfälle auslösen, vor Ort nachsehen, 36 Läufe auf dem Prüfstand, Messwerte als CSV |

- Fälle, Fragen und Aufgaben stehen in einer Datei. Im Dozentenmodus lässt sie sich ohne Programmieren ändern.
- Anleitung: [docs/lehrende.md](docs/lehrende.md#12-zwillings-werkstatt). Dateiformat: [docs/nachschlagen.md](docs/nachschlagen.md#inhalte-für-die-zwillings-werkstatt-json).
- Grenzen: Bauwerke, Wetter und Schäden sind vereinfacht, Preise und Batterien runde Beispielwerte. Für die Überwachung echter Bauwerke ist das nicht gedacht.

## Helles und dunkles Design

Der Knopf „Dunkel“ oder „Hell“ oben rechts wechselt das Design, in beiden Ansichten und auf der Startseite. Wer nie umschaltet, bekommt das Design seines Geräts. Die Wahl bleibt in diesem Browser gespeichert.

- Alle Farben stehen oben in `extension/style/index.css`, für Startseite und Rechtsseiten in `seite/stil.css`. Neue Oberflächen nehmen nur diese Variablen, keine festen Farben.
- `tests/design.spec.mjs` rechnet den Kontrast der sichtbaren Texte in beiden Designs nach (WCAG AA) und prüft den Fokusrahmen in der Kopfzeile.
- Diagramme und Bilder behalten auch im dunklen Design weißes Papier, damit Achsen und Beschriftung lesbar bleiben.
- Grenzen: Menüs, Notebook-Liste und Blöcke stammen aus JupyterLab und Blockly. Mit einem Screenreader ist das nicht geprüft.

## Hilfe bei Problemen

Der Knopf „Hilfe“ fragt, was nicht klappt, prüft selbst, woran es liegen kann (Internet, Server des Kurses, Speicher, Python, KI-Schlüssel und mehr), und führt dann Schritt für Schritt weiter. Hilft nichts, stehen am Ende Angaben zum Kopieren für das Kursforum. Verschickt wird nichts von selbst.

- Fehlermeldungen der BINF Bench haben den Knopf „Fehlersuche“, der gleich beim passenden Thema beginnt.
- Unter Fehlern im eigenen Code steht, was die Meldung heißt und in welcher Zeile sie auftrat. Tipps kommen einzeln auf Klick. Die Lösung verraten sie nicht.
- Fragen und Schritte stehen in `extensions/hilfe/src/themen.ts`, die Prüfungen in `pruefungen.ts`, die Erklärungen zu Python in `fehlertexte.ts`. Hinweise zu Anmeldung und VPN kommen aus `kurse.json`.
- Andere Teile öffnen die Fehlersuche mit dem Befehl `binfbench:fehlersuche` und den Angaben `{ thema, meldung }`.
- Wer die Fehlersuche nicht möchte, schaltet sie unter „Mehr“ oder unten in der Hilfe aus, in der Expertenansicht im Menü „Hilfe“. Dann fehlen der Knopf „Hilfe“, der Knopf „Fehlersuche“ in Meldungen, die eigenen Hinweise bei Problemen und die Erklärungen unter Fehlern. Nur die Warnung vor vollem Speicher bleibt. Die Wahl gilt für den jeweiligen Browser. Der Befehl heißt `binfbench:fehlersuche-schalter`.
- Startet die Umgebung gar nicht, hilft `seite/startpruefung.js` auf dem Ladebildschirm.

## Feedback

Der Knopf „Feedback“ öffnet ein Fenster: Problem, Idee oder Lob wählen, einen Satz schreiben, abschicken. Ein Bild der BINF Bench ist schon dabei, darin lässt sich eine Stelle markieren oder abdecken. Der Name ist freiwillig. Daraus entsteht ein Issue bei GitHub, ein Konto braucht dafür niemand.

- GitHub nimmt Issues nur mit einem Zugang an, und der darf nicht in der öffentlichen Seite stehen. Deshalb nimmt ein kleiner Dienst auf dem Server des iabi e.V. das Feedback an und legt das Issue an. Er speichert selbst nichts. Code und Anleitung liegen im privaten Repo `iabi_server` unter `hosting/bench-feedback`. Fällt er aus, geht nur das Feedback nicht.
- Seine Adresse steht in `jupyter-lite.json` unter `binfFeedback`. Ist sie leer, gibt es den Knopf nicht.
- Das Bild zeichnet der Browser selbst nach (`extensions/hilfe/src/bild.ts`). Es zeigt nur die BINF Bench. 3D-Ansichten und eingebettete fremde Seiten können darin leer sein.

## Wo die Dateien der Studierenden liegen

Im Speicher des jeweiligen Browsers, für Programmierumgebung und Roboter-Umgebung getrennt. „Ordner verbinden“ gleicht sie mit einem Ordner auf dem Rechner ab (Chrome und Edge). „Sichern“ und „Laden“ gehen in jedem Browser über eine ZIP-Datei. An einem fremden Rechner sollte man vor dem Gehen sichern.

### Sicherung im OneDrive (ausgeschaltet)

Nicht sichtbar, solange in `jupyter-lite.json` keine App-ID steht.

Ist eine App-ID eingetragen, melden sich Studierende mit „OneDrive verbinden“ mit ihrem HM-Konto an. Danach liegen ihre Dateien laufend auch in ihrem OneDrive unter `Apps/BINF Bench`. Auf einem anderen Gerät genügt derselbe Klick.

- Haben zwei Geräte dieselbe Datei geändert, bleiben beide Fassungen. Die vom anderen Gerät bekommt `_anderes_Geraet_` und die Uhrzeit in den Namen. Unterscheiden sich nur die Ausgaben eines Notebooks, gilt eine der beiden Fassungen.
- Gelöschte Dateien landen im Papierkorb von OneDrive. Ist der ganze Ordner im OneDrive weg, bleibt auf dem Gerät alles, und es wird neu gesichert.
- Unverändertes Kursmaterial wird nicht gesichert, es kommt aus dem Git-Repo.
- Nicht gesichert werden Dateien über 100 MB und Namen, die OneDrive nicht erlaubt. Der Knopf zeigt das an.
- An einem fremden Rechner beim Abmelden „Das ist nicht mein Gerät“ ankreuzen. Dann werden die Dateien dort entfernt, sobald alles gesichert ist.

Einrichten: App in Microsoft Entra registrieren (Single-Page-Webanwendung, Umleitungs-URI `https://bauinfo-hm.github.io/binfbench/anmelden.html`, delegierte Berechtigung `Files.ReadWrite.AppFolder`, kein Schlüssel) und die Anwendungs-ID in `jupyter-lite.json` unter `binfOnedriveApp` eintragen, die Verzeichnis-ID unter `binfOnedriveMandant`. Ohne App-ID erscheint der Knopf nicht. Der Name der App ist auch der Ordnername im OneDrive und sollte danach gleich bleiben.

## Was läuft und was nicht

| Thema | Läuft | Läuft nicht | Stattdessen |
|---|---|---|---|
| Daten | numpy, pandas, openpyxl, geopandas, sqlite3, tinydb | polars, duckdb, Verbindung zu MySQL oder PostgreSQL | pandas, SQLite |
| Diagramme | matplotlib, seaborn, plotly, folium, pyvis, Regler mit ipywidgets | dash, streamlit, flask (brauchen einen Server) | plotly mit ipywidgets |
| IFC und CAD | ifcopenshell samt Geometrie, ezdxf | | |
| Punktwolken und Netze | laspy, trimesh, open3d als Nachbau mit den wichtigsten Funktionen | pyvista, vtk | open3d-Nachbau, plotly |
| KI-Training | scikit-learn, xgboost, lightgbm | torch, tensorflow, onnxruntime | neuronale Netze mit `MLPClassifier` aus scikit-learn |
| Ingenieurwesen | scipy, sympy, pint, handcalcs | PyNiteFEA, anastruct, sectionproperties | eigene Berechnung mit numpy |
| Oberflächen | tkinter als Nachbau, ipywidgets | PyQt, pygame | tkinter |
| Hardware | | Roboter und serielle Schnittstellen | Python auf dem eigenen Rechner |

Pakete, die nicht mitgeliefert sind, holt `pip install name`, sofern es eine Fassung für den Browser gibt. Sonst nennt die Meldung eine Alternative.

Gut zu wissen:

- `mainloop()` von tkinter kehrt sofort zurück. Code, der auf eine Eingabe im Fenster wartet, gehört in die Funktion des Knopfs.
- Bei der IFC-Geometrie muss das Ergebnis in einer Variablen bleiben: erst `form = ifcopenshell.geom.create_shape(einstellungen, bauteil)`, dann `form.geometry.verts`.
- Eine Endlosschleife im Terminal bricht Strg+C ab, im Notebook hilft „Kernel neu starten“.

## Aktualisieren

Jede Änderung im Zweig `main` baut GitHub Actions und veröffentlicht sie nach ein bis zwei Minuten. Studierende bekommen sie beim nächsten Öffnen, spätestens zehn Minuten danach. In offenen Tabs erscheint oben rechts der Knopf „Neue Version laden“. Er speichert die Arbeit und lädt neu, von selbst lädt nichts neu. Bis dahin laufen offene Tabs weiter, weil frühere Fassungen 14 Tage online bleiben.

## Entwickeln

```bash
python3.13 -m venv .venv
source .venv/bin/activate
pip install --require-hashes -r requirements-build.txt
python werkzeuge/bauen.py
python -m http.server 8000 -d dist
```

Danach läuft die Umgebung unter http://localhost:8000. Voraussetzungen, Tests, Regeln und bekannte Fallen stehen in [docs/entwickeln.md](docs/entwickeln.md).

## Sicherheit

- Lücken bitte vertraulich melden, siehe [SECURITY.md](SECURITY.md).
- Gespeicherte Ausgaben mit HTML oder JavaScript laufen beim Öffnen nur, wenn das Notebook in diesem Browser gespeichert wurde (`extension/src/vertrauen.ts`). Sonst zeigt JupyterLab sie gefiltert, bis man die Zellen selbst ausführt.
- `?repo=`-Links zu Repos, die nicht in `kurse.json` stehen, fragen beim ersten Mal nach.
- Zugänge zu KI, GitLab und Microsoft liegen im Browser. Code, den jemand selbst ausführt, kann sie lesen. Neue Funktionen dürfen deshalb nie von sich aus fremden Code ausführen.
- Actions sind auf Commits festgelegt, die Werkzeuge in `requirements-build.txt` auf Prüfsummen. Geändert wird nur `requirements-build.in`, der Befehl dazu steht dort. Bei einer neuen Pyodide-Version `KERN_SHA256` in `werkzeuge/pyodide_holen.py` anpassen.

## Impressum, Datenschutz und Lizenz

- `seite/impressum.html` und `seite/datenschutz.html` beschreiben, was die Umgebung wirklich tut. Kommt ein Dienst, ein Speicher oder eine Anmeldung dazu, muss die Änderung auch dort hinein.
- `lizenzen.html` entsteht beim Bauen aus den Lizenztexten aller Bausteine (`werkzeuge/lizenzen.py`). Fehlt bei einem neuen Paket der Text, stoppt der Bau.

Der Code steht unter der [BSD-3-Clause-Lizenz](LICENSE). Ausgenommen sind Namen, Logos und Erscheinungsbild des iabi e.V. und der Hochschule München, Kursmaterial aus anderen Repos und die eingebauten Bausteine, für die ihre eigenen Lizenzen gelten. IfcOpenShell enthält in der Browser-Fassung Teile unter der GPL-3.0. Wer die gebaute Seite selbst veröffentlicht, muss deshalb auch den Verweis auf dessen Quellcode behalten.
