# Die Dienste für Feedback und Live-Runden

Zwei Funktionen brauchen eine Gegenstelle im Netz. Beide sind freiwillig: Ohne Adresse in `jupyter-lite.json` gibt es sie in der Umgebung nicht.

Für die BINF Bench der Hochschule München laufen sie auf einem Server des iabi e.V. Code, Einrichtung und Betrieb liegen im privaten Repo `iabi_server`, in den README der Ordner `hosting/bench-feedback` und `hosting/bench-live`. Dort steht für Verantwortliche auch, wie man Schlüssel erneuert und neu ausrollt.

Wer eine eigene BINF Bench betreibt, kann mit den folgenden Beschreibungen eigene Dienste schreiben. Jeder genügt als einzelnes kleines Programm.

## Für beide gilt

- HTTPS ist Pflicht, für Live-Runden auch WebSocket (`wss`).
- Der Dienst nimmt nur Anfragen mit der eigenen Seite im Kopf `Origin` an, zum Beispiel `https://konto.github.io`, und schickt sie in `Access-Control-Allow-Origin` zurück. Das hält fremde Webseiten ab, ersetzt aber keine Anmeldung.
- Nicht je IP-Adresse begrenzen. Im Hochschulnetz teilen sich viele Geräte eine.
- Keine Inhalte und IP-Adressen protokollieren. Was der Dienst verarbeitet, gehört in `seite/datenschutz.html`, bevor die Adresse eingetragen wird.
- Schlüssel stehen nur auf dem Server.

## Feedback

Einstellung: `binfFeedback`, zum Beispiel `https://dienst.example/feedback`. Aufrufende Seite: `extensions/hilfe/src/feedback.ts`.

Die Umgebung schickt `POST` mit `Content-Type: application/json`. Der Browser fragt deshalb vorher mit `OPTIONS`, auch darauf muss der Dienst antworten.

```json
{
  "nummer": "3f0c8a52-4c1e-4b57-9d0e-0a1b2c3d4e5f",
  "art": "Problem",
  "text": "Höchstens 4000 Zeichen",
  "name": "",
  "angaben": { "Geöffnet": "…", "Ansicht": "…", "Gerät": "…", "Version": "…" },
  "bild": "JPEG in Base64, ohne data:-Vorsatz, darf fehlen"
}
```

`art` ist `Problem`, `Idee` oder `Lob`. `nummer` bleibt bei einem zweiten Versuch gleich, damit das Bild nicht doppelt abgelegt wird.

| Antwort | Was die Umgebung zeigt |
|---|---|
| 2xx | „Dein Feedback ist angekommen.“ |
| 429 | „Heute kam schon sehr viel Feedback an.“ |
| alles andere | „Das hat auf unserer Seite nicht geklappt.“ Der Text bleibt stehen. |

Der vorhandene Dienst legt daraus ein GitHub-Issue an. Dafür hat sich bewährt:

- Ein **eigenes, privates Repo** für Issues und Bilder. Das Ablegen von Bildern braucht Schreibrecht auf „Contents“, im Repo der Umgebung wäre das Zugriff auf den Code.
- Ein Fine-grained Token nur für dieses Repo, mit „Issues“ und „Contents“ auf „Read and write“. Er läuft ab, spätestens nach der gewählten Frist, und das sollte im Kalender stehen.
- Text von außen entschärfen: Markdown, HTML, `@name` und `#12` dürfen im Issue nicht wirken.
- Grenzen für Größe (5 MB) und Anzahl (100 am Tag). Ohne Anmeldung kann trotzdem jemand Unsinn schicken.

## Live-Runden

Einstellung: `binfLive`, zum Beispiel `https://dienst.example/live`. Aufrufende Seiten: `extensions/lektion/src/live.ts` für die Lehrperson, `teilnehmen.ts` für Studierende, `leitung.ts` für die Verbindung, `umfrage.ts` für Fragen und Antworten. Beschrieben ist Fassung 2. Pfade unten gelten ab dieser Adresse.

### Bereitschaft

`GET /gesund` antwortet mit dem Text `bench-live 2`. Die Umgebung vergleicht ihn mit `FASSUNG` in `leitung.ts` und zeigt Lehrenden danach einen grünen oder roten Punkt. Ändert sich, was beide einander schicken, zählt die Nummer auf beiden Seiten gemeinsam hoch. Zusätzlich öffnet die Umgebung zur Probe `/r/222222` und erwartet den Code 4004.

### Runde starten

`POST /neu` mit `{"schluessel": "…"}`. Nach einem Neuladen oder Neustart kommen `id` und `zutritt` der alten Runde mit, dann geht sie mit derselben ID weiter.

Der Inhalt ist JSON, aber ohne passenden `Content-Type`. So entfällt die Vorabfrage des Browsers.

| Antwort | Bedeutung |
|---|---|
| 200 mit `{"id", "zutritt", "qr": {"n", "d"}}` | `id`: 6 Zeichen aus `23456789ABCDEFGHJKMNPQRSTUVWXYZ`. `zutritt`: 32 Hex-Zeichen, nur für die Lehrperson. `qr`: Kantenlänge in Modulen und SVG-Pfad. |
| 401 | Dozentenschlüssel falsch |
| 503 | zu viele Runden |

Der QR-Code führt zu `/#ID`. Dort liefert der Dienst die Seite fürs Handy selbst aus, sie ist nicht Teil dieses Repos.

### Verbindung

WebSocket auf `/r/ID`. Die erste Nachricht sagt, wer da ist: `D` und der Zutritt für die Lehrperson, `G` und 16 Hex-Zeichen Zufallsnummer für ein Gerät.

| Richtung | Nachricht |
|---|---|
| Lehrperson an Dienst | `{"art":"lage","neu":true,"lage":{…}}` stellt oder ändert die Frage. `lage: null` nimmt sie weg, `neu` löscht die Antworten. |
| | `{"art":"tuer","zu":true}` sperrt den Beitritt |
| | `{"art":"ende"}` beendet die Runde |
| Dienst an Lehrperson | `{"art":"runde","lage","zu"}` nach dem Anmelden |
| | `{"art":"stand","da":12,"stimmen":{"A":5},"signale":{"panik":1}}`, höchstens viermal je Sekunde |
| Gerät an Dienst | eine Antwort wie unten, `-` nimmt sie zurück. Dazu `panik`, `schnell`, `beispiel`, `begriff`, mit `-aus` zurückgenommen. |
| Dienst an Gerät | `{"art":"da","lage","wahl","signale"}` nach dem Anmelden |
| | `{"art":"lage","neu","lage"}` bei jeder Änderung |

Eine `lage` enthält `art`, `frage`, `offen` und je nach Art weitere Felder:

| `art` | Weitere Felder | Erlaubte Antwort |
|---|---|---|
| `wahl` | `antworten`, 2 bis 6 | `A` bis `F` |
| `zeile` | `zeilen` | Nummer der Zeile, von 1 an |
| `ordnen` | `zeilen`, schon gemischt, höchstens 26 | jede Zeile genau einmal als Buchstabe, zum Beispiel `CAB` |
| `werte` | `tabelle` mit `namen` und `zeilen` | je Feld `1` oder `0`, ob es stimmt |
| `fertig` | | `J` |

Dazu kommt `richtig` in der Form der Antwort. Der Dienst darf es erst an Geräte geben, wenn die Frage geschlossen ist.

Endet die Verbindung mit einem dieser Codes, versucht die Umgebung es nicht von selbst weiter:

| Code | Grund |
|---|---|
| 4000 | Runde beendet |
| 4001 | Zutritt falsch |
| 4003 | Beitritt gesperrt |
| 4005 | in einem anderen Fenster verbunden |
| 4029 | Runde voll |
| 1003 | unerlaubte Nachricht |
| 1008 | zu viele Nachrichten |

Bei 4004, Runde unbekannt, gibt ein neues Gerät sofort auf. Wer schon dabei war, versucht es noch einige Male, falls der Dienst gerade neu startet. Nach jedem anderen Ende verbindet sich die Umgebung selbst wieder.

### Datenschutz

Der Dienst soll von Geräten nur die festen Zeichen oben annehmen. Passt eine Antwort nicht zur laufenden Frage, zählt sie nicht, alles andere trennt die Verbindung. Dann können weder Namen noch freie Texte ankommen. Alles bleibt im Arbeitsspeicher und verschwindet mit der Runde. Für Prüfungen oder Noten taugt das Ergebnis nicht, denn mit mehreren Fenstern kann man mehrfach abstimmen.
