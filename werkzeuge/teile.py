"""Baut die Erweiterungen und eigenen Seiten, aber nur die, an denen sich etwas geändert hat.

Ein Teil ist ein Ordner mit package.json. Wie er gebaut wird, steht dort unter „scripts“, „build“. Zusätzlich möglich:
  "binf": {
    "tests": ["tests/sql.mjs"],          Tests ohne Browser, laufen nach jedem Bau dieses Teils
    "beigaben": ["paket/datei.js"]       Dateien aus node_modules, die später auf die Seite kommen
  }
Neben dem Ergebnis liegt die Datei „stand“ mit Prüfsummen von Quelltext und Ergebnis. Stimmen beide noch, bleibt alles
liegen. GitHub Actions hebt die Ergebnisse zwischen den Läufen auf, siehe .github/workflows/seite.yml.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
# Ändert sich eine dieser Dateien, entsteht alles neu.
WERKZEUGE = [Path(__file__).resolve(), WURZEL / "requirements-build.txt"]
VERWEIS = re.compile(r"\.\.?/[\w@./-]+")
MIT_VERWEISEN = {".ts", ".tsx", ".js", ".mjs", ".cjs", ".css", ".json", ".html"}


def teile() -> list[Path]:
    ordner = [WURZEL / "extension", WURZEL / "ifc", WURZEL / "geometrie", WURZEL / "zwilling", *sorted((WURZEL / "extensions").iterdir())]
    return [o for o in ordner if (o / "package.json").exists()]


def angaben(ordner: Path) -> dict:
    return json.loads((ordner / "package.json").read_text("utf-8"))


def ergebnis(ordner: Path) -> Path:
    """Erweiterungen landen in labextension/, eigene Seiten in dist/."""
    return ordner / ("labextension" if "jupyterlab" in angaben(ordner) else "dist")


def dateien(ordner: Path) -> list[Path]:
    """Alles, was zum Quelltext gehört, auch noch nicht eingecheckt. node_modules und Ergebnisse stehen in .gitignore."""
    namen = subprocess.run(["git", "ls-files", "-zco", "--exclude-standard", "--", ordner],
                           cwd=WURZEL, check=True, capture_output=True, text=True).stdout.split("\0")
    return [p for n in namen if n and (p := WURZEL / n).is_file()]


def verwiesen(datei: Path) -> list[Path]:
    """Dateien, auf die eine andere mit ./ oder ../ verweist, etwa beim Importieren."""
    if datei.suffix not in MIT_VERWEISEN or datei.name == "package-lock.json":
        return []
    gefunden = []
    for verweis in set(VERWEIS.findall(datei.read_text("utf-8"))):
        ziel = (datei.parent / verweis).resolve()
        if ziel.is_relative_to(WURZEL) and "node_modules" not in ziel.parts:
            gefunden += [p for endung in ["", ".ts", ".tsx", ".js", "/index.ts"] if (p := Path(f"{ziel}{endung}")).is_file()]
    return gefunden


def pruefsumme(liste: list[Path]) -> str:
    summe = hashlib.sha256()
    for datei in sorted(liste):
        summe.update(f"{datei.relative_to(WURZEL)}\0{hashlib.sha256(datei.read_bytes()).hexdigest()}\n".encode())
    return summe.hexdigest()


def stand_quelle(ordner: Path) -> str:
    """Zählt auch Dateien anderer Teile mit, soweit dieser Teil sie benutzt."""
    offen = [*dateien(ordner), *(WURZEL / t for t in angaben(ordner).get("binf", {}).get("tests", []))]
    alle = set(WERKZEUGE)
    while offen:
        datei = offen.pop()
        if datei not in alle:
            alle.add(datei)
            offen += verwiesen(datei)
    return pruefsumme(list(alle))


def stand_ergebnis(ordner: Path) -> str:
    return pruefsumme([p for p in ergebnis(ordner).rglob("*") if p.is_file() and p.name != "stand"])


def bauen(ordner: Path) -> tuple[bool, str]:
    """Gibt zurück, ob alles geklappt hat, und was dabei zu lesen war."""
    start, name, ziel = time.monotonic(), ordner.relative_to(WURZEL), ergebnis(ordner)
    quelle, stand = stand_quelle(ordner), ziel / "stand"
    if stand.exists() and stand.read_text() == f"{quelle} {stand_ergebnis(ordner)}":
        return True, f"✓ {name}: unverändert"

    ausgabe = []

    def lauf(*befehl: str, wo: Path = ordner) -> bool:
        fertig = subprocess.run(befehl, cwd=wo, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        ausgabe.append(f"› {' '.join(befehl)}\n{fertig.stdout}")
        return fertig.returncode == 0

    def alles() -> bool:
        pakete = ordner / "node_modules" / ".stand"
        gewollt = hashlib.sha256((ordner / "package-lock.json").read_bytes()).hexdigest()
        if not pakete.exists() or pakete.read_text() != gewollt:
            if not lauf("npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"):
                return False
            pakete.write_text(gewollt)
        shutil.rmtree(ziel, ignore_errors=True)
        if not lauf("npm", "run", "build"):
            return False
        extra = angaben(ordner).get("binf", {})
        for datei in extra.get("beigaben", []):
            (ziel / "beigaben" / datei).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ordner / "node_modules" / datei, ziel / "beigaben" / datei)
        return all(lauf("node", test, wo=WURZEL) for test in extra.get("tests", []))

    if not alles():
        return False, f"✗ {name}\n" + "\n".join(ausgabe)
    stand.write_text(f"{quelle} {stand_ergebnis(ordner)}")
    return True, f"✓ {name}: neu gebaut in {time.monotonic() - start:.0f} s"


def main() -> None:
    gut = True
    with ThreadPoolExecutor(min(4, os.cpu_count() or 1)) as pool:
        for geklappt, text in pool.map(bauen, teile()):
            gut &= geklappt
            print(text, flush=True)
    if not gut:
        sys.exit("Mindestens ein Teil ließ sich nicht bauen, Meldungen siehe oben.")


if __name__ == "__main__":
    main()
