# Eine eigene BINF Bench aufsetzen

Für alle, die die Umgebung unter eigener Adresse anbieten wollen, zum Beispiel für einen anderen Studiengang. Nötig sind ein GitHub-Konto und ein Browser. Ein Server, Schlüssel oder Kosten fallen nicht an.

Wer nur einen Kurs in die bestehende BINF Bench bringen möchte, braucht das hier nicht. Dafür genügt ein [Link für Moodle](https://bauinfo-hm.github.io/binfbench/moodle.html) mit der Adresse des eigenen Repos.

## 1. Kopie anlegen und veröffentlichen

1. Auf GitHub „Fork“ wählen. Den Haken bei „Copy the … branch only“ entfernen, damit `main` sicher dabei ist. Das Repo muss öffentlich sein, GitHub Pages für private Repos gibt es nur in bezahlten Tarifen.
2. Unter „Settings“, „General“ als „Default branch“ `main` einstellen.
3. Unter „Actions“ die Workflows einschalten. In einem Fork sind sie zunächst aus.
4. Unter „Settings“, „Pages“ bei „Source“ **GitHub Actions** wählen. Mit „Deploy from a branch“ erscheint statt der Umgebung der Quellcode.
5. Erst Schritt 2 unten erledigen, dann unter „Actions“ den Lauf „Seite bauen und veröffentlichen“ auf `main` mit „Run workflow“ starten.

Nach etwa drei Minuten steht die Seite unter `https://KONTO.github.io/REPO/`. Der Name des Repos ist frei, die Seite findet ihre Adresse selbst.

Lehnt GitHub die Veröffentlichung mit einem Hinweis auf „environment protection rules“ ab, unter „Settings“, „Environments“, „github-pages“ den Zweig `main` erlauben.

## 2. Anpassen, bevor Studierende sie benutzen

**Unbedingt:**

| Datei | Was |
|---|---|
| `jupyter-lite.json` | `binfFeedback` und `binfLive` leeren (`""`). Sonst zeigt deine Seite auf die Dienste des iabi e.V., die Anfragen von fremden Adressen ablehnen. `binfOnedriveMandant` leeren, er gehört zur Hochschule München. Eigene Dienste: [dienste.md](dienste.md). |
| `kurse.json` | eigene Kurse. Unter `anmeldung` und `hinweise` stehen Angaben zum LRZ-GitLab, die ohne dieses GitLab weg können. Mindestens `{"kurse": []}` muss bleiben. |
| `seite/impressum.html` | eigener Anbieter. Das jetzige Impressum gilt nur für den iabi e.V. |
| `seite/datenschutz.html` | eigener Verantwortlicher, zuständige Aufsichtsbehörde und nur die Dienste, die wirklich laufen |
| `SECURITY.md` | Adresse deines Repos, dazu unter „Settings“, „Advanced Security“ das „Private vulnerability reporting“ einschalten |

**Aussehen und Namen.** Namen, Logos und Erscheinungsbild des iabi e.V. und der Hochschule München sind von der Lizenz ausgenommen und müssen ersetzt werden:

| Was | Wo |
|---|---|
| Logo und App-Symbole | `seite/logo*.svg`, `seite/logo-*.png`, `seite/favicon.ico` |
| Farben | oben in `extension/style/index.css` und `seite/stil.css`, feste Farben im Ladebildschirm in `werkzeuge/bauen.py` und in `seite/manifest.webmanifest` |
| Name „BINF Bench“ | `appName` in `jupyter-lite.json`, `seite/`, `werkzeuge/bauen.py`, `extension/src/`, `extensions/*/src/`. Am einfachsten mit `git grep "BINF Bench"` suchen. |
| Startseite | `seite/index.html`, erstes Notebook `inhalte/Willkommen.ipynb` |
| „LRZ-GitLab“ in Menüs und Hilfe | `extension/src/ansicht.ts`, `extension/src/index.ts`, `extensions/hilfe/src/themen.ts`, `extensions/hilfe/src/pruefungen.ts` |
| KI-Anbieter und Links zu Gemini und Copilot | `extensions/ki-fragen/src/verbindung.ts` und `kopieren.ts` |
| Link zum Quellcode | `seite/lizenzen.html` |

`git grep -nE "hm\.edu|Hochschule|LRZ|iabi|bauinfo-hm|bauinformatik\.de"` zeigt am Ende, ob etwas vergessen wurde.

**Lizenz:** Der Code steht unter BSD-3-Clause, der Lizenztext muss dabeibleiben. Die Browser-Fassung von IfcOpenShell enthält Teile unter GPL-3.0. Die Seite `lizenzen.html` mit den Verweisen auf den Quellcode gehört deshalb zu jeder veröffentlichten Fassung.

## 3. Freiwillige Anschlüsse

| Anschluss | Was er bringt | Anleitung |
|---|---|---|
| GitLab-Anmeldung | Kurse, die nicht öffentlich sind | [README, „Kurse mit Anmeldung“](../README.md#kurse-mit-anmeldung), mit der eigenen Adresse als Redirect URI |
| OneDrive | Dateien der Studierenden in ihrem Hochschulkonto. Braucht eine Freigabe der IT. | [README, „Sicherung im OneDrive“](../README.md#sicherung-im-onedrive-ausgeschaltet) |
| Feedback, Live-Runden | Rückmeldungen aus der Umgebung, Abstimmen in der Vorlesung. Brauchen einen kleinen Server. | [dienste.md](dienste.md) |
| KI | Nichts einzurichten. Studierende tragen einen eigenen Schlüssel ein. | [KI fragen](../extensions/ki-fragen/README.md) |

## 4. Prüfen

1. Startseite öffnen, einen Kurs laden.
2. Im Notebook „Willkommen“ alle Zellen ausführen.
3. Mit `moodle.html` einen Link erzeugen und in einem privaten Fenster öffnen.
4. Impressum und Datenschutz öffnen.

Für den laufenden Betrieb geht es mit [betrieb.md](betrieb.md) weiter.

## Andere Server als GitHub Pages

`dist/` ist eine gewöhnliche statische Seite und läuft auf jedem Webserver mit HTTPS, auch in einem Unterordner. HTTPS ist Pflicht, weil der Browser sonst Service Worker und Ordnerzugriff sperrt. `.wasm` muss als `application/wasm` ausgeliefert werden. Veröffentlicht man anders als mit dem mitgelieferten Workflow, vorher `python werkzeuge/vorversionen.py ADRESSE` aufrufen, damit offene Tabs nach einem Update weiterlaufen.
