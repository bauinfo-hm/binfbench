# Anleitung für Lehrende

Vom eigenen Notebook zur Vorlesung, Schritt für Schritt. Du brauchst Chrome oder Edge am Computer. Programmieren musst du dafür nichts außer deinem Kursmaterial.

Zum Ausprobieren genügt ein kleines Notebook. Kaputtmachen kannst du nichts: Dein Original ändert sich nie, und niemand sieht etwas, bevor du es weitergibst.

## Auf einen Blick

| Wann | Was du tust |
|---|---|
| einmalig | Dozentenmodus einschalten, Dozentenschlüssel besorgen |
| vorher | Notebook hochladen, Lektion erstellen, einmal durchspielen |
| vor der Vorlesung | „Leeres Skript“ in Moodle stellen |
| in der Vorlesung | „Vorführen“, wenn du magst mit Live-Runde |
| danach | Mitschrift oder „Fürs Selbststudium“ in Moodle stellen |

Alles davon ist freiwillig. Du kannst die BINF Bench auch nur benutzen, damit Studierende deine Notebooks öffnen. Dann reicht [Schritt 7](#7-material-dauerhaft-als-kurs-anbieten).

## 1. Einmalig einrichten

1. Öffne die [BINF Bench](https://bauinfo-hm.github.io/binfbench/lab/index.html) und wähle „Mehr“, „Dozentenmodus einschalten“. Erst dann siehst du, was für Lehrende gedacht ist. Ausgeschaltet siehst du die BINF Bench so wie deine Studierenden.
2. Für Live-Runden brauchst du einen eigenen Dozentenschlüssel. Den bekommst du von den Verantwortlichen der BINF Bench, Kontakt im [Impressum](https://bauinfo-hm.github.io/binfbench/impressum.html). Er ist dir zugeordnet, gib ihn nicht weiter. Hast du ihn verloren, bekommst du einen neuen. Beim Dienst stehen dazu nur dein Name, das Datum und eine Prüfsumme.

## 2. Eine Lektion erstellen

Dein Notebook ist der Inhalt. Die Lektion ist das Drehbuch dazu: Sie legt fest, in welchen Schritten du durchgehst, was du fragst und wann die Lösung erscheint.

1. „Dateien“, „Hochladen“, dein Notebook (`.ipynb`) auswählen und öffnen.
2. „Mehr“, „Lektion zu diesem Notebook …“. Die BINF Bench schlägt aus den Überschriften und Zellen schon Schritte vor. Abschnitte mit „Aufgabe“, „Übung“ oder „Lösung“ werden zu „Selbst lösen“, die Lösung bleibt dann verborgen.
3. Geh die Schritte durch und passe sie an. Ein Klick auf einen Schritt öffnet sein Formular. Du musst nicht alles ausfüllen, Titel und Zellen genügen.
4. „Fertig“ klicken, dann „Ausprobieren“. So erleben Studierende die Lektion.

**Statt Python SQL?** Dann ist eine SQL-Datei (`.sql`) der Inhalt, und der Eintrag unter „Mehr“ heißt „Lektion zu dieser SQL-Datei …“. Beim Vorführen steht die Datenbank mit Tabellen und Beziehungen immer daneben, auch auf dem Beamer. Mehr dazu in der [README](../README.md#lektionen-in-sql).

Im Schritt steht nur, was dazugehört oder schon ausgefüllt ist. Alles Weitere, etwa Tipps, Eigenarbeit oder eine Frage mit Antworten, holst du unten über „Dazunehmen“. Mit „Schritt kopieren“ übernimmst du einen Schritt in eine andere Lektion, samt Text und Code. „Mit Wiederholung beginnen …“ holt Fragen aus einer früheren Lektion an den Anfang. Wer Lektionen lieber als Text schreibt, findet das [Format hier](lektion-format.md).

### IFC-Modell in einem Schritt

Leg die `.ifc`-Datei in denselben Ordner wie die Lektion und hol im Schritt „IFC-Modell“ dazu. Mit „Ansicht einstellen …“ drehst, schneidest und färbst du das Modell so, wie der Schritt beginnen soll. Mit „Bauteile suchen lassen …“ wird daraus eine Übung: Du klickst die richtigen Bauteile an, Studierende suchen sie und lassen ihre Auswahl prüfen.

Beim Vorführen steht das Modell neben dem Notebook. Was du drehst, schneidest oder misst, ist sofort auch auf dem Beamer zu sehen, samt Legende. Die Eigenschaften eines Bauteils siehst nur du. Studierende bekommen weiter nur ein Notebook, das Modell steckt darin (zusammen gepackt höchstens 8 MB, in der Live-Runde 5 MB). Große Modelle machen das Notebook spürbar langsamer beim Speichern.

### „Bilder erkennen“ in einem Schritt

Hol im Schritt „KI: Bilder erkennen“ dazu. Ohne weitere Angabe läuft das Beispiel mit den Rissen im Beton, ein eigener Fotosatz liegt als `.json` neben der Lektion. Mit „Anfang einstellen …“ gehst du so weit, wie der Schritt beginnen soll, zum Beispiel bis zur fertig trainierten KI. Lässt du das weg, macht der Schritt dort weiter, wo der davor aufgehört hat. Auf dem Beamer ist dieselbe Station zu sehen wie bei dir.

**Für den Anfang reichen drei Arten von Schritten:**

| Art | Wofür | Was du einträgst |
|---|---|---|
| Erklären | Neues zeigen | Erklärungen, eine je Zeile. Mit `3: Text` leuchtet dabei Zeile 3 des Codes auf. |
| Vorhersagen | alle denken mit, bevor der Code läuft | Frage, Antworten zur Auswahl, Nummer der richtigen |
| Selbst lösen | Studierende arbeiten allein | Lösung aus dem Notebook, Tipps, „Eigenarbeit in Minuten“ |

Die übrigen Arten stehen in der [README](../README.md#lektionen-notebooks-schritt-für-schritt). „Gemeinsam programmieren“ lohnt sich als Nächstes: Du klickst die Zeilen an, die erst in der Vorlesung entstehen sollen.

Hilfreich beim Vorführen: „Notiz für dich“ steht nur auf deinem Bildschirm, „Geplante Minuten“ zeigen dir, ob du in der Zeit liegst.

**Sichere deine Arbeit.** Notebook und Lektion liegen nur in diesem Browser. „Sichern“ oben lädt beides als ZIP herunter, „Mehr“, „Sicherung laden …“ holt es auf einem anderen Rechner zurück, zum Beispiel am Pult.

## 3. Das Notebook an die Studierenden geben

Startest du in der Vorlesung eine [Live-Runde](#5-live-runde-wenn-du-magst), bekommen alle das leere Skript dort. Für vorher, nachher oder ohne Live-Runde: Klick auf der Seite der Lektion auf eines der beiden Notebooks und stell die Datei in Moodle.

| Knopf | Wann | Lösungen |
|---|---|---|
| Leeres Skript | vor der Vorlesung, zum Mitarbeiten | fehlen ganz. Nur „Zeilen ordnen“ und „Werte eintragen“ enthalten, womit sie prüfen. |
| Fürs Selbststudium | danach, zum Üben | lassen sich aufdecken |

Studierende laden die Datei aus Moodle herunter und öffnen sie in der BINF Bench mit „Dateien“, „Hochladen“.

**Gib die `.lektion` und dein Original nicht weiter.** Darin stehen Lösungen und deine Notizen lesbar.

## 4. Vorführen

**Zehn Minuten vorher:**

1. Beamer anschließen und in den Anzeigeeinstellungen des Rechners „Erweitern“ wählen, nicht „Duplizieren“.
2. Lektion öffnen, „Vorführen“. Erlaubt der Browser die Frage nach den Bildschirmen, zeigt eine Skizze, wer was sieht.
3. Der erste Klick auf „Weiter“ macht das Bild auf dem Beamer groß.

Geht nur ein gespiegelter Bildschirm, nimm „Vorführen auf einem Bildschirm“. Deine Notizen siehst du dann nicht.

**Währenddessen** steht auf deinem Bildschirm die Referentenansicht mit Notizen, Uhr und dem, was als Nächstes kommt. Zeig mit der Maus auf ein Piktogramm, dann steht da, was es tut.

| Du möchtest … | So geht es |
|---|---|
| weiter oder zurück | Bild ab, Bild auf, auch mit einem Presenter |
| eine andere Stelle zeigen | im Notebook rollen, der Beamer geht mit. Was unter der gestrichelten Linie steht, sehen die Studierenden noch nicht. |
| dass alle zu dir schauen | Taste B, der Beamer wird schwarz |
| eine Lücke füllen | selbst tippen, oder „Weiter“ setzt die Musterlösung ein |
| mehr Zeit für die Eigenarbeit | „+1 min“ |
| größere Schrift | „Schrift größer“ |

## 5. Live-Runde, wenn du magst

Studierende stimmen ab, lösen Übungen mit und melden „Ich komme nicht mit“. Ohne Namen und ohne Konto.

1. In der Referentenansicht auf „Live-Runde starten“. Der Punkt am Piktogramm zeigt vorher, ob der Dienst bereit ist: grün ist gut, bei Rot sagt der Tooltip, woran es liegt.
2. Beim ersten Mal deinen Dozentenschlüssel eingeben. Der Browser merkt ihn sich. Arbeite an einem fremden Rechner deshalb von Anfang an in einem privaten Fenster: Dozentenmodus einschalten, dein Material mit „Sicherung laden …“ holen, vorführen. Mit dem Schließen ist alles wieder weg.
3. QR-Code und ID erscheinen auf dem Beamer. Studierende scannen den Code mit dem Handy oder klicken in der BINF Bench oben auf „Live“ und geben die ID ein. Bis zu 50 Personen können dabei sein.
4. Bei einem Schritt mit Antworten auf „Abstimmen lassen“. Das Ergebnis erscheint auf dem Beamer erst, wenn du die Frage schließt.
5. Rückmeldungen und Kommentare siehst nur du, ohne Namen. Wird es zu viel, klick neben „Kommentare sind erlaubt“ auf „Ausschalten“, dann kann niemand mehr schreiben, bis du sie wieder einschaltest. Die „Live-Ansicht“ zeigt alle Fragen und Ergebnisse der Runde.

Fällt das Netz aus, geht deine Vorführung normal weiter. Mit ihrem Ende ist die Runde samt Ergebnissen gelöscht, außer du speicherst die Auswertung. Für Noten oder Anwesenheit taugt sie nicht.

**Das Notebook kommt mit.** In der BINF Bench werden Studierende beim Beitreten gefragt, ob sie es laden möchten. Sie bekommen nur das leere Skript, nie deine Lektion, Lösungen oder Notizen. Brauchen sie dazu eine Datei, zum Beispiel eine CSV, wähl sie in der Referentenansicht neben „Notebook verteilt“ unter „Ändern“ aus.

**Was du vorn programmierst, können alle mitnehmen.** Studierende entscheiden selbst, wie:

| Sie wählen … | Dann passiert |
|---|---|
| Folgen | Dein Code, dein Schritt und die Zeile, in der du gerade bist, erscheinen von selbst in ihrem Notebook |
| Selbst programmieren | Nichts ändert sich von selbst. Unter jeder Zelle können sie deinen Code ansehen und übernehmen. |
| Unterschiede ansehen | Sie sehen nur die Zeilen, die bei dir anders sind. Dabei ändert sich nichts. Danach können sie genau diese Zellen übernehmen und ausführen. |
| Auf Stand bringen | Alles wird wie bei dir, und sie springen zu deinem Schritt. Eigener Code bleibt als Kopie darunter und läuft nicht mit. |

Die Lösung einer Lücke geht erst hinaus, wenn du sie vorn gefüllt hast.

## 6. Nach der Vorlesung

**Auswertung:** Setz im Formular der Lektion den Haken bei „Nach einer Live-Runde eine Auswertung anbieten“. Endet die Runde, fragt die BINF Bench, ob du sie speichern möchtest. Oben steht, was eine Wiederholung lohnt (weniger als 60 % richtig), darunter alle Fragen mit Ergebnis und die Rückmeldungen je Schritt. Es sind nur Anzahlen. Unter fünf Antworten steht kein Ergebnis darin, Kommentare nie.

1. In der Referentenansicht „Mitschrift herunterladen“, bevor du sie beendest. Das ist ein gewöhnliches Notebook mit allem, was zu sehen war, auch deinem live geschriebenen Code, ohne deine Notizen.
2. Mitschrift in Moodle stellen, zum Üben dazu „Fürs Selbststudium“.
3. Hast du an einem fremden Rechner etwas geändert, vor dem Schließen „Sichern“.

## 7. Material dauerhaft als Kurs anbieten

Mit einzelnen Dateien in Moodle kommst du weit. Für ein ganzes Semester ist ein Git-Repo bequemer: Studierende klicken einen Link, und neues Material kommt beim nächsten Öffnen von selbst.

1. Lege ein öffentliches Repo auf GitHub oder GitLab an und lade die Notebooks für Studierende hinein. Lektionen und Originale mit Lösungen gehören nicht dazu.
2. Erzeuge auf der Seite [Links für Moodle](https://bauinfo-hm.github.io/binfbench/moodle.html) einen Link und lege ihn in Moodle als „Link/URL“ an, Darstellung „Neues Fenster“.
3. Soll der Kurs auf der Startseite stehen oder nur für die Hochschule sichtbar sein, hilft [„Kurse pflegen“](../README.md#kurse-pflegen). Dafür brauchst du Schreibrechte in diesem Repo oder bittest die Verantwortlichen.

## 8. Den Robotik-Workshop einsetzen

Der Workshop enthält die Modularbeit als Notebook und daneben das Fenster „Parcours“ mit dem virtuellen Rover.

**Verteilen:** Auf der Seite [Links für Moodle](https://bauinfo-hm.github.io/binfbench/moodle.html) unter „Kurs oder Umgebung“ den Robotik-Workshop wählen. Mehr brauchen die Studierenden nicht.

**Auf echten Robotern fahren:** siehe [Echte Raspbots anschließen](roboter.md).

**In der Vorlesung zeigen:** Öffne den Workshop und führe die Zellen wie gewohnt aus. Mit dem Regler im Parcours spulst du an die Stelle, über die ihr sprecht. `fahren(run, strecke=42)` ergibt auf jedem Gerät dieselbe Strecke. Eine Lektion und eine Live-Runde legst du zu diesem Notebook genauso an wie zu jedem anderen.

**Abgaben prüfen:** Studierende geben `controller.py` ab. Im Dozentenmodus gibt es auf der Startansicht der Roboter-Umgebung die Karte „für Lehrende“. Das Notebook dort fährt alle Abgaben aus dem ZIP von Moodle auf Strecken, deren Nummern du selbst einträgst, und schreibt eine Tabelle für Excel. Die Nummern stehen nirgends in der BINF Bench. Gib sie nicht weiter und speichere sie nicht in einem öffentlichen Repo.

## 9. IFC-Modelle zeigen

In der [IFC-Modell-Umgebung](https://bauinfo-hm.github.io/binfbench/ifc/) zeigst du Modelle, und alle sehen auf ihrem Gerät dasselbe wie du. Zum Ausprobieren: „Beispielhaus ansehen“.

**Vorher:** Öffne dein Modell einmal und sieh nach, ob alles da ist. Ist es gepackt größer als 5 MB, kannst du es in der Runde nicht verteilen. Stell es dann in Moodle. Die Studierenden öffnen es selbst und folgen dir trotzdem. Interessante Stellen kannst du vorab unter „Anmerkungen“ festhalten und der Reihe nach durchgehen.

**Symbole mit Wörtern:** „Beschriftungen“ unten links zeigt zu jedem Symbol das Wort. Das hilft in der ersten Stunde, am Beamer und auf den Geräten der Studierenden jeweils für sich.

**In der Vorlesung:**

1. „Live“ öffnen. Beim ersten Mal unter „Für Lehrende“ den Dozentenmodus einschalten, er gilt auch für die Programmierumgebung.
2. „Beamerfenster öffnen“, das Fenster auf den Beamer ziehen und einmal hineinklicken. Der Bildschirm muss auf „Erweitern“ stehen.
3. „Live-Runde starten“, beim ersten Mal mit deinem Dozentenschlüssel. Auf dem Beamer stehen QR-Code und ID.
4. „Modelle verteilen“. Verteile nur Modelle, die du weitergeben darfst. Mit dem Ende der Runde sind sie beim Dienst gelöscht, auf den Geräten der Studierenden bleiben sie.

| Du möchtest … | So geht es |
|---|---|
| etwas zeigen | drehen, auswählen, schneiden, einfärben. Alle, die folgen, sehen es sofort. |
| in Ruhe die nächste Ansicht vorbereiten | „Alle sehen deine Ansicht“ anklicken, dann bleibt bei ihnen die letzte stehen. Der Beamer zeigt dich weiter. |
| alle zu einer Frage holen | „Abstimmen lassen“ oder „Wer ist fertig?“ |
| dass sie selbst suchen | „Wer ist fertig?“ stellen. Wer dreht oder klickt, schaut allein weiter und kommt mit „Zurück zur Ansicht von vorn“ wieder zu dir. |

**Die Grundlagen von IFC** haben einen eigenen Bereich: [IFC verstehen](https://bauinfo-hm.github.io/binfbench/ifc/?verstehen), auch oben rechts in der IFC-Modell-Umgebung. Jede Übung startet für sich und dauert 5 bis 10 Minuten: Frage oder Änderung im Text der Datei, und das Modell daneben antwortet. Ein Link mit Nummer führt direkt hinein, `ifc/?verstehen#6` zum Beispiel zur Beziehung als eigenem Objekt.

Eigene Übungen dazu:

1. Oben rechts auf den Namen der Sammlung klicken, „Dozentenmodus einschalten“, „Eigene Übungen“. Dort lassen sich die mitgelieferten ändern, löschen, umsortieren und neue anlegen, auch mit einem eigenen Modell (`.ifc` bis 5 MB).
2. Eine Aufgabe entsteht durch Vormachen: Fenster schließen, die Änderung im Text selbst machen, wieder öffnen und im Schritt „Meine Änderung ist die Lösung“ anklicken. Die Seite erkennt sie danach bei den Studierenden.
3. „Datei speichern“ und die Datei in Moodle stellen. Studierende öffnen sie oben rechts mit „Datei öffnen“. Liegt sie öffentlich im Netz, zum Beispiel auf GitHub, geht auch ein Link: `ifc/?verstehen=ADRESSE`. Lösungen stehen lesbar in der Datei, für Prüfungen ist das nichts.

**Ideen für Übungen**, alle mit dem Beispielhaus oder dem eigenen Export der Studierenden:

| Thema | Aufgabe |
|---|---|
| Aufbau von IFC | Eine Wand wählen, „So steht es in der Datei“ aufklappen und den Verweisen bis zum Geschoss und zum Material folgen. Dieselbe Zeile in VS Code suchen. |
| Guter Export | Das eigene Modell durch „Prüfen“, „Modell-Check“ schicken, Einstellungen beim Exportieren ändern, noch einmal prüfen. |
| IDS | Mit der Beispielprüfung herausfinden, warum das Haus drei Anforderungen nicht erfüllt. Danach unter „Selbst schreiben“ eine eigene Anforderung aufstellen und die Datei mit anderen tauschen. |
| Koordination | Die Haustechnik dazuladen, die fünf Kollisionen suchen und als BCF abgeben. |
| Änderungen | Unter „Prüfen“, „Fassungen“ die umgeplante Fassung dazuladen: Was ist anders, und welche Änderung hätte man im Bild übersehen? |
| Programmieren | Unter „Programmieren“, „Übungen und Dateien“ liegen fünf Übungen: Bauteile finden, Eigenschaften lesen, Mengen auswerten, eine eigene Prüfregel schreiben, das Modell ändern. |
| KI kritisch nutzen | Unter „KI fragen“ eine Frage zum Modell stellen und die Antwort von Hand nachprüfen, im Viewer oder mit der Liste. Im Modus „Bauen“ ein Skript schreiben lassen und jede Zeile erklären. Jede Person braucht dafür einen eigenen Schlüssel. |
| Pläne lesen | Im Erdgeschoss schneiden, als „Zeichnung“ speichern und mit dem Modell vergleichen: Was zeigt der Plan, was nur das Modell? |
| Mengen und Kosten | Unter „Liste“, „Mengen und Kosten“ Preise eintragen. Warum landet ein Bauteil in der falschen Kostengruppe, und welche Angabe im Modell ist schuld? |

**Eigene Programmierübungen:** Schreib sie unter „Programmieren“ mit Text- und Codezellen und speichere sie als Notebook. In Moodle hochladen reicht, die Studierenden ziehen die Datei ins Fenster. Liegt das Notebook öffentlich auf GitHub, öffnet ein Link Modell und Übung zusammen, siehe [Zusätze im Link](nachschlagen.md#zusätze-im-link-der-ifc-modell-umgebung). Abgegeben wird ebenfalls das gespeicherte Notebook, mit Ausgaben. In der Live-Runde sehen alle, was dein Code im Modell einfärbt, aber nicht den Code.

Modell-Check und Vergleich ersetzen keine vollständige Prüfung. Eigene Fehlermodelle öffnest du als Datei, sie bleiben auf deinem Gerät.

## 10. KI erleben

[KI erleben](https://bauinfo-hm.github.io/binfbench/ki/) hat zwei Werkzeuge: „Bilder erkennen“ und „Sprache“. Beide gehen denselben Weg, erst raten, dann ausprobieren, hineinschauen und Fehler suchen. Wer beide nacheinander benutzt, erkennt das gemeinsame Prinzip.

### Bilder erkennen

Hier bringen die Studierenden einer winzigen KI selbst etwas bei. Sie raten zuerst, geben Beispiele, sehen beim Lernen zu, schauen ins Netz hinein und suchen Bilder, auf die es hereinfällt. Alles ist echt gerechnet, auf dem eigenen Gerät und in Sekunden.

**Zum Zeigen am Beamer:** Spiegele das Fenster und frag vor jedem Klick in die Runde, was passieren wird. Drei Momente tragen besonders weit:

| Station | Frage vorher |
|---|---|
| Lernen, „absichtlich vertauscht“ | Merkt die KI, dass die Beschriftung falsch ist? |
| Austricksen, „Fuge“ | Was sagt sie zu etwas, das sie nie gesehen hat, und wie sicher? |
| Austricksen, „Beispiele zeigen und weiterlernen“ | Was wird besser, und was wird dabei schlechter? |

**Eigene Bilder:** Oben rechts auf den Namen des Fotosatzes klicken, „Dozentenmodus einschalten“, „Eigenen Fotosatz anlegen“.

1. Zwei Gruppen benennen und je mindestens 14 Bilder hineinziehen, besser 40 oder mehr. Die Seite schneidet sie quadratisch zu und verkleinert sie.
2. Fallen ergänzen: Dinge, die leicht zu verwechseln sind und in beiden Gruppen fehlen.
3. „Ausprobieren“ und einmal lernen lassen. Erkennt sie weniger als drei Viertel, sind sich die Gruppen zu ähnlich.
4. Speichern und die Datei in Moodle stellen. Studierende öffnen sie über denselben Knopf. Liegt sie öffentlich auf GitHub, geht auch ein [Link](nachschlagen.md#zusätze-im-link-von-ki-erleben).

Gut geht, was sich am Muster unterscheidet: Linien, Flecken, Kanten, Oberflächen. Farben sieht diese KI nicht. Nimm nur Bilder, die du weitergeben darfst und auf denen niemand zu erkennen ist.

### Sprache

Hier rechnet ein echtes, kleines deutsches Sprachmodell auf dem Gerät der Studierenden. Es lädt beim ersten Mal 87 MB. Lass es am besten schon vor der Stunde laden, nicht von allen zugleich im Hörsaal-WLAN.

| Station | Frage vorher |
|---|---|
| Raten | Welches Wort kommt als Nächstes? Wie sicher bist du? |
| Lenken | Wer bringt die KI mit dem kürzesten Satzanfang dazu, „Kaffee“ zu sagen? |
| Hineinschauen | Ab welcher Schicht steht die Antwort fest? Was passiert, wenn eine fehlt? |
| Ertappen | Kommt fünfmal dieselbe Antwort? Und wenn ja, stimmt sie dann? |

**Eigene Texte:** Oben rechts auf den Namen der Texte klicken, „Dozentenmodus einschalten“, „Eigene Texte festlegen“. Dort stehen alle Sätze, Zielwörter und Fragen. „Ausprobieren“, speichern und die Datei in Moodle stellen. Für einen [Link](nachschlagen.md#zusätze-im-link-von-ki-erleben) gilt dasselbe wie bei den Bildern.

Das Modell hat aus Texten im Internet gelernt und redet ungefiltert, auch mit Vorurteilen. Die Station „Ertappen“ macht das zum Thema. Probier eigene Sätze vorher aus.

## 11. Geometrie-Labor

Das [Geometrie-Labor](https://bauinfo-hm.github.io/binfbench/geometrie/) zeigt in 15 Themen und einer Werkstatt, wie geometrische Modellierung funktioniert. Jedes Thema dauert etwa fünf bis zehn Minuten und steht für sich.

**Am Beamer:** Thema öffnen, die Frage unter dem Bild stellen und abstimmen lassen, dann ausprobieren und erst danach „Auflösen“. Mit dem Mausrad gehst du näher heran, mit der Maus drehst du. Die Knöpfe oben links stellen die Ansicht wieder gerade.

| Aussage | Womit du sie zeigst |
|---|---|
| Ein Modell ist Bauanleitung oder Ergebnis. | „Bauanleitung oder Ergebnis?“: Wand dicker stellen, dann als Netz exportieren und dasselbe noch einmal versuchen |
| Ein Modell besteht aus Regeln, nicht nur aus Punkten. | „Skizze mit Bedingungen“: schiefes Viereck in acht Schritten festlegen, dann ein Maß ändern. Ein Klick auf „Noch 2 Freiheiten“ zeigt, was noch wackelt. |
| Rundungen kosten Genauigkeit oder Speicher. | „Aus rund wird eckig“: Wie viele Ecken, bis weniger als 1 % Beton fehlt? |
| Zusammenhang ist wichtiger als Aussehen. | „Ecken, Kanten, Flächen“: „Fehler 1“ bis „Fehler 3“ wählen und die Prüfungen vorlesen lassen |
| Regeln sind mehr wert als Maße. | „Regeln statt Maße“: Geschosshöhe ändern, mit und ohne Regeln |
| Beim Austausch geht Wissen verloren. | Werkstatt: als IFC speichern, in der IFC-Modell-Umgebung öffnen und nach den Schritten suchen |

**Mit KI bauen:** Jede Person verbindet einmal ihren eigenen Schlüssel der GWDG. Am Beamer kannst du mit deinem vorführen, zu sehen ist er nicht. Lohnend ist der Vergleich: erst beschreiben, dann unter „Von Hand verfeinern“ ansehen, welche Skizzen die KI gezeichnet hat, und ein Maß selbst ändern. Sie irrt sich bei Maßen und Passungen. Ohne Schlüssel geht es über „Ohne Schlüssel“ mit Gemini oder Copilot im Hochschulkonto.

**Für den 3D-Drucker:** „Für den 3D-Druck vorbereiten“ prüft das Modell und speichert eine STL in Millimetern. Danach kommt wie gewohnt das Druckprogramm (Slicer).

**Eigene Inhalte:** Oben rechts auf den Namen der Inhalte klicken, „Dozentenmodus einschalten“, „Diese Inhalte ändern“.

1. Themen weglassen, umordnen oder dazunehmen. Dasselbe Werkzeug darf mehrfach vorkommen.
2. Auf der Bühne einstellen, womit es losgehen soll, und „Stand als Anfang“ oder „Stand als Beispiel“ wählen.
3. Frage und Aufgaben schreiben. Mit einem Ziel, etwa „Volumen genau 2 m³“, erkennt die Seite selbst, wenn es geschafft ist.
4. „Ausprobieren“, dann „Datei speichern“ und in Moodle stellen. Die Studierenden öffnen sie über denselben Knopf oben rechts. Liegt sie öffentlich auf GitHub, geht auch ein [Link](nachschlagen.md#zusätze-im-link-des-geometrie-labors).

Gut zu wissen: Welche Aufgaben geschafft sind, merkt sich nur der Browser der Studierenden. Du siehst davon nichts. Die Grenzwerte bei Treppe und Wand sind Beispiele für den Unterricht.

## 12. Zwillings-Werkstatt

Die [Zwillings-Werkstatt](https://bauinfo-hm.github.io/binfbench/zwilling/) führt den ganzen Weg vom Sensor bis zur Entscheidung vor: messen, übertragen, verstehen, erproben. Links ist das Bauwerk, daneben sein Zwilling, der nur weiß, was angekommen ist. Es gibt 14 Fälle an einer Brücke und einem Haus. Ein Fall dauert etwa fünf bis fünfzehn Minuten, der Prüfstand länger.

**Am Beamer:** Fall öffnen, die Frage unter den Kurven stellen und abstimmen lassen, dann ausprobieren und erst danach auflösen. Die blaue Linie in den Kurven ist „jetzt“, ziehen verschiebt sie.

| Aussage | Womit du sie zeigst |
|---|---|
| Ein Bauwerk bewegt sich auch ohne Schaden. | „Die Brücke, die sich jeden Tag bewegt“: erst feste Grenzen, dann „was der Zwilling erwartet“ |
| Reichweite, Batterie und Datenmenge hängen zusammen. | „Der nächste Empfang ist 4 km weit weg“ |
| Aus 4 Byte Messwert wird ein Vielfaches im Netz. | „Eine Nachricht auspacken“ |
| Ein offener Broker nimmt alles an. | „Funkstille und falsche Werte“: Anmeldung aus- und einschalten |
| Ein Alarm ist noch keine Diagnose. | „Die Brücke schwingt schneller“, „Das Lager steht still“, „Nach dem Hochwasser“ |
| Ein Zwilling ist nur so gut wie seine Sensoren und seine Lernzeit. | „Die Brücke auf dem Prüfstand“: Sensoren weglassen, Lernzeit kürzen, vergleichen |

„Unbekannter Fall“ würfelt jedes Mal neu und eignet sich als Wettbewerb: Wer liegt fünfmal richtig? Die Messwerte lassen sich als CSV mitnehmen und im Notebook mit pandas auswerten.

**Eigene Anwendungsfälle:** Oben rechts auf den Namen der Inhalte klicken, „Dozentenmodus einschalten“, „Diese Inhalte ändern“.

1. In einer freien Werkstatt Sensoren und Netz einstellen und unter „Erproben“ etwas passieren lassen.
2. „Diese Inhalte ändern“, „Fall dazu“. Der neue Fall beginnt mit dem, was gerade eingestellt ist.
3. Frage, Aufgaben und Diagnose schreiben. „Geheim halten, was passiert“ macht daraus einen Kriminalfall.
4. „Ausprobieren“, „Datei speichern“ und in Moodle stellen. Die Studierenden öffnen sie über denselben Knopf. Liegt sie öffentlich auf GitHub, geht auch ein [Link](nachschlagen.md#zusätze-im-link-der-zwillings-werkstatt).

**Was vereinfacht ist:** Bauwerke, Wetter, Schäden, Preise und Batterien sind Modelle mit runden Beispielwerten, kein Nachweis nach Norm. Der Zwilling rechnet mit einem gelernten Zusammenhang, nicht mit Finiten Elementen. Sendezeit bei LoRaWAN und Aufbau der MQTT-Nachricht sind dagegen so gerechnet wie in echt. Verschickt wird nichts.

## Wenn etwas hakt

| Was du siehst | Was hilft |
|---|---|
| „Lektion zu diesem Notebook …“ fehlt unter „Mehr“ | Dozentenmodus einschalten und das Notebook nach vorn holen |
| Zellen der Lektion gibt es nicht mehr | Du hast das Notebook geändert. Unter „Bearbeiten“ die Zellen im genannten Schritt neu wählen. |
| Der Beamer zeigt deine Notizen | Der Bildschirm wird gespiegelt. Auf „Erweitern“ stellen oder unter „Bildschirme“ tauschen. |
| Kein Fenster für den Beamer | Der Browser blockiert es. Neue Fenster für diese Seite erlauben. |
| „Vorführung fortsetzen?“ | „Neu beginnen“ startet von vorn, der alte Stand bleibt als Datei |
| Live-Runde startet nicht | Ohne weitermachen und danach den Verantwortlichen Bescheid geben |
| Studierende kommen nicht in die Live-Runde | am Handy WLAN ausschalten und mobile Daten nehmen |
