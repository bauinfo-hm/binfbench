"""Kennzeichnet die Fassung der Umgebung, damit offene Tabs eine neue bemerken.

Schreibt version.json und trägt dieselbe Kennung in jupyter-lite.json ein. Für die installierte App entsteht
app-dateien.json: alle Dateien dieser Fassung, damit sie auch ohne Internet startet. Aufruf: python werkzeuge/version.py
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
DIST = WURZEL / "dist"
# Kurse liest die Startseite ohnehin frisch, der Rest ändert an der Umgebung nichts.
OHNE = ["kurse.json", "README.md", "docs", "tests", ".github", ".gitignore"]
MIT_PRUEFSUMME = re.compile(r"(\.|/|-)[0-9a-f]{7,}[./]")

# Was die App von Anfang an auch ohne Internet kann. Alles Übrige kommt nach oder beim ersten Benutzen dazu.
GRUNDAUSSTATTUNG = ["binf", "ipython", "ipykernel", "comm", "jedi", "micropip", "packaging", "sqlite3", "ssl", "numpy", "pandas", "matplotlib", "matplotlib-inline", "openpyxl"]
# Das Sprachmodell (87 MB) holt und merkt sich die Seite selbst, aber erst auf Klick.
NICHT_IN_DIE_APP = re.compile(r"ki/sprache/modell/|(.*/)?(package\.json|third-party-licenses\.json|\.nojekyll|.*\.map)$|(version|app-dateien|dateien)\.json$|service-worker\.js$")
SPAETER = re.compile(r"(ifc|ki|geometrie|zwilling|sprache(?!/typen/verzeichnis\.json)|consoles|edit|tree|notebooks)/|workshop/|extensions/binfbench-workshop/|lizenzen\.html$|build/.*\.(svg|eot|ttf)$|extensions/jupyterlab-plotly/static/(?!remoteEntry)")


def app_dateien(version: str) -> None:
    """Je Datei: Größe, Prüfsumme (leer, wenn sie schon im Namen steckt) und 1, wenn sie nicht zur Grundausstattung gehört."""
    pakete = json.loads((DIST / "static/pyodide/pyodide-lock.json").read_text("utf-8"))["packages"]
    grund: set[str] = set()

    def dazu(name: str) -> None:
        paket = pakete.get(name.lower().replace("_", "-"))
        if paket and paket["file_name"] not in grund:
            grund.add(paket["file_name"])
            for weiteres in paket["depends"]:
                dazu(weiteres)

    for name in GRUNDAUSSTATTUNG:
        dazu(name)
    dateien = {}
    for p in sorted(DIST.rglob("*")):
        name = p.relative_to(DIST).as_posix()
        if not p.is_file() or NICHT_IN_DIE_APP.match(name):
            continue
        fest = bool(MIT_PRUEFSUMME.search(name))
        paket = name.removeprefix("static/pyodide/")
        spaeter = bool(SPAETER.match(name)) or (paket != name and paket.endswith((".whl", ".zip", ".tar")) and "/" in paket and paket not in grund)
        dateien[name] = [p.stat().st_size, "" if fest else hashlib.sha256(p.read_bytes()).hexdigest()[:16], int(spaeter)]
    (DIST / "app-dateien.json").write_text(json.dumps({"version": version, "dateien": dateien}, ensure_ascii=False, separators=(",", ":")), "utf-8")
    for art, text in enumerate(["Grundausstattung", "später"]):
        print(f"App, {text}: {sum(d[0] for d in dateien.values() if d[2] == art) / 1e6:.0f} MB")


def main() -> None:
    quellen = subprocess.run(
        ["git", "ls-files", "-s", "--", ".", *(f":!{p}" for p in OHNE)],
        cwd=WURZEL, check=True, capture_output=True,
    ).stdout
    version = hashlib.sha256(quellen).hexdigest()[:12]

    datei = DIST / "jupyter-lite.json"
    inhalt = json.loads(datei.read_text("utf-8"))
    inhalt["jupyter-config-data"]["binfVersion"] = version
    datei.write_text(json.dumps(inhalt, indent=2, ensure_ascii=False), "utf-8")

    # Diese Dateien heißen in jeder Fassung gleich. Der Browser hält sie bis zu zehn Minuten für aktuell.
    namen = sorted(
        name for p in DIST.rglob("*")
        if p.suffix in {".html", ".js", ".mjs", ".json", ".css", ".wasm", ".zip"}
        and not MIT_PRUEFSUMME.search(name := p.relative_to(DIST).as_posix())
        and not re.match(r"(consoles|edit|tree|files|ifc|ki|geometrie|zwilling)/|build/schemas/@|[^/]*\.html$", name)
        and p.name not in {"package.json", "service-worker.js", "third-party-licenses.json", "kurse.json"}
        and "/schemas/" not in name.removeprefix("build/")
    )
    (DIST / "version.json").write_text(json.dumps({"version": version, "dateien": namen}, ensure_ascii=False), "utf-8")
    app_dateien(version)


if __name__ == "__main__":
    main()
