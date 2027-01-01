# Weiterleitung für Feedback

`feedback.js` nimmt Feedback aus der BINF Bench entgegen und legt daraus Issues in einem privaten Repo an. Sie läuft als Cloudflare Worker im kostenlosen Tarif und speichert selbst nichts. Python und die Dateien der Studierenden haben damit nichts zu tun. Fällt sie aus, geht nur das Feedback nicht.

## Einrichten, einmalig

1. **Repo:** privates Repo `bauinfo-hm/binfbench-feedback` mit einer README anlegen. Issues müssen eingeschaltet sein. Wer mitlesen soll, wird dort eingeladen.
2. **Zugang:** in GitHub unter Settings, Developer settings, [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new) einen Token anlegen. Resource owner `bauinfo-hm`, Repository access nur `binfbench-feedback`, Permissions „Issues“ und „Contents“ auf „Read and write“. Der Token kommt so nie an den Code der BINF Bench heran.
3. **Worker:** bei [Cloudflare](https://dash.cloudflare.com) unter Workers einen neuen Worker `binfbench-feedback` anlegen, den Code durch den Inhalt von `feedback.js` ersetzen und veröffentlichen.
4. **Angaben:** in den Einstellungen des Workers unter „Variables and Secrets“ `REPO` = `bauinfo-hm/binfbench-feedback` als Text und `GITHUB_TOKEN` als Secret eintragen. Der Token gehört nur dorthin, nicht ins Repo und in keinen Chat.
5. **Adresse:** die Adresse des Workers (`https://binfbench-feedback.….workers.dev`) in `jupyter-lite.json` unter `binfFeedback` eintragen.

Läuft der Token ab, sehen Absender die Meldung, dass es auf unserer Seite nicht geklappt hat. Dann einen neuen anlegen und im Worker ersetzen.

## Schutz

- Angenommen wird nur, was die Form von Feedback hat, höchstens 5 MB und nur JPEG-Bilder. Text wird so abgelegt, dass er keine Personen erwähnt und kein HTML oder Markdown auslöst.
- Nach 100 geänderten oder neuen Issues an einem Tag nimmt die Weiterleitung bis Mitternacht (UTC) nichts mehr an. Eine Grenze je IP-Adresse gibt es nicht, weil sich im WLAN der Hochschule viele eine Adresse teilen.
- Die Adresse ist öffentlich. Wer es darauf anlegt, kann also Unsinn schicken. Im schlimmsten Fall sind es 100 unnütze Issues am Tag.
