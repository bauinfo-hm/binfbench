"""Legt den Sprachdienst für Vorschläge und Hinweise nach dist/sprache/.

Dazu gehören die Beschreibungen (Namen, Parameter, Hilfetexte) der mitgelieferten
Pakete. Der Browser lädt je Paket eine Datei, sobald ein Notebook es importiert.
"""

from __future__ import annotations

import gzip
import json
import re
import shutil
import subprocess
import sys
import zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
ERWEITERUNG = WURZEL / "extensions" / "editor"
# Genauere Typen als im Paket selbst. Die Version passt zu pandas in Pyodide.
STUBS = {"pandas": "pandas-stubs==2.3.3.260113"}
# Unterbau, den niemand im Kurs importiert
OHNE = {
    "asttokens", "certifi", "fonttools", "decorator", "executing", "idna", "ipython", "ipython_genutils", "jedi",
    "jupyterlab_widgets", "libopenblas", "libopenssl", "matplotlib_inline", "parso", "prompt_toolkit", "psygnal",
    "pure_eval", "pygments", "pyrsistent", "rpds_py", "setuptools", "six", "stack_data", "traitlets", "tzdata", "wcwidth",
    "binf", "sqlite3", "ssl", "threadpoolctl",
}
WEG = re.compile(r"(^|/)(tests?|testing|_vendor|conftest\.py|[^/]+\.(dist-info|data))(/|$)")


def name_von(rad: Path) -> str:
    return re.sub(r"[-.]", "_", rad.name.split("-")[0]).lower()


def quellen(rad: Path) -> dict[str, str]:
    with zipfile.ZipFile(rad) as archiv:
        return {
            "/pakete/" + n: archiv.read(n).decode("utf-8", "replace")
            for n in archiv.namelist()
            if n.endswith((".py", ".pyi", "py.typed")) and not WEG.search(n)
        }


def braucht(rad: Path) -> list[str]:
    with zipfile.ZipFile(rad) as archiv:
        meta = next((n for n in archiv.namelist() if n.endswith(".dist-info/METADATA")), None)
        text = archiv.read(meta).decode("utf-8", "replace") if meta else ""
    zeilen = re.findall(r"^Requires-Dist: *([\w.-]+)(.*)$", text, re.M)
    return [re.sub(r"[-.]", "_", n).lower() for n, rest in zeilen if "extra ==" not in rest]


def packen(rad: Path, stubs: list[Path], ziel: Path) -> tuple[str, list[str], list[str], list[str]]:
    dateien = quellen(rad)
    for stub in stubs:
        dateien |= quellen(stub)
    name = name_von(rad)
    inhalt = json.dumps(dateien, ensure_ascii=False).encode()
    (ziel / f"{name}.json.gz").write_bytes(gzip.compress(inhalt, 9, mtime=0))
    ordner = {p.split("/")[2] for p in dateien if p.count("/") > 2}
    einzeln = {p.split("/")[2].removesuffix(".py") for p in dateien if p.count("/") == 2 and p.endswith(".py")} - ordner
    module = sorted(m for m in ordner | einzeln if m.isidentifier() and not m.startswith("_"))
    return name, module, sorted(einzeln), braucht(rad)


def main(dist: Path) -> None:
    ziel = dist / "sprache"
    shutil.rmtree(ziel, ignore_errors=True)
    typen = ziel / "typen"
    typen.mkdir(parents=True)
    npm = ERWEITERUNG / "labextension" / "beigaben"
    for datei in [
        ERWEITERUNG / "sprache" / "dienst.js",
        npm / "browser-basedpyright" / "dist" / "pyright.worker.js",
        npm / "@astral-sh" / "ruff-wasm-web" / "ruff_wasm.js",
        npm / "@astral-sh" / "ruff-wasm-web" / "ruff_wasm_bg.wasm",
    ]:
        shutil.copy(datei, ziel)

    ablage = WURZEL / ".cache" / "stubs"
    stubs = {}
    for name, angabe in STUBS.items():
        ordner = ablage / angabe.replace("==", "-")
        if not list(ordner.glob("*.whl")):
            subprocess.run([sys.executable, "-m", "pip", "--disable-pip-version-check", "download", "-q", "--no-deps",
                            "-d", ordner, angabe], check=True)
        stubs[name] = list(ordner.glob("*.whl"))

    raeder = [r for r in sorted((WURZEL / "static" / "pyodide").rglob("*.whl")) if name_von(r) not in OHNE]
    with ProcessPoolExecutor() as pool:
        fertig = list(pool.map(packen, raeder, [stubs.get(name_von(r), []) for r in raeder], [typen] * len(raeder)))
    namen = {name for name, *_ in fertig}
    verzeichnis = {
        "module": {modul: name for name, module, _, _ in fertig for modul in module},
        # Module aus einer einzelnen Datei statt aus einem Ordner
        "einzeln": sorted(modul for _, module, einzeln, _ in fertig for modul in einzeln),
        "braucht": {name: [b for b in noetig if b in namen] for name, _, _, noetig in fertig},
    }
    (typen / "verzeichnis.json").write_text(json.dumps(verzeichnis), "utf-8")
    groesse = sum(p.stat().st_size for p in ziel.rglob("*") if p.is_file()) / 1e6
    print(f"Sprachdienst: Beschreibungen für {len(namen)} Pakete, {groesse:.0f} MB")


if __name__ == "__main__":
    main(WURZEL / "dist")
