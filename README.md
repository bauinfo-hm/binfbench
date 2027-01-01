# BINF Bench

Programmierumgebung für Bauinformatik 1 und 2 im Browser: https://bauinfo-hm.github.io/binfbench/

Notebooks, Python, Terminal und Debugger laufen vollständig auf dem Rechner der Studierenden. Es gibt keinen Rechenserver und keine Anmeldung. GitHub Pages liefert nur Dateien aus.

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

Die Kurse auf der Startseite stehen in [kurse.json](kurse.json). Du kannst die Datei direkt auf GitHub mit dem Stift bearbeiten. Nach etwa zwei Minuten ist die Änderung online, ein Tippfehler stoppt die Veröffentlichung mit einer Fehlermeldung unter „Actions“.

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

### Kurse mit Link aus Moodle

Der einfachste Weg für Kurse, die nicht jeder lesen soll: Studierende klicken in Moodle auf einen Link, ohne Anmeldung und ohne VPN. Das Material liegt verschlüsselt im Ordner `kurse`, der Schlüssel steht nur im Link hinter dem `#`. Diesen Teil schickt der Browser an keinen Server.

1. Kurs in `kurse.json` eintragen wie oben.
2. Das Material als ZIP herunterladen (in GitLab „Code“, dann „zip“) und auf [Kursmaterial verschlüsseln](https://bauinfo-hm.github.io/binfbench/kurspaket.html) auswählen. Das geschieht in deinem Browser.
3. Die Datei `<id>.binf` in den Ordner `kurse` dieses Repos hochladen und den Link in Moodle eintragen.

Für neues Material wiederholst du Schritt 2 und 3 mit dem bisherigen Link. In Moodle änderst du nichts, Studierende bekommen die neue Fassung beim nächsten Öffnen. Solange die Datei im Ordner `kurse` liegt, kommt der Kurs von dort und nicht aus dem Git-Repo.

Wer den Link weitergibt, gibt auch den Zugang weiter. Mit einem neuen Link sperrst du neue Fassungen für alle, die nur den alten haben. Ältere Fassungen bleiben mit dem alten Link lesbar, weil sie im Verlauf dieses Repos stehen. Passwörter und Prüfungsaufgaben gehören deshalb nicht ins Material. Ein Link gehört zu einem Browser: Auf einem anderen Gerät klickt man noch einmal in Moodle.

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

Eine Lektion ist eine Datei neben dem Notebook, mit demselben Namen und der Endung `.lektion`. Sie legt fest, in welchen Schritten man durch das Notebook geht. Damit genügt eine Fassung des Notebooks: Die Lösung bleibt verborgen, bis man sie aufdeckt. Das Original ändert sich nie, die Arbeit liegt in `…_meine_lektion.ipynb`.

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

Alles für Lehrende erscheint erst im Dozentenmodus, auch der Hinweis, dass es zu einem Notebook eine Lektion gibt. Man schaltet ihn ein, indem man einmal https://bauinfo-hm.github.io/binfbench/lab/index.html?modus=dozent öffnet. Er gilt dann für diesen Browser und, bei Chrome und Edge, auch für die daraus installierte App, bis man ihn unter „Mehr“ ausschaltet. Ohne ihn steht nirgends etwas davon. Er ist kein Schutz, sondern hält die Ansicht der Studierenden einfach.

1. Notebook öffnen, „Mehr“, „Lektion zu diesem Notebook …“. Ein Vorschlag für die Schritte steht schon da.
2. Schritte im Formular anpassen, dazu Notizen, geplante Minuten, Varianten und Hinweise zum Einblenden. Mit „Eigenarbeit in Minuten“ startet beim Vorführen eine Uhr auf dem Beamer, sobald man „Weiter“ drückt. Das nächste „Weiter“ beendet sie. Im Selbststudium steht die Zeit als Richtwert da.
3. Den Bildschirm auf „Erweitern“ stellen, nicht auf „Duplizieren“, dann „Vorführen“. Eine Skizze zeigt die Bildschirme, dort wählt man, wo die Studierenden zusehen und wo die Referentenansicht steht. Der erste Klick auf „Weiter“ macht das Bild für die Studierenden zum Vollbild. Unter „Bildschirme“ lässt es sich jederzeit ändern. Das geht in Chrome und Edge. Firefox und Safari verraten die Bildschirme nicht, dort zieht man das Fenster auf den Beamer und klickt darin. „Vorführen auf einem Bildschirm“ zeigt stattdessen alles groß und ohne Notizen.
4. Die Knöpfe der Referentenansicht sind Piktogramme, beim Zeigen mit der Maus erscheint, was sie tun.
5. Am Ende „Mitschrift herunterladen“: ein gewöhnliches Notebook mit allem, was zu sehen war, auch dem live geschriebenen Code.

Weiter und zurück geht es mit Bild ab und Bild auf, also auch mit einem Presenter. B schaltet den Beamer schwarz.

**Gemeinsam programmieren:** Im Formular klickt man die Zeilen an, die erst in der Vorlesung entstehen, und beschreibt, was dort hineinkommt. Auf dem Beamer und im Skript der Studierenden steht an der Stelle „# Lücke 2: …“, den Code sieht nur die Referentenansicht. „Weiter“ springt zur nächsten Lücke und markiert sie. Dort stehen die Musterlösung und die eigene Erklärung dazu. Ob man selbst tippt oder die Lösung einsetzt, entscheidet man in dem Moment: Das nächste „Weiter“ füllt eine leere Lücke, der Knopf daneben ersetzt auch einen angefangenen Versuch, „Alle füllen“ erledigt den Rest auf einmal.

Lösungen und Notizen stehen lesbar in der Lektion und im Original-Notebook. Zum Weitergeben gibt es zwei Fassungen:

- „Leeres Skript“ für die Vorlesung: ein einziges Notebook mit denselben Schritten und Lücken wie auf dem Beamer. Lösungen, Inhalte der Lücken und Notizen fehlen auch im Text der Datei. Nur „Zeilen ordnen“ und „Werte eintragen“ enthalten, womit sie prüfen.
- „Fürs Selbststudium“: die Lektion ohne Notizen, Hinweise und Zeitplan. Lösungen lassen sich darin aufdecken. Sie gehört zusammen mit dem Notebook in einen Kurs.

### Live-Runde

In der Vorlesung alle mitmachen lassen, freiwillig und ohne Namen. Das Piktogramm „Live-Runde starten“ in der Referentenansicht fragt einmal nach dem Dozentenschlüssel und zeigt dann QR-Code und ID groß auf dem Beamer, später klein in der Ecke.

- Studierende nehmen am Handy teil (QR-Code) oder in der Bench: „Mehr“, „An einer Live-Runde teilnehmen …“, oder über einen Link mit `?live=ID`. Dort öffnet sich rechts die Seitenleiste „Live“, auf dem Handy unten eine schmale Leiste. Das eigene Notebook bleibt offen.
- Jeder Schritt mit Antworten lässt sich mit „Abstimmen lassen“ zur Frage machen, auch eine Umfrage ohne richtige Antwort. Zeilen ordnen, Werte eintragen und Fehler finden lösen alle in der Seitenleiste, bei den anderen Aufgaben melden sie „Ich bin fertig“. Zeilen ordnen und Werte eintragen gehen nur in der Bench, nicht auf der Handyseite. Das Ergebnis steht erst nach dem Schließen auf dem Beamer, die richtige Antwort erst mit der Auflösung.
- Vier feste Rückmeldungen, zum Beispiel „Ich komme nicht mit“, sieht nur die Referentenansicht, als Anzahl und höchstens zwei Minuten lang.
- Die „Live-Ansicht“ in der Referentenansicht zeigt alle Fragen der Runde mit Ergebnis und bei welchem Schritt welche Rückmeldungen kamen.
- Der Punkt am Piktogramm zeigt, ob der Dienst läuft und das Netz ihn durchlässt: grün bereit, rot mit Ausrufezeichen nicht. Der Tooltip nennt den Grund. Geprüft wird jede Minute, ohne eine Runde anzulegen.
- Übertragen werden von Studierenden nur kurze feste Zeichen (`umfrage.ts`): Buchstaben, Zeilennummern, je Tabellenfeld stimmt oder nicht, „fertig“, diese Rückmeldungen und eine Zufallsnummer des Fensters. Von der Lehrperson die Aufgabe. Kein Code der Studierenden, nichts Eingetipptes, keine Dateien, kein Name.
- Ohne Verbindung läuft die Vorführung normal weiter. Mit ihrem Ende ist die Runde gelöscht.

Der Dienst dazu läuft auf einem Server des iabi e.V. Seine Adresse steht in der `jupyter-lite.json` unter `binfLive`. Ist sie leer, ist von alldem nichts zu sehen. Code: `live.ts` (Lehrperson), `teilnehmen.ts` (Studierende), `umfrage.ts` (Fragen und Auswertung), `leitung.ts` (Verbindung). Tests: `tests/umfrage.mjs`, `tests/live.spec.mjs`.

### Aufbau

`extensions/lektion/src/format.ts` beschreibt das Format und baut daraus das Arbeits-Notebook, `ablauf.ts` geht die Schritte durch, `uebungen.ts` enthält die Übungen zum Anfassen, `luecken.ts` das Leeren und Füllen von Lücken, `publikum.ts` spiegelt sie in das Fenster für den Beamer, `regie.ts` ist die Referentenansicht, `bildschirme.ts` die Auswahl der Bildschirme. Der Selbstcheck liegt in `pakete/binf/src/binf/lektion.py`. Eine Zelle wird über ihre Nummer und ihren Anfang gefunden, kleine Änderungen am Notebook stören also nicht. Ein Beispiel liegt in `tests/material/lektion`.

## SQL und Datenbanken

Der Start-Knopf „SQL und Datenbanken“ legt eine SQL-Datei an (`.sql`). Links stehen die Tabellen, oben das SQL, unten das Ergebnis. Umschalt+Enter führt die Anweisung am Cursor aus. Anlegen geht auch per Rechtsklick in der Dateiliste: „Neue SQL-Datei“ und „Neue Datenbank“.

- Die Datenbank ist eine SQLite-Datei (`.db`, `.sqlite`) in der Dateiliste. Ein Doppelklick zeigt ihre Tabellen, Werte lassen sich dort direkt ändern, und das passende SQL steht dabei.
- Welche Datenbank zu einer SQL-Datei gehört, steht in ihrer ersten Zeile: `-- Datenbank: baustelle.db`. Aufgaben lassen sich so als `.sql` mit oder ohne `.db` ins Kurs-Repo legen. Fehlt die Datei, entsteht sie mit der ersten Änderung.
- Dieselbe Datei geht in Python mit `sqlite3`, pandas oder `%sql`. Änderungen kommen nach jedem `commit()` auf der anderen Seite an.
- Eine TinyDB-Datei namens `db.json` öffnet sich ebenfalls als Tabellen, nur zum Ansehen und Abfragen. Bei anderen Namen: Rechtsklick, „Öffnen mit“, „TinyDB als Tabellen“.
- „Rückgängig“ nimmt die letzten Änderungen an der Datenbank zurück, solange sie geöffnet ist.
- Wie in Python prüft SQLite Fremdschlüssel erst nach `PRAGMA foreign_keys = ON;`. Datenbanken auf einem Server (MySQL, PostgreSQL) erreicht der Browser nicht.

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

Im Speicher des jeweiligen Browsers. „Ordner verbinden“ gleicht sie mit einem Ordner auf dem Rechner ab (Chrome und Edge). „Sichern“ und „Laden“ gehen in jedem Browser über eine ZIP-Datei. An einem fremden Rechner sollte man vor dem Gehen sichern.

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

Jede Änderung im Zweig `main` baut GitHub Actions und veröffentlicht sie nach etwa zwei Minuten. Studierende bekommen sie beim nächsten Öffnen, spätestens zehn Minuten danach. In offenen Tabs erscheint oben rechts der Knopf „Neue Version laden“. Er speichert die Arbeit und lädt neu, von selbst lädt nichts neu. Bis dahin laufen offene Tabs weiter, weil frühere Fassungen 14 Tage online bleiben.

## Entwickeln

```
pip install --require-hashes -r requirements-build.txt
python werkzeuge/bauen.py
node tests/bench.spec.mjs chromium dist
node tests/app.spec.mjs chromium dist
node tests/geraete.spec.mjs chromium dist
node tests/sql.spec.mjs chromium dist
node tests/bloecke.mjs
node tests/onedrive.spec.mjs chromium dist   # mit nachgebildetem Microsoft
node tests/bloecke.spec.mjs
node tests/design.spec.mjs chromium dist
node tests/feedback.spec.mjs chromium dist   # mit nachgebildetem Dienst
node tests/hilfe.mjs
node tests/hilfe.spec.mjs chromium dist
node tests/lektion.mjs
node tests/lektion.spec.mjs chromium dist
node tests/lektion.spec.mjs chromium dist Bildschirme   # mit drei nachgestellten Bildschirmen
```

- `pakete/`: mitgelieferte Pakete und eigene Pakete (`binf`, `tkinter`, `open3d`)
- `extension/`: Hochschulstil, Sicherung, Terminal und Git
- `extensions/`: Editor mit Debugger, Blöcke, KI fragen, SQL und Datenbanken, Hilfe und Feedback
- `seite/`: Startseite, Linkgenerator, Installation als App und Rechtsseiten
- `werkzeuge/texte.json`: deutsche Texte, die im Sprachpaket von JupyterLab fehlen
- `inhalte/`: Notebooks, die alle beim ersten Öffnen sehen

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
