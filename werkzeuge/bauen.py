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


def lauf(*befehl: str, ordner: Path = WURZEL) -> None:
    print("›", *befehl, flush=True)
    subprocess.run(befehl, cwd=ordner, check=True)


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


def seite_anpassen() -> None:
    # Ladebildschirm und Fenstertitel
    logo = (WURZEL / "seite" / "logo.svg").read_text("utf-8")
    for app in ["lab", "notebooks", "tree", "edit", "consoles"]:
        seite = DIST / app / "index.html"
        text = seite.read_text("utf-8")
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

    for datei in ["index.html", "moodle.html", "impressum.html", "datenschutz.html", "anmelden-gitlab.html", "startpruefung.js", "stil.css", "logo.svg",
                  "logo-180.png", "logo-512.png", "favicon.ico", "manifest.webmanifest"]:
        shutil.copy(WURZEL / "seite" / datei, DIST)
    for datei in DIST.glob("icon-*.png"):
        datei.unlink()  # Logos von JupyterLite
    kurse_pruefen()
    shutil.copy(WURZEL / "kurse.json", DIST)
    (DIST / ".nojekyll").touch()


def main() -> None:
    lauf(sys.executable, "werkzeuge/pyodide_holen.py", *sys.argv[1:])
    for ordner in [WURZEL / "extension", *sorted((WURZEL / "extensions").iterdir())]:
        if not (ordner / "node_modules").exists():
            lauf("npm", "ci", "--no-audit", "--no-fund", ordner=ordner)
        lauf("npm", "run", "build", ordner=ordner)

    shutil.rmtree(DIST, ignore_errors=True)
    (WURZEL / ".jupyterlite.doit.db").unlink(missing_ok=True)
    lauf(sys.executable, "-m", "jupyterlite_core", "build")

    seite_anpassen()
    lauf(sys.executable, "werkzeuge/sprache.py")
    lauf(sys.executable, "werkzeuge/lizenzen.py")
    lauf(sys.executable, "werkzeuge/version.py")

    groesse = sum(p.stat().st_size for p in DIST.rglob("*") if p.is_file()) / 1e6
    print(f"Fertig: dist/ mit {groesse:.0f} MB")


if __name__ == "__main__":
    main()
