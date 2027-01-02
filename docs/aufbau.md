# Aufbau und Entscheidungen

## Das Wichtigste in Kürze

Die BINF Bench ist eine statische Webseite. GitHub Pages liefert Dateien aus, alles andere passiert im Browser: Python läuft als WebAssembly ([Pyodide](https://pyodide.org)), die Oberfläche ist JupyterLab in der Fassung ohne Server ([JupyterLite](https://jupyterlite.readthedocs.io)). Darauf sitzen acht eigene Erweiterungen und vier eigene Python-Pakete.

Kein Server rechnet, keine Datenbank speichert Dateien von Studierenden. Zwei kleine Dienste sind freiwillige Zusätze (Feedback und Live-Runden). Fallen sie aus, läuft der Rest weiter.

## Die Teile

| Ordner | Inhalt |
|---|---|
| `seite/` | Startseite, Linkgenerator, Installationshilfe, Rechtsseiten, Logos, Start ohne Internet (`offline.js`) |
| `extension/` | Grundlage: Kopfzeile, einfache Ansicht und Expertenansicht, Design, Sichern und Laden, Kurse, Git, Terminal, GitLab-Anmeldung, App, Handyansicht |
| `extensions/editor/` | Vorschläge und Hinweise beim Tippen (basedpyright), Aufräumen (Ruff), Variablenliste und Debugger |
| `extensions/bloecke/` | Programmieren mit Blöcken (Blockly), übersetzt in beide Richtungen |
| `extensions/ki-fragen/` | Seitenleiste „KI fragen“, siehe [eigene Beschreibung](../extensions/ki-fragen/README.md) |
| `extensions/hilfe/` | geführte Fehlersuche, Erklärungen zu Python-Fehlern, Feedback |
| `extensions/lektion/` | Lektionen, Vorführen mit Referentenansicht, Live-Runden |
| `extensions/sql/` | SQL-Dokumente und Datenbankansicht (SQLite) |
| `extensions/workshop/` | Workshops laden, Fenster „Parcours“. Läuft nur unter `workshop/`. |
| `workshops/` | Liste und Notebooks der Workshops |
| `pakete/raspbot/` | virtueller Rover des Robotik-Workshops: der Simulator `raspbot_sim.py` und die Befehle für das Notebook |
| `ifc/` | IFC-Modell-Umgebung, eine eigene Seite ohne JupyterLab. Teilt mit dem Rest nur Aussehen, Dozentenmodus und die Verbindung zur Live-Runde. |
| `ki/` | „KI erleben“, eigene Seiten ohne Bausteine von außen: Auswahl, `bilder/` und `sprache/`. Teilt mit dem Rest nur Aussehen und Dozentenmodus. |
| `geometrie/` | Geometrie-Labor, eine eigene Seite. Teilt mit dem Rest nur Aussehen und Dozentenmodus. |
| `zwilling/` | Zwillings-Werkstatt, eine eigene Seite. Nimmt kleine Bausteine, Aussehen und das Format der Aufgaben aus `geometrie/src/`. |
| `pakete/binf/` | macht übliche Notebooks im Browser lauffähig: `pip install`, `input()`, Dateien, Debugger, SQLite, Selbstcheck der Lektionen |
| `pakete/tkinter/`, `pakete/open3d/` | Nachbauten, weil es die Originale für den Browser nicht gibt |
| `pakete/*.txt` | Listen der mitgelieferten Pakete |
| `werkzeuge/` | Skripte, die daraus die fertige Seite bauen |
| `tests/` | Prüfungen, die meisten im echten Browser |
| `inhalte/` | Notebooks, die alle beim ersten Öffnen sehen |

## Vom Repo zur Webseite

`werkzeuge/bauen.py` erledigt alles nacheinander:

1. `pyodide_holen.py` lädt Pyodide und die Pakete, vergleicht Prüfsummen und legt sie unter `static/pyodide` ab.
2. `teile.py` baut die IFC-Modell-Umgebung, das Geometrie-Labor, die Zwillings-Werkstatt und die Erweiterungen mit npm, aber nur die, an denen sich etwas geändert hat.
3. JupyterLite setzt daraus `dist/` zusammen, gesteuert von `jupyter_lite_config.json`, `jupyter-lite.json` und `overrides.json`.
4. Die Seiten aus `seite/` kommen dazu, fehlende deutsche Texte werden ergänzt, `kurse.json` wird geprüft.
5. `workshops_bauen()` legt aus `dist/lab` die Workshops unter `dist/workshop` an, siehe [unten](#workshops-neben-der-programmierumgebung).
6. `sprache.py` legt den Sprachdienst für die Vorschläge an, `lizenzen.py` die Lizenzseite, `version.py` die Versionskennung und die Dateiliste für die App.

Bei jeder Änderung in `main` macht das GitHub Actions ([seite.yml](../.github/workflows/seite.yml)) und veröffentlicht `dist/`. Der Ordner steht nicht im Repo.

## Was beim Öffnen passiert

1. Der Browser lädt die Oberfläche, danach startet Python im Hintergrund. Pakete kommen erst, wenn ein Notebook sie importiert.
2. Steht im Link ein Kurs oder Repo, holt `extension/src/git.ts` die Dateien direkt von GitHub oder GitLab. In der Datei `.binf-git.json` merkt sich der Kursordner, was von dort kam. So erkennt der nächste Abgleich, was jemand selbst geändert hat.
3. Alle Dateien liegen im Speicher dieses Browsers (IndexedDB), Einstellungen und Zugänge im `localStorage`.

Beim Start fragt die Seite nur die eigene Adresse an. Verbindungen nach außen entstehen erst durch eine Handlung:

| Wohin | Wann |
|---|---|
| GitHub, GitLab, jsDelivr | beim Laden und Abgleichen eines Kurses oder Repos |
| jsDelivr, PyPI | bei Paketen, die nicht mitgeliefert sind |
| KI-Anbieter | nur mit eigenem Schlüssel und nur, wenn jemand die KI fragt. Angaben aus IFC-Modellen nur nach Zustimmung |
| Dienst für Feedback | beim Abschicken von Feedback |
| Dienst für Live-Runden | beim Starten einer Runde oder beim Teilnehmen |
| Server eines Foto- oder Textsatzes für „KI erleben“ | wenn jemand einen Link dazu öffnet und bestätigt |
| Server einer Inhaltsdatei für das Geometrie-Labor | wenn jemand einen Link dazu öffnet und bestätigt |
| Server eines IFC-Modells | wenn jemand einen Link zu einem Modell öffnet und bestätigt, in einer Live-Runde beim Holen |
| Server des Kurses, PyPI, jsDelivr, Microsoft oder KI-Anbieter | je nach Thema, wenn jemand die Fehlersuche benutzt |

Was eigener Code aufruft, zum Beispiel Karten mit folium, kommt hinzu. Die vollständige Beschreibung für Nutzende steht in `seite/datenschutz.html`.

## Workshops neben der Programmierumgebung

`workshop/` heißt auf der Seite „Roboter-Umgebung“ und ist nur für den Robotik-Workshop da. Ein anderer Workshop bekommt eine eigene Umgebung mit eigenem Eingang auf der Startseite. Der Ordnername bleibt, weil Links und gespeicherte Dateien daran hängen.

`workshop/index.html` ist dieselbe Oberfläche mit denselben Dateien, demselben Python und denselben Erweiterungen wie `lab/index.html`. Zusätzliche Downloads entstehen kaum. Der Unterschied steht in `workshop/jupyter-lite.json`, das `werkzeuge/bauen.py` schreibt:

- eigene Namen für Dateien, Einstellungen und offene Fenster. Beide Umgebungen können gleichzeitig offen sein und sehen die Dateien der anderen nicht.
- `binfBereich: workshop`. Daran erkennt `extension/src/bereich.ts`, wo es läuft. Auch der verbundene Ordner und die Erinnerung ans Sichern sind getrennt. Design, Ansicht, Dozentenmodus und der Zugang zur KI gelten in beiden.
- die Erweiterung `binfbench-workshop`. Aus der gemeinsamen Konfiguration nimmt der Bau sie heraus, damit die Programmierumgebung sie nie lädt.

Im Robotik-Workshop rechnet Python eine Fahrt zuerst vollständig aus und gibt sie dann als Aufzeichnung aus. Das Fenster „Parcours“ spielt sie ab. So bleibt die Anzeige flüssig, man kann zurückspulen, und die Fahrt bleibt mit dem Notebook gespeichert. `pakete/raspbot/src/raspbot/rover.py` beschleunigt den Simulator, ohne ein Ergebnis zu ändern. `tests/raspbot.py` vergleicht beide Takt für Takt.

## Warum es so gebaut ist

| Entscheidung | Grund |
|---|---|
| Alles im Browser, kein Rechenserver | keine Betriebskosten, keine Konten, keine Studierendendaten auf fremden Rechnern, kein Ausfall vor der Vorlesung |
| JupyterLite statt eigener Oberfläche | Notebooks bleiben gewöhnliche `.ipynb`-Dateien und laufen überall sonst auch |
| einfache Ansicht als Standard, volles Jupyter auf Klick | Anfänger sollen nur sehen, was sie brauchen. Es gibt trotzdem keine abgespeckte zweite Umgebung. |
| eigener Debugger über `sys.settrace` | Der Debugger von JupyterLab läuft mit Python im Browser nicht. |
| KI mit eigenem Schlüssel | Ein gemeinsamer Schlüssel wäre in einer statischen Seite für alle lesbar. |
| Feedback und Live-Runden über eigene Dienste | Ein GitHub-Zugang darf nicht in die Seite, und Handys im Hörsaal brauchen eine Vermittlung. Beide sind abschaltbar und speichern selbst nichts dauerhaft. |
| IFC-Modell-Umgebung als eigene Seite | Die Programmierumgebung startet genauso schnell wie vorher, und beide können sich nicht stören. |
| ifc-lite liest, prüft und rechnet, Three.js zeichnet | ifc-lite liest IFC samt Geometrie, IDS, BCF und Kollisionen im Browser. Sein eigener Zeichner braucht WebGPU, das auf vielen Geräten fehlt. |
| „Bilder erkennen“ rechnet mit einem winzigen eigenen Netz (205 Zahlen) statt mit einer Bibliothek | Es lernt auf jedem Laptop in Sekunden, jede Zahl lässt sich zeigen, und seine Fehler sind echt. |
| „Sprache“ benutzt german-gpt2 (MIT) mit eigenem Rechenkern (9 KB WebAssembly) | Klein genug für den Browser, offen lizenziert, gut genug im Deutschen. Fertige Bibliotheken zeigen weder Zwischenstände noch lassen sie Schichten abschalten, und sie sind größer. |
| Das Sprachmodell liegt auf der Seite und nicht im Repo | 87 MB blieben für immer in der Geschichte des Repos. Ein Abruf beim Anbieter verriete ihm die IP-Adressen. |
| Geometrie-Labor rechnet mit Manifold (Apache-2.0, 600 KB WebAssembly), Three.js zeichnet | Manifold liefert beim Verbinden und Abziehen immer dichte Körper, dazu Volumen, Schnitt und Zahl der Durchbrüche. Ein CAD-Kern wie OpenCascade wäre um ein Vielfaches größer. |
| Stationen des Geometrie-Labors sind Werkzeuge, alle Texte und Aufgaben stehen in einer Datei | Jede Lehrperson legt ihre Inhalte selbst fest. |
| Modelle gehen nur für eine Live-Runde und nur auf Klick hinaus | Alle sollen dieselbe Datei haben, ohne dass sie dauerhaft auf einem Server liegt. |
| Python 3.13 und JupyterLite 0.7 bleiben fest | IfcOpenShell gibt es für den Browser nur für Python 3.13. Neuere Pyodide-Kernel bringen 3.14 mit. |
| Pakete unter Adressen mit Prüfsumme | Ein offener Tab kann nie eine alte Paketliste mit neuen Paketen mischen. |
| Lektion als eigene Datei neben dem Notebook, nur für Lehrende | Ein Original genügt. Die Fassungen für Vorlesung und Selbststudium entstehen daraus auf Klick. |
| Symbol immer mit Wort, außer in der Referentenansicht | Symbole allein verstehen Anfänger nicht. In der Referentenansicht zählt der Platz, dort helfen Tooltips. |

## Grenzen

- Python lässt sich im Notebook nur durch einen Neustart anhalten. GitHub Pages sendet die Kopfzeilen nicht, die ein Abbruch bräuchte.
- Löscht jemand die Websitedaten, sind die Dateien weg. Schutz bieten nur „Sichern“ oder ein verbundener Ordner.
- Der Debugger hält nur in Notebook-Zellen, nicht in `.py`-Dateien. Dasselbe gilt für die Blöcke.
- Ein Tab mit pandas braucht bis etwa 900 MB Arbeitsspeicher.
- Alle Seiten unter derselben Adresse teilen sich den Browserspeicher, bei GitHub Pages also alle Projekte von `bauinfo-hm.github.io`. Dort darf nichts liegen, dem man nicht vertraut.
- Was mit Paketen geht und was nicht, steht in der [README](../README.md#was-läuft-und-was-nicht).

Nicht mit echten Geräten oder Konten geprüft (Stand 1. Januar 2027): Screenreader, Android-Geräte, große Punktwolken auf schwachen Laptops, Vorführen mit echtem Beamer, Live-Runden im Hörsaal-WLAN, die Sicherung im OneDrive, die Workshops in Firefox und Safari.
