"""Baut die fertige Seite nach dist/. Aufruf: python werkzeuge/bauen.py [--nur-cdn]"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
DIST = WURZEL / "dist"


def lauf(*befehl: str) -> None:
    print("›", *befehl, flush=True)
    subprocess.run(befehl, cwd=WURZEL, check=True)


def ersetzen(text: str, muster: str, neu: str, wo: Path) -> str:
    ergebnis, anzahl = re.subn(muster, lambda _: neu, text, count=1, flags=re.S)
    if not anzahl:
        sys.exit(f"{wo}: „{muster}“ nicht gefunden. Hat sich JupyterLite geändert?")
    return ergebnis


def kurse_pruefen() -> None:
    """Ein Tippfehler in kurse.json soll die Veröffentlichung stoppen und nicht die Kursauswahl leeren."""
    try:
        kurse = json.loads((WURZEL / "kurse.json").read_text("utf-8"))["kurse"]
    except json.JSONDecodeError as fehler:
        sys.exit(f"kurse.json, Zeile {fehler.lineno}: Hier stimmt ein Komma, eine Klammer oder ein Anführungszeichen nicht.")
    for nr, kurs in enumerate(kurse, 1):
        for feld in ["id", "name", "beschreibung", "repo"]:
            if not isinstance(kurs.get(feld), str) or not kurs[feld].strip():
                sys.exit(f"kurse.json, Kurs {nr}: „{feld}“ fehlt.")
        if not kurs["repo"].startswith("https://"):
            sys.exit(f"kurse.json, Kurs {nr}: „repo“ muss mit https:// beginnen.")
    if len({k["id"] for k in kurse}) != len(kurse):
        sys.exit("kurse.json: Jede „id“ darf nur einmal vorkommen.")


def workshops_bauen() -> None:
    """Die Roboter-Umgebung: dieselbe Oberfläche unter workshop/, mit eigenem Speicher und einer Erweiterung mehr."""
    ziel = DIST / "workshop"
    shutil.copytree(DIST / "lab", ziel)
    seite = ziel / "index.html"
    text = ersetzen(seite.read_text("utf-8"), r"<title>.*?</title>", "<title>BINF Robotik</title>", seite)
    seite.write_text(ersetzen(text, r"Programmierumgebung wird geladen", "Roboter-Umgebung wird geladen", seite), "utf-8")

    # Nur hier eintragen, damit die Programmierumgebung die Erweiterung nie lädt.
    wurzel = DIST / "jupyter-lite.json"
    gemeinsam = json.loads(wurzel.read_text("utf-8"))
    erweiterungen = gemeinsam["jupyter-config-data"]["federated_extensions"]
    eigene = [e for e in erweiterungen if e["name"] == "binfbench-workshop"]
    if len(eigene) != 1:
        sys.exit("binfbench-workshop fehlt in jupyter-lite.json.")
    gemeinsam["jupyter-config-data"]["federated_extensions"] = [e for e in erweiterungen if e not in eigene]
    wurzel.write_text(json.dumps(gemeinsam, indent=2, ensure_ascii=False), "utf-8")

    datei = ziel / "jupyter-lite.json"
    inhalt = json.loads(datei.read_text("utf-8"))
    inhalt["jupyter-config-data"] |= {
        "appName": "BINF Robotik", "appUrl": "/workshop", "binfBereich": "workshop", "binfOnedriveApp": "", "federated_extensions": eigene,
        "contentsStorageName": "binfbench-workshop-inhalte", "settingsStorageName": "binfbench-workshop-einstellungen",
        "workspacesStorageName": "binfbench-workshop-arbeitsbereich",
    }
    datei.write_text(json.dumps(inhalt, indent=2, ensure_ascii=False), "utf-8")

    shutil.copytree(WURZEL / "seite/roboter", DIST / "roboter", ignore=shutil.ignore_patterns("__pycache__"))

    quelle = WURZEL / "workshops"
    liste = json.loads((quelle / "workshops.json").read_text("utf-8"))["workshops"]
    for w in liste:
        for name in [w["start"], *w["dateien"], *([w["lehrende"]] if "lehrende" in w else [])]:
            if not (quelle / w["ordner"] / name).is_file():
                sys.exit(f"workshops.json, {w['id']}: „{w['ordner']}/{name}“ fehlt.")
    shutil.copy(quelle / "workshops.json", ziel)
    shutil.copytree(quelle, ziel / "dateien", ignore=shutil.ignore_patterns("workshops.json", ".*"))


def startseite() -> None:
    """Der Eingang zur IFC-Modell-Umgebung steht nur da, wenn sie mitgebaut ist."""
    if not (DIST / "ifc" / "index.html").exists():
        seite = DIST / "index.html"
        seite.write_text(ersetzen(seite.read_text("utf-8"), r"\n *<!-- ifc -->.*?<!-- /ifc -->", "", seite), "utf-8")


def uebersetzen() -> None:
    """Ergänzt die deutsche Übersetzung von JupyterLab um werkzeuge/texte.json. Mehrzahl steht dort als Liste."""
    datei = DIST / "api" / "translations" / "de_DE.json"
    inhalt = json.loads(datei.read_text("utf-8"))
    texte = json.loads((WURZEL / "werkzeuge" / "texte.json").read_text("utf-8"))
    lab = inhalt["data"]["jupyterlab"]
    for englisch, deutsch in texte.items():
        # Derselbe Text steht je nach Fundstelle mit oder ohne Zusammenhang im Verzeichnis.
        for zusammenhang in ["", "menu\x04", "schema\x04"]:
            lab[zusammenhang + englisch] = deutsch if isinstance(deutsch, list) else [deutsch]
    for wert in lab.values():
        if isinstance(wert, list):
            wert[:] = [w.replace("Asugewählten", "Ausgewählten") for w in wert]
    # JupyterLite und die Notebook-Ansicht fragen unter eigenem Namen nach denselben Texten.
    for bereich in ["jupyterlite", "notebook"]:
        inhalt["data"][bereich] = {**lab, **inhalt["data"].get(bereich, {})}
    datei.write_text(json.dumps(inhalt, ensure_ascii=False), "utf-8")


# Vor dem ersten Bild: Design wählen, damit der Ladebildschirm nicht hell aufblitzt. Danach übernimmt extension/src/design.ts.
DESIGN = """<script>
      try {
        document.documentElement.dataset.design = localStorage.getItem('binfbench-design')
          ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dunkel' : 'hell');
      } catch {}
    </script>
    <script src="../installieren.js"></script>
    <style>
      #jupyterlite-loading-indicator .jupyterlite-loading-indicator-spinner { border-top-color: #fc5555; }
      [data-design='dunkel'] body { background-color: #1c1c1f; }
      [data-design='dunkel'] body .jupyterlite-loading-indicator-text { color: #ececf0 !important; }
      [data-design='dunkel'] .jupyterlite-loading-indicator-spinner { border-color: #4a4a52; }
    </style>
  </head>"""


def seite_anpassen() -> None:
    # Ladebildschirm und Fenstertitel
    logo = (WURZEL / "seite" / "logo.svg").read_text("utf-8")
    for app in ["lab", "notebooks", "tree", "edit", "consoles"]:
        seite = DIST / app / "index.html"
        text = seite.read_text("utf-8")
        text = ersetzen(text, r"<html[^>]*>", '<html lang="de">', seite)
        text = ersetzen(text, r"</head>", DESIGN, seite)
        text = ersetzen(text, r"<title>.*?</title>", "<title>BINF Bench</title>", seite)
        # Die Bildschirmtastatur soll auf dem Handy nichts verdecken, sondern die Seite verkleinern.
        text = ersetzen(text, r"initial-scale=1\"", 'initial-scale=1, interactive-widget=resizes-content"', seite)
        if app != "tree":
            text = ersetzen(text, r"Loading JupyterLite\.\.\.", f"{logo}<p>Programmierumgebung wird geladen …</p>", seite)
            text = ersetzen(text, r"JupyterLite requires JavaScript[^<]*", "Die BINF Bench braucht JavaScript. Schalte es in deinem Browser ein und lade die Seite neu.\n      ", seite)
            text = ersetzen(text, r"</body>", '  <script src="../startpruefung.js"></script>\n  </body>', seite)
        text = ersetzen(text, r"</title>", '</title>\n    <link rel="apple-touch-icon" href="../logo-180.png" />', seite)
        seite.write_text(text, "utf-8")
        shutil.copy(WURZEL / "seite" / "favicon.ico", DIST / app)

    for datei in ["index.html", "moodle.html", "installieren.html", "installieren.js", "impressum.html", "datenschutz.html", "anmelden.html", "anmelden-gitlab.html", "stil.css", "design.js", "startpruefung.js", "logo.svg",
                  "logo-180.png", "logo-192.png", "logo-512.png", "logo-rund-512.png", "favicon.ico", "manifest.webmanifest"]:
        shutil.copy(WURZEL / "seite" / datei, DIST)
    for datei in DIST.glob("icon-*.png"):
        datei.unlink()  # Logos von JupyterLite
    # Der eigene Teil muss vorn stehen, damit er zuerst gefragt wird.
    dienst = DIST / "service-worker.js"
    dienst.write_text((WURZEL / "seite" / "offline.js").read_text("utf-8") + dienst.read_text("utf-8"), "utf-8")
    # Nimmt auf anmelden.html die Antwort von Microsoft entgegen. Muss zur Fassung in der Erweiterung passen.
    msal = WURZEL / "extension/labextension/beigaben/@azure/msal-browser/lib/redirect-bridge/msal-redirect-bridge.min.js"
    shutil.copy(msal, DIST / "anmelden.js")
    uebersetzen()
    kurse_pruefen()
    shutil.copy(WURZEL / "kurse.json", DIST)
    (DIST / ".nojekyll").touch()


def main() -> None:
    lauf(sys.executable, "werkzeuge/pyodide_holen.py", *sys.argv[1:])
    lauf(sys.executable, "werkzeuge/teile.py")
    lauf("node", "werkzeuge/sprachmodell.mjs")

    shutil.rmtree(DIST, ignore_errors=True)
    (WURZEL / ".jupyterlite.doit.db").unlink(missing_ok=True)
    lauf(sys.executable, "-m", "jupyterlite_core", "build")

    seite_anpassen()
    for seite in ("ifc", "geometrie", "zwilling"):
        shutil.copytree(WURZEL / seite / "dist", DIST / seite, ignore=shutil.ignore_patterns("stand"))
    lauf("node", "tests/ki-bilder.mjs")
    lauf("node", "tests/ki-sprache.mjs")
    shutil.copytree(WURZEL / "ki", DIST / "ki", ignore=shutil.ignore_patterns("README.md", "kern", "modell"))
    shutil.copytree(WURZEL / ".cache" / "sprachmodell", DIST / "ki" / "sprache" / "modell", ignore=shutil.ignore_patterns("*.safetensors", "tokenizer.json"))
    workshops_bauen()
    startseite()
    lauf(sys.executable, "werkzeuge/sprache.py")
    lauf(sys.executable, "werkzeuge/lizenzen.py")
    lauf(sys.executable, "werkzeuge/version.py")

    groesse = sum(p.stat().st_size for p in DIST.rglob("*") if p.is_file()) / 1e6
    print(f"Fertig: dist/ mit {groesse:.0f} MB")


if __name__ == "__main__":
    main()
