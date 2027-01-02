# Echte Raspbots anschließen

In der [Roboter-Umgebung](https://bauinfo-hm.github.io/binfbench/workshop/index.html?workshop=robotik) fährt ein Programm zuerst virtuell. Danach schickt „Auf dem Roboter fahren“ dasselbe `run(bot)` an einen Raspbot V2. Oben im Fenster „Parcours“ steht, ob ein Roboter verbunden ist und ob es gerade Internet gibt.

**Stand 2. Januar 2027: nur mit einem nachgestellten Roboter geprüft, noch nicht am echten Gerät.** Beim ersten Mal die Räder in der Luft lassen und die Liste [Am Gerät prüfen](#am-gerät-prüfen) durchgehen.

## Ohne Roboter ausprobieren

[raspbot_bench.py](https://bauinfo-hm.github.io/binfbench/roboter/raspbot_bench.py) herunterladen und im Terminal starten, auf Mac oder Linux:

```bash
python3 raspbot_bench.py --probe --name "Roboter 3"
```

In der Roboter-Umgebung auf „Verbinden“ klicken, als Adresse `localhost` und den angezeigten Zugangscode eintragen.

## Einen Roboter einrichten

Einmal je Roboter, in dessen Terminal und mit Internet:

```bash
curl -O https://bauinfo-hm.github.io/binfbench/roboter/raspbot_bench.py
python3 raspbot_bench.py --name "Roboter 3"
```

Das Programm zeigt den Zugangscode, er bleibt auch nach einem Neustart gleich. Name, Adresse und Code am besten auf den Roboter kleben. Andere Programme, die den Roboter steuern, etwa die App von Yahboom, vorher beenden.

Damit es nach dem Einschalten von selbst läuft, `/etc/systemd/system/raspbot-bench.service` anlegen. `pi` ist der Name des Kontos auf dem Roboter, nicht `root`:

```ini
[Unit]
Description=BINF Bench auf dem Raspbot
After=network.target

[Service]
User=pi
ExecStart=/usr/bin/python3 /home/pi/raspbot_bench.py --name "Roboter 3"
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Danach `sudo systemctl enable --now raspbot-bench`. Den Code zeigt `systemctl status raspbot-bench`.

## WLAN und Internet

Zum Fahren reicht die Verbindung zum Roboter, Internet braucht es nicht.

- **Am einfachsten:** ein eigener Router im Raum, in den sich Roboter und Laptops einbuchen. Hängt er am Internet, muss niemand das WLAN wechseln.
- **WLAN des Roboters:** Der Laptop hat dann meist kein Internet. Umschalten kann die Bench das WLAN nicht, das darf keine Webseite. Sie verbindet sich aber von selbst wieder, sobald der Roboter erreichbar ist.
- **Vorher die App installieren** und mit Internet öffnen, bis unter „Verbinden“ steht: „Alles geladen. Diese Umgebung startet auch ohne Internet.“ Im gewöhnlichen Browser-Tab geht es nur weiter, solange niemand die Seite neu lädt.
- eduroam eignet sich nicht, dort sehen sich Geräte meist nicht.

Chrome und Edge fragen beim ersten Mal nach Geräten im lokalen Netzwerk: „Zulassen“. Firefox und Safari sperren den direkten Weg. Dort öffnet sich ein kleines Fenster des Roboters, das offen bleiben muss.

## Sicherheit

Der Roboter hält an, wenn das Programm endet oder einen Fehler hat, jemand „Stopp“ drückt, die Bench drei Sekunden lang nichts von sich hören lässt oder 180 Sekunden um sind (`--zeit`). Den großen Stopp-Knopf gibt es ohne Zugangscode auch auf der Seite des Roboters, `http://ADRESSE:8765`, etwa auf einem Handy. Stürzt der ganze Raspberry Pi ab, hilft nur der Schalter.

Wer den Zugangscode kennt, kann auf dem Roboter Programme ausführen. Code und Programme gehen unverschlüsselt durchs WLAN. Deshalb: eigenes WLAN mit Passwort, Standardpasswörter des Roboters ändern, nichts Vertrauliches auf dem Roboter, nie mit `sudo` starten. `--neuer-code` vergibt einen neuen Code.

## Am Gerät prüfen

1. **Linie:** Verbinden und den Roboter von Hand über das Band schieben. Über dem Band muss 0 stehen. Ist es umgekehrt, mit `--schwarz 1` starten.
2. **Reihenfolge:** Der linke Punkt gehört zum linken Sensor.
3. **Räder in der Luft:** `bot.set_motors(80, 0, 0, 0)` dreht nur vorne links, und zwar vorwärts.
4. **Stopp:** während der Fahrt „Stopp“ drücken, danach einmal das WLAN am Laptop ausschalten.
5. **Werte:** Geschwindigkeit und Lenkung sind am echten Roboter anders als im Simulator und müssen nachgestellt werden.

## Wie es gebaut ist

`seite/roboter/raspbot_bench.py` läuft auf dem Roboter, `extensions/workshop/src/leitung.ts` ist die Gegenseite in der Bench. Ändert sich, was sie austauschen, `FASSUNG` in beiden hochzählen. `tests/roboter.py` prüft das Programm, `tests/workshop.spec.mjs` und `tests/app.spec.mjs` die Verbindung, auch ohne Internet.
