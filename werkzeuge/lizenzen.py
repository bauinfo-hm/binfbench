"""Schreibt dist/lizenzen.html mit den Lizenztexten aller ausgelieferten Bausteine.

Ein Baustein ohne Lizenzangabe stoppt den Bau. Dann gehört er in AUSNAHMEN, mit geprüfter Lizenz.
"""

from __future__ import annotations

import json
import re
import sys
import zipfile
from email.parser import Parser
from html import escape
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
DIST = WURZEL / "dist"
TEXTE = WURZEL / "seite" / "lizenzen"
EIGEN = {"binf", "open3d", "raspbot", "tkinter"}
# Bausteine, deren Paket keinen Lizenztext enthält: Lizenz und passende Texte
AUSNAHMEN = {
    "ifcopenshell": ("LGPL-3.0-or-later, mit Teilen unter GPL-3.0-or-later und LGPL-2.1", ["LGPL-3", "GPL-3", "LGPL-2.1"]),
    "odfpy": ("Apache-2.0 oder GPL-2.0-or-later", ["Apache-2.0"]),
    "ssl": ("PSF-2.0, enthält OpenSSL unter Apache-2.0", ["PSF-2.0", "Apache-2.0"]),
    "sqlite3": ("PSF-2.0, enthält SQLite (gemeinfrei)", ["PSF-2.0"]),
    "ipython-genutils": ("BSD-3-Clause, Copyright IPython Development Team", ["BSD-3-Clause"]),
}
# JavaScript-Pakete, die ihren Lizenztext nicht mitliefern: Name, Rechteinhaber, Text
OHNE_TEXT = [
    (r"@(jupyter|lumino)", "Project Jupyter Contributors", "BSD-3-Clause"),
    (r"@microsoft/", "Microsoft Corporation", "MIT"),
    (r"vega-lite$", "University of Washington Interactive Data Lab", "BSD-3-Clause"),
    (r"qrcode-generator$", "Kazuhiko Arase", "MIT"),
    (r"json-schema-merge-allof$", "Martin Hansen", "MIT"),
]
OHNE_ANGABE = {"khroma": "MIT", "localforage-memoryStorageDriver": "Apache-2.0", "matplotlib-inline": "BSD-3-Clause"}
# Teile, die in keiner Paketliste stehen
WEITERE = [
    ("Pyodide", "MPL-2.0, Quellcode: github.com/pyodide/pyodide", ["MPL-2.0"]),
    ("CPython", "PSF-2.0", ["PSF-2.0"]),
    ("GEOS (in shapely)", "LGPL-2.1, Quellcode: github.com/libgeos/geos", ["LGPL-2.1"]),
]


def text(name: str) -> str:
    if name == "BSD-3-Clause":
        return (WURZEL / "LICENSE").read_text("utf-8").split("\n\n", 2)[2]
    return (TEXTE / f"{name}.txt").read_text("utf-8")


def aus_rad(pfad: Path) -> tuple[str, str, str] | None:
    with zipfile.ZipFile(pfad) as rad:
        namen = rad.namelist()
        meta = Parser().parsestr(rad.read(next(n for n in namen if n.endswith(".dist-info/METADATA"))).decode("utf-8", "replace"))
        name = meta["Name"]
        if name in EIGEN:
            return None
        if name in AUSNAHMEN:
            lizenz, texte = AUSNAHMEN[name]
            return f"{name} {meta['Version']}", lizenz, "\n\n".join(map(text, texte))
        dateien = [n for n in namen if re.search(r"(licen[cs]e|copying|notice)[^/]*$", n, re.I) and not n.endswith((".py", ".pyc"))]
        inhalt = "\n\n".join(rad.read(n).decode("utf-8", "replace") for n in dateien)
    klassen = [k.split("::")[-1].strip() for k in meta.get_all("Classifier") or [] if k.startswith("License ::")]
    kurz = (meta["License"] or "").strip()
    lizenz = meta["License-Expression"] or ", ".join(klassen) or (kurz if len(kurz) < 60 else "")
    if not inhalt:
        sys.exit(f"{pfad.name} enthält keinen Lizenztext. Bitte prüfen und in werkzeuge/lizenzen.py unter AUSNAHMEN eintragen.")
    return f"{name} {meta['Version']}", lizenz or OHNE_ANGABE.get(name, ""), inhalt


def aus_npm(paket: dict) -> tuple[str, str, str]:
    name, lizenz, inhalt = paket["name"], paket["licenseId"] or OHNE_ANGABE.get(paket["name"], ""), paket["extractedText"] or ""
    if not inhalt.strip():
        for muster, wer, art in OHNE_TEXT:
            if re.match(muster, name) and lizenz in ("", art):
                lizenz, inhalt = art, f"Copyright (c) {wer}\n\n{text(art)}"
                break
        else:
            sys.exit(f"{name} liefert keinen Lizenztext mit. Bitte prüfen und in werkzeuge/lizenzen.py unter OHNE_TEXT eintragen.")
    return f"{name} {paket['versionInfo']}", lizenz, inhalt


def main() -> None:
    liste = {(n, lizenz): "\n\n".join(map(text, texte)) for n, lizenz, texte in WEITERE}
    for pfad in (WURZEL / "static" / "pyodide").rglob("*.whl"):
        if eintrag := aus_rad(pfad):
            liste[eintrag[:2]] = eintrag[2]
    for datei in DIST.rglob("third-party-licenses.json"):
        for p in json.loads(datei.read_text("utf-8"))["packages"]:
            if not p["name"].startswith("binfbench"):
                eintrag = aus_npm(p)
                liste.setdefault(eintrag[:2], eintrag[2])
    npm = WURZEL / "extensions" / "editor" / "labextension" / "beigaben"
    stubs = next((WURZEL / ".cache" / "stubs").rglob("pandas_stubs*.whl"))
    with zipfile.ZipFile(stubs) as rad:
        liste[("pandas-stubs", "BSD-3-Clause")] = rad.read(next(n for n in rad.namelist() if n.endswith("/LICENSE"))).decode("utf-8")
    liste[("basedpyright", "MIT")] = (npm / "browser-basedpyright" / "LICENSE.txt").read_text("utf-8")
    liste[("ruff", "MIT")] = (npm / "@astral-sh" / "ruff-wasm-web" / "LICENSE").read_text("utf-8")

    if offen := [name for name, lizenz in liste if not lizenz]:
        sys.exit(f"Ohne Lizenzangabe: {', '.join(offen)}. Bitte prüfen und in werkzeuge/lizenzen.py unter OHNE_ANGABE eintragen.")

    html = []
    for (name, lizenz), inhalt in sorted(liste.items(), key=lambda e: e[0][0].lower()):
        kopf = f"{escape(name)} <span>{escape(lizenz)}</span>"
        html.append(f"<details><summary>{kopf}</summary><pre>{escape(inhalt.strip())}</pre></details>")
    seite = (WURZEL / "seite" / "lizenzen.html").read_text("utf-8")
    seite = seite.replace("<!-- LIZENZ -->", escape((WURZEL / "LICENSE").read_text("utf-8").strip()))
    seite = seite.replace("<!-- LISTE -->", "\n".join(html))
    (DIST / "lizenzen.html").write_text(seite, "utf-8")
    print(f"Lizenzen: {len(liste)} Bausteine, {len(seite) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
