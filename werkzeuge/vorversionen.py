"""Nimmt Dateien früherer Fassungen noch 14 Tage mit in die neue Seite.

Wer die Seite beim Veröffentlichen offen hat, arbeitet mit der alten Paketliste weiter.
Ohne die alten Dateien scheitert dort jedes Paket, das noch nicht geladen ist, mit „Failed to fetch“.
Aufruf: python werkzeuge/vorversionen.py <Adresse der veröffentlichten Seite>
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

DIST = Path(__file__).resolve().parent.parent / "dist"
LISTE = "dateien.json"
TAGE = 14


def laden(adresse: str) -> bytes | None:
    try:
        with urllib.request.urlopen(urllib.parse.quote(adresse, safe=":/"), timeout=60) as antwort:
            return antwort.read()
    except urllib.error.HTTPError as fehler:
        if fehler.code == 404:
            return None
        raise


def main() -> None:
    basis = sys.argv[1].rstrip("/") + "/"
    heute = date.today().isoformat()
    grenze = (date.today() - timedelta(days=TAGE)).isoformat()

    # Datei: Tag, an dem sie zuletzt zur aktuellen Fassung gehörte
    if (alt := laden(basis + LISTE)) is not None:
        frueher = json.loads(alt)
    elif (lock := laden(basis + "static/pyodide/pyodide-lock.json")) is not None:
        namen = [p["file_name"] for p in json.loads(lock)["packages"].values()]
        frueher = {f"static/pyodide/{n}": heute for n in namen if "://" not in n}
    else:
        frueher = {}
    neu = {p.relative_to(DIST).as_posix(): heute for p in DIST.rglob("*") if p.is_file()}

    def behalten(eintrag: tuple[str, str]) -> tuple[str, str] | None:
        name, tag = eintrag
        ziel = (DIST / name).resolve()
        if name in neu or tag < grenze or not ziel.is_relative_to(DIST.resolve()):
            return None
        daten = laden(basis + name)
        if daten is None:
            return None
        ziel.parent.mkdir(parents=True, exist_ok=True)
        ziel.write_bytes(daten)
        return name, tag

    with ThreadPoolExecutor(8) as pool:
        alte = [e for e in pool.map(behalten, frueher.items()) if e]
    (DIST / LISTE).write_text(json.dumps(neu | dict(alte), indent=0, ensure_ascii=False), "utf-8")
    groesse = sum((DIST / name).stat().st_size for name, _ in alte) / 1e6
    print(f"{len(alte)} Dateien früherer Fassungen behalten, {groesse:.0f} MB")


if __name__ == "__main__":
    main()
