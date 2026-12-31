# KI-Hilfe

Seitenleiste neben dem Notebook mit zwei Modi:

- **Lernen:** Die KI erklärt, gibt Tipps und stellt Fragen. Sie bekommt keine Werkzeuge und kann im Notebook nichts ändern.
- **Bauen:** Die KI legt Zellen an. Vorhandene Zellen ändert und Code startet sie erst nach Zustimmung.

Alles läuft im Browser. Anfragen gehen direkt an den Anbieter, den die Studierenden mit ihrem eigenen Schlüssel verbinden.
Voreingestellt ist Chat AI der GWDG. Der Schlüssel liegt im `localStorage` des Browsers, bis jemand auf „Trennen“ klickt.
Diesen Speicher teilen sich alle Seiten unter derselben Adresse, also zum Beispiel alle Seiten auf `bauinfo-hm.github.io`.
Ohne Schlüssel kopiert die Leiste Frage, Aufgabe und Code und öffnet Gemini oder Copilot im HM-Konto.

| Was | Wo |
| --- | --- |
| Knöpfe, ihre Texte und die Anweisungen an die KI | `src/funktionen.ts` |
| Anbieter und Wahl des Modells | `src/verbindung.ts` |
| Werkzeuge der KI und Ablauf | `src/gespraech.ts` |

Test nach `python werkzeuge/bauen.py`: `node extensions/ki-fragen/test.spec.mjs`. Er spielt die KI selbst und braucht keinen Schlüssel.
