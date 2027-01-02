# Anleitungen zur BINF Bench

Hier steht alles, was man braucht, um die BINF Bench zu verstehen, selbst aufzusetzen, zu betreiben und weiterzuentwickeln. Die [README](../README.md) beschreibt dagegen alle Funktionen im Einzelnen.

| Ich möchte … | Anleitung |
|---|---|
| meine Notebooks in der Vorlesung einsetzen | [lehrende.md](lehrende.md) |
| ein IFC-Modell in der Vorlesung zeigen und verteilen | [lehrende.md, „IFC-Modelle zeigen“](lehrende.md#9-ifc-modelle-zeigen) |
| zeigen, wie eine KI lernt und wie ein Sprachmodell schreibt, mit eigenen Bildern und Texten | [lehrende.md, „KI erleben“](lehrende.md#10-ki-erleben) |
| geometrische Modellierung zeigen und üben lassen | [lehrende.md, „Geometrie-Labor“](lehrende.md#11-geometrie-labor) |
| mit Sensordaten, IoT und digitalen Zwillingen üben lassen | [lehrende.md, „Zwillings-Werkstatt“](lehrende.md#12-zwillings-werkstatt) |
| echte Raspbots anschließen | [roboter.md](roboter.md) |
| den Robotik-Workshop einsetzen und Abgaben prüfen | [lehrende.md, „Den Robotik-Workshop einsetzen“](lehrende.md#8-den-robotik-workshop-einsetzen) |
| einen Kurs eintragen oder einen Link für Moodle bauen | [README, „In Moodle einbinden“ und „Kurse pflegen“](../README.md#in-moodle-einbinden) |
| eine Lektion von Hand, mit Skript oder KI schreiben | [lektion-format.md](lektion-format.md) |
| verstehen, wie alles zusammenhängt und warum es so gebaut ist | [aufbau.md](aufbau.md) |
| die BINF Bench unter eigener Adresse oder für eine andere Hochschule aufsetzen | [einrichten.md](einrichten.md) |
| sie veröffentlichen, aktuell halten und Störungen beheben | [betrieb.md](betrieb.md) |
| am Code arbeiten, testen, Pakete oder Funktionen ergänzen | [entwickeln.md](entwickeln.md) |
| nachschlagen, was eine Einstellung, ein Link-Zusatz oder ein Dateifeld bedeutet | [nachschlagen.md](nachschlagen.md) |
| die Dienste für Feedback und Live-Runden selbst betreiben | [dienste.md](dienste.md) |
| eine Sicherheitslücke melden | [SECURITY.md](../SECURITY.md) |

## Was nicht in diesem Repo liegt

| Was | Wo | Warum |
|---|---|---|
| Kursmaterial | eigene Git-Repos, eingetragen in [kurse.json](../kurse.json) | Jeder Kurs wird unabhängig von der Umgebung gepflegt. |
| Code und Zugänge der beiden Dienste | privates Repo `iabi_server`, Ordner `hosting/bench-feedback` und `hosting/bench-live` | Dort stehen Angaben zum Server. Die Schnittstellen sind in [dienste.md](dienste.md) vollständig beschrieben. |
| eingegangenes Feedback | privates Repo `bauinfo-hm/binfbench-feedback` | Screenshots und Namen sollen nicht öffentlich sein. |
| Schlüssel und Passwörter | nur beim jeweiligen Dienst | Dieses Repo ist öffentlich. Für Bau und Veröffentlichung braucht es kein einziges Geheimnis. |

Ändert sich etwas an Aufbau, Betrieb oder Schnittstellen, gehört die passende Anleitung in denselben Pull Request.
