# Echte Raspbots anschließen

In der [Roboter-Umgebung](https://bauinfo-hm.github.io/binfbench/workshop/index.html?workshop=robotik) liegen rechts zwei Fenster: „Parcours“ für den virtuellen Rover und „Roboter“ für den echten Raspbot V2. Dort siehst du Kamera, Sensoren und Zustand, und fährst von Hand. Der Punkt im Reiter ist grün, solange ein Roboter verbunden ist.

**Stand 2. Januar 2027:** Einrichten und Verbinden klappen an einem echten Raspbot V2 (Python 3.11), Linien- und Abstandssensor liefern Werte. Fahren, Kamera und Licht sind dort noch nicht geprüft. Beim ersten Mal die Räder in der Luft lassen und die Liste [Am Gerät prüfen](#am-gerät-prüfen) durchgehen.

## Verbinden

1. Roboter einschalten, auf den Signalton warten und den Rechner mit seinem WLAN „Raspbot-Nummer“ verbinden.
2. Im Fenster „Roboter“ auf „Verbinden“ klicken. Die Bench sucht unter `192.168.1.11`.

## Fahren

Unter jeder Zelle, die `fahren(…)` aufruft oder eine Funktion wie `run(bot)` enthält, stehen zwei Knöpfe:

- **Im Parcours** führt die Zelle aus und lässt den virtuellen Rover fahren.
- **Auf dem Roboter** führt dieselbe Zelle aus und lässt den echten fahren. Ohne Verbindung ist der Knopf grau und öffnet das Verbinden, während der Fahrt stoppt er.

„Ausführen“ und Umschalt + Enter fahren immer virtuell. Auf den Roboter kommt nur diese eine Zelle, sie muss also alles enthalten, was das Programm braucht.

## Einen Roboter einrichten

Einmal je Roboter, alles aus der Umgebung heraus: „Verbinden“, dann „Roboter zum ersten Mal einrichten“. Die Bench erzeugt ein Notebook, das man in das Jupyter des Roboters zieht und dort ausführt. Einzutippen ist nichts, der Roboter heißt wie sein WLAN, und die Datei passt für alle. Es legt `raspbot_bench.py` ab, startet es und trägt es mit `crontab` für jedes Einschalten ein. Noch einmal einrichten ersetzt die alte Fassung. Andere Programme, die den Roboter steuern, etwa die App von Yahboom, vorher beenden.

Hängen Roboter in einem gemeinsamen WLAN, steht ihre Adresse unter „Andere Adresse oder Zugangscode“.

## Ohne Roboter ausprobieren

[raspbot_bench.py](https://bauinfo-hm.github.io/binfbench/roboter/raspbot_bench.py) herunterladen und auf Mac oder Linux im Terminal starten, dann als andere Adresse `localhost` eintragen:

```bash
python3 raspbot_bench.py --probe --name "Roboter 3"
```

## WLAN und Internet

Zum Fahren reicht die Verbindung zum Roboter, Internet braucht es nicht.

- **Am einfachsten:** ein eigener Router im Raum, in den sich Roboter und Laptops einbuchen. Hängt er am Internet, muss niemand das WLAN wechseln.
- **WLAN des Roboters:** Der Laptop hat dann meist kein Internet. Umschalten kann die Bench das WLAN nicht, das darf keine Webseite. Sie verbindet sich aber von selbst wieder, sobald der Roboter erreichbar ist.
- **Vorher die App installieren** und mit Internet öffnen, bis unter „Verbinden“ steht: „Alles geladen. Diese Umgebung startet auch ohne Internet.“ Im gewöhnlichen Browser-Tab geht es nur weiter, solange niemand die Seite neu lädt.
- eduroam eignet sich nicht, dort sehen sich Geräte meist nicht.

Chrome und Edge fragen beim ersten Mal nach Geräten im lokalen Netzwerk: „Zulassen“. Firefox und Safari sperren den direkten Weg. Dort öffnet sich ein kleines Fenster des Roboters, das offen bleiben muss.

## Sicherheit

Der Roboter hält an, wenn das Programm endet oder einen Fehler hat, jemand „Stopp“ drückt, die Bench drei Sekunden lang nichts von sich hören lässt oder 180 Sekunden um sind (`--zeit`). Von Hand fährt er nur, solange der Knopf gedrückt ist. Den großen Stopp-Knopf gibt es auch auf der Seite des Roboters, `http://ADRESSE:8765`, etwa auf einem Handy. Stürzt der ganze Raspberry Pi ab, hilft nur der Schalter.

Fremde Webseiten kommen an den Roboter nicht heran. Wer aber in seinem WLAN ist, kann ihn steuern, Programme darauf ausführen und durch die Kamera sehen, genau wie über sein Jupyter. Alles geht unverschlüsselt durchs WLAN. Deshalb: eigenes WLAN mit Passwort und nichts Vertrauliches auf dem Roboter. In einem WLAN mit Fremden das Programm mit `--code 123456` (eigene sechs Ziffern) und `--einrichten` im Terminal starten, dann fragt es nach diesem Code.

## Am Gerät prüfen

1. **Linie:** Verbinden und den Roboter von Hand über das Band schieben. Über dem Band muss 0 stehen. Ist es umgekehrt, unter „Stimmt die Linie?“ umkehren.
2. **Reihenfolge:** Der linke Punkt gehört zum linken Sensor.
3. **Räder in der Luft:** „Vorwärts“ dreht alle vier nach vorn, „Links drehen“ die linken zurück und die rechten vor.
4. **Stopp:** während der Fahrt „Stopp“ drücken, danach einmal das WLAN am Laptop ausschalten.
5. **Werte:** Geschwindigkeit und Lenkung sind am echten Roboter anders als im Simulator und müssen nachgestellt werden.

## Wie es gebaut ist

`seite/roboter/raspbot_bench.py` läuft auf dem Roboter, `extensions/workshop/src/leitung.ts` ist die Gegenseite in der Bench. Die Knöpfe an der Zelle stehen in `startleiste.ts`, die Wahl des Ziels in `pakete/raspbot/src/raspbot/wohin.py`. Ändert sich, was sie austauschen, `FASSUNG` in beiden hochzählen. `tests/roboter.py` prüft das Programm, `tests/workshop.spec.mjs` und `tests/app.spec.mjs` die Verbindung, auch ohne Internet.
