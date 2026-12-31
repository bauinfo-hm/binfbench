# KI fragen

Seitenleiste für Notebooks, SQL-Dokumente und geöffnete Datenbanken. Sie bezieht sich auf das Dokument, das vorn liegt.

- **Lernen:** Die KI erklärt, gibt Tipps und stellt Fragen. Sie bekommt keine Werkzeuge und kann nichts ändern.
- **Bauen:** Die KI legt Zellen oder SQL-Anweisungen an. Vorhandenes ändert und Code startet sie erst nach Zustimmung.
- **Üben:** Aufgaben zur Prüfungsvorbereitung aus den Notebooks auf dem Gerät. Zur Wahl stehen Notebook, Bereich (aus den
  Überschriften), Art und Schwierigkeit. „Im Notebook lösen“ sammelt die Aufgaben in `Meine Aufgaben.ipynb`, „Lösung prüfen“
  liest die Lösung dort oder aus dem Eingabefeld. An die KI gehen der gewählte Bereich ohne Ausgaben, die Dateinamen der
  früheren Notebooks im selben Kurs und die Lösung. Überschriften mit „nicht prüfungsrelevant“ bleiben bei
  „Ganzes Notebook“ außen vor.

Bei SQL sieht die KI das Dokument, die letzte Fehlermeldung und den Aufbau der Tabellen, aber keine Zeilen daraus. Braucht sie
welche, zeigt die Leiste genau diese Zeilen und fragt vorher. Werte in `INSERT` kürzt `ohneWerte` in `extensions/sql/src/ki.ts`:
Bei der ausgewählten Anweisung gehen höchstens drei Zeilen mit, bei allen anderen keine.
Der Befehl `binfbench-ki:fragen` schaltet die Leiste an und aus und meldet den Stand über `isToggled`.

Alles läuft im Browser. Anfragen gehen direkt an den Anbieter, den die Studierenden mit ihrem eigenen Schlüssel verbinden.
Voreingestellt ist Chat AI der GWDG. Der Schlüssel liegt im `localStorage` des Browsers, bis jemand auf „Trennen“ klickt.
Diesen Speicher teilen sich alle Seiten unter derselben Adresse, also zum Beispiel alle Seiten auf `bauinfo-hm.github.io`.
Ohne Schlüssel kopiert die Leiste Frage, Aufgabe und Code und öffnet Gemini oder Copilot im HM-Konto.

| Was | Wo |
| --- | --- |
| Knöpfe, ihre Texte und die Anweisungen an die KI | `src/funktionen.ts` |
| Anbieter und Wahl des Modells | `src/verbindung.ts` |
| Üben: Auswahl, Anweisung an die KI, Aufgabenheft | `src/ueben.ts`, Bereiche in `src/material.ts` |
| Ablauf des Gesprächs | `src/gespraech.ts` |
| Was die KI sieht und tun kann | `src/notebook.ts`, `src/sql.ts` und `extensions/sql/src/ki.ts` |

Test nach `python werkzeuge/bauen.py`: `node extensions/ki-fragen/test.spec.mjs`. Er spielt die KI selbst und braucht keinen Schlüssel.
Die Bereiche prüft `node tests/ki.mjs` ohne Browser.
