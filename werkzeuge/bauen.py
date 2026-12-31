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


def titel(notebook: Path) -> str:
    """Die erste Überschrift des Notebooks, sonst der Dateiname."""
    for zelle in json.loads(notebook.read_text("utf-8"))["cells"]:
        treffer = re.search(r"^# (.+)$", "".join(zelle["source"]), re.M)
        if zelle["cell_type"] == "markdown" and treffer:
            return treffer[1].strip()
    return notebook.stem.replace("_", " ")


def kursliste() -> list[dict]:
    kurse = []
    for ordner, angaben in json.loads((WURZEL / "seite" / "kurse.json").read_text("utf-8")).items():
        dateien = sorted((WURZEL / "inhalte" / ordner).glob("*.ipynb"))
        kurse.append({**angaben, "dateien": [
            {"pfad": f"{ordner}/{datei.name}", "titel": titel(datei)} for datei in dateien
        ]})
    return kurse


def ersetzen(text: str, muster: str, neu: str, wo: Path) -> str:
    ergebnis, anzahl = re.subn(muster, lambda _: neu, text, count=1, flags=re.S)
    if not anzahl:
        sys.exit(f"{wo}: „{muster}“ nicht gefunden. Hat sich JupyterLite geändert?")
    return ergebnis


def main() -> None:
    lauf(sys.executable, "werkzeuge/pyodide_holen.py", *sys.argv[1:])
    if not (WURZEL / "extension" / "node_modules").exists():
        lauf("npm", "ci", "--no-audit", "--no-fund", ordner=WURZEL / "extension")
    lauf("npm", "run", "build", ordner=WURZEL / "extension")

    shutil.rmtree(DIST, ignore_errors=True)
    (WURZEL / ".jupyterlite.doit.db").unlink(missing_ok=True)
    lauf(sys.executable, "-m", "jupyterlite_core", "build")

    # Ladebildschirm und Fenstertitel
    logo = (WURZEL / "seite" / "logo.svg").read_text("utf-8")
    for app in ["lab", "notebooks", "tree", "edit", "consoles"]:
        seite = DIST / app / "index.html"
        text = seite.read_text("utf-8")
        text = ersetzen(text, r"<title>.*?</title>", "<title>BINF Bench</title>", seite)
        if app == "lab" or '<div id="jupyterlite-main-logo"' in text:
            text = ersetzen(text, r'(?<=<div id="jupyterlite-main-logo">).*?</svg>', logo, seite)
            text = ersetzen(text, r"Loading JupyterLite\.\.\.", "Programmierumgebung wird geladen …", seite)
        seite.write_text(text, "utf-8")

    for datei in ["index.html", "moodle.html", "stil.css", "logo.svg"]:
        shutil.copy(WURZEL / "seite" / datei, DIST)
    (DIST / "kurse.json").write_text(json.dumps(kursliste(), ensure_ascii=False), "utf-8")
    (DIST / ".nojekyll").touch()

    groesse = sum(p.stat().st_size for p in DIST.rglob("*") if p.is_file()) / 1e6
    print(f"Fertig: dist/ mit {groesse:.0f} MB")


if __name__ == "__main__":
    main()
