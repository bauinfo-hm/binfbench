# Betrieb

## Eine Änderung veröffentlichen

1. Änderung auf einem eigenen Zweig, dann Pull Request nach `main`. Der Lauf „bauen“ muss grün sein.
2. Nach dem Zusammenführen baut GitHub Actions und veröffentlicht, das dauert ein bis zwei Minuten. Änderungen nur an `docs/`, `tests/` oder der README lösen nichts aus.
3. Auf https://bauinfo-hm.github.io/binfbench/ kurz nachsehen. Der Browser kann bis zu zehn Minuten die alte Fassung zeigen.

Kleine Änderungen an `kurse.json` gehen direkt auf GitHub mit dem Stift. Ein Tippfehler stoppt die Veröffentlichung, die alte Fassung bleibt online.

**Zurücknehmen:** Im zusammengeführten Pull Request auf „Revert“, den neuen Pull Request zusammenführen. Ein anderer Weg ist nicht nötig, Dateien der Studierenden sind davon nicht betroffen.

### Was GitHub Actions tut

Alles steht in einer Datei, `.github/workflows/seite.yml`, mit zwei Aufgaben: „bauen“ und, nur auf `main`, „veroeffentlichen“.

- Gebaut werden nur Teile, die sich geändert haben, mehrere gleichzeitig. Der Rest kommt aus dem Zwischenspeicher. Ob ein Teil noch stimmt, entscheidet `werkzeuge/teile.py` anhand von Prüfsummen. Im Protokoll steht für jeden Teil „unverändert“ oder „neu gebaut“.
- Die Tests ohne Browser laufen mit dem Teil, zu dem sie gehören. Danach startet die fertige Seite einmal in Chrome und rechnet eine Zelle. Scheitert etwas davon, wird nichts veröffentlicht.
- Die ausführlichen Browsertests laufen nicht von selbst, weil sie lange dauern. Man startet die passenden vor dem Zusammenführen auf dem eigenen Rechner, siehe [entwickeln.md](entwickeln.md#testen).
- Den Zwischenspeicher kann man auf GitHub unter „Actions“, „Caches“ jederzeit löschen. Der nächste Lauf dauert dann länger, das Ergebnis ist dasselbe.

## Einstellungen des Repos

Sie stehen nicht im Code und müssen nach einem Umzug neu gesetzt werden.

| Wo unter „Settings“ | Einstellung | Warum |
|---|---|---|
| General | Default branch: `main` | Besucher sehen sonst einen alten Stand, und Dependabot und der Schutz von `main` richten sich nach diesem Zweig. |
| Pages | Source: GitHub Actions | sonst überschreibt GitHub die Seite mit dem Quellcode |
| Environments, `github-pages` | `main` darf veröffentlichen | |
| Rules, Rulesets | für `main`: nur über Pull Request, kein Löschen, kein Überschreiben des Verlaufs, Prüfung `bauen` muss bestehen | schützt die veröffentlichte Seite |
| Advanced Security | Private vulnerability reporting, Dependabot, Secret scanning mit Push protection, CodeQL | Der Meldeweg in `SECURITY.md` funktioniert nur, wenn das erste eingeschaltet ist. |
| Actions, General | Workflow permissions: nur lesen | Der Workflow fordert einzeln an, was er braucht. |
| Organisation | Zwei-Faktor-Anmeldung für alle | |

## Was regelmäßig zu tun ist

| Wann | Was |
|---|---|
| vor jedem Semester | Kurs über den Moodle-Link in einem privaten Fenster laden, mit einem Studierendenkonto anmelden, ein Notebook mit IFC und eines mit Diagrammen ausführen |
| am Tag vor einer Vorlesung mit neuem Material | Material hochladen. GitHub begrenzt Abfragen, danach kann die Dateiliste einige Stunden alt sein. |
| monatlich | den gesammelten Vorschlag von Dependabot für die Actions prüfen und zusammenführen |
| bei Wartungen des GitLab-Servers | in `kurse.json` unter `hinweise`, `aktuell` Text und Enddatum eintragen |
| einmal im Jahr, vor Ablauf | den GitHub-Zugang des Feedback-Dienstes erneuern. Der jetzige läuft etwa Ende 2027 ab. |
| bei einem neuen Dienst, Speicher oder einer neuen Anmeldung | `seite/datenschutz.html` und `seite/impressum.html` im selben Pull Request anpassen |

## Wenn etwas nicht geht

| Was man sieht | Ursache und Abhilfe |
|---|---|
| Statt der Umgebung erscheint die README oder ein 404 | Pages-Quelle steht nicht auf „GitHub Actions“. Umstellen und den letzten Lauf auf `main` neu starten. |
| Der Lauf bricht mit „kurse.json, Zeile …“ ab | Tippfehler in `kurse.json`, die Meldung nennt die Stelle. |
| Der Lauf bricht mit „Prüfsumme … stimmt nicht“ ab | Eine Datei beim Anbieter hat sich geändert oder kam beschädigt an. Erst neu starten. Bleibt es dabei, Herkunft prüfen und nie einfach die Prüfsumme austauschen. |
| Der Lauf bricht mit „enthält keinen Lizenztext“ ab | neues Paket, siehe [entwickeln.md](entwickeln.md#ein-python-paket-ergänzen) |
| Ein Kurs lädt nicht | Das LRZ-GitLab ist zeitweise nur im Hochschulnetz erreichbar. Hinweis in `kurse.json` eintragen, Material als ZIP in Moodle stellen. |
| „GitHub nimmt gerade keine Anfragen mehr an“ | Alle im selben Netz teilen sich 60 Abfragen pro Stunde. Es geht über jsDelivr weiter, das Material kann einige Stunden alt sein. |
| Studierende sehen eine alte Fassung | „Neue Version laden“ oben rechts. Fehlt der Knopf, Seite neu laden. |
| „Das hat auf unserer Seite nicht geklappt“ beim Feedback | Der Dienst antwortet nicht oder sein GitHub-Zugang ist abgelaufen, siehe [dienste.md](dienste.md#feedback). |
| Live-Runde startet nicht | Dienst prüfen. Die Vorführung läuft ohne ihn weiter. |
| Ein Zusatzdienst stört | Adresse in `jupyter-lite.json` leeren (`binfFeedback` oder `binfLive`). Nach der Veröffentlichung ist die Funktion verschwunden, sonst ändert sich nichts. |

Für Studierende gibt es in der Umgebung den Knopf „Hilfe“. Die Angaben am Ende der Fehlersuche enthalten Browser, Gerät und Meldung, aber keine Schlüssel.

## Was veraltet, wenn man nichts tut

Die Seite selbst läuft ohne Pflege weiter, denn alle Bausteine liegen in festen Fassungen dabei. Mit der Zeit altern Python, Pakete und JupyterLite. Ein größeres Update ist erst sinnvoll, wenn es IfcOpenShell im Browser für eine neuere Python-Version gibt. Die Schritte stehen in [entwickeln.md](entwickeln.md#versionen-anheben).
