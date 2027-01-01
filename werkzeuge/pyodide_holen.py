"""Legt Pyodide samt Kurspaketen unter static/pyodide ab.

So liefert der eigene Server alles aus, was im Kurs gebraucht wird. Pakete, die
nicht in pakete/*.txt stehen, bekommen im Lockfile eine absolute CDN-Adresse und
werden erst geladen, wenn jemand sie importiert.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import shutil
import subprocess
import sys
import tarfile
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from email.parser import Parser
from pathlib import Path

from jupyterlite_pyodide_kernel.constants import PYODIDE_VERSION
from packaging.requirements import Requirement
from packaging.utils import canonicalize_name

WURZEL = Path(__file__).resolve().parent.parent
CDN = f"https://cdn.jsdelivr.net/pyodide/v{PYODIDE_VERSION}/full/"
KERN = f"https://registry.npmjs.org/pyodide/-/pyodide-{PYODIDE_VERSION}.tgz"
KERN_SHA256 = "924f3167d6bf5e553bda392615eaa82edd82a9cffc32a1cc49853a926b148c5c"  # bei neuer Pyodide-Version mit anpassen
KERN_DATEIEN = ["pyodide.js", "pyodide.mjs", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]
UMGEBUNG = {
    "python_version": "3.13", "python_full_version": "3.13.2", "sys_platform": "emscripten",
    "platform_system": "Emscripten", "platform_machine": "wasm32", "os_name": "posix",
    "implementation_name": "cpython", "platform_python_implementation": "CPython", "extra": "",
}


def laden(url: str) -> bytes:
    for versuch in range(3):
        try:
            with urllib.request.urlopen(url, timeout=120) as antwort:
                return antwort.read()
        except OSError:
            if versuch == 2:
                raise
    raise AssertionError


def liste(datei: Path) -> list[str]:
    zeilen = (zeile.split("#")[0].strip() for zeile in datei.read_text("utf-8").splitlines())
    return [zeile for zeile in zeilen if zeile]


def import_namen(rad: zipfile.ZipFile) -> list[str]:
    namen = set()
    for pfad in rad.namelist():
        kopf, _, rest = pfad.partition("/")
        if rest == "__init__.py":
            namen.add(kopf)
        elif not rest and kopf.endswith(".py"):
            namen.add(kopf[:-3])
    return sorted(namen)


def ablegen(pfad: Path, ziel: Path) -> str:
    """Legt ein Paket unter einer Adresse mit Prüfsumme ab und gibt sie zurück.

    So kann ein Browser nie eine alte Paketliste mit einem neuen Paket gleichen Namens mischen.
    """
    ordner = hashlib.sha256(pfad.read_bytes()).hexdigest()[:10]
    (ziel / ordner).mkdir(exist_ok=True)
    shutil.copy(pfad, ziel / ordner)
    return f"{ordner}/{pfad.name}"


def rad_eintrag(pfad: Path, bekannt: set[str]) -> dict:
    """Beschreibt ein Wheel so, wie Pyodide es im Lockfile erwartet."""
    with zipfile.ZipFile(pfad) as rad:
        meta_name = next(n for n in rad.namelist() if n.endswith(".dist-info/METADATA"))
        meta = Parser().parsestr(rad.read(meta_name).decode("utf-8"))
        importe = import_namen(rad)
    abhaengig = []
    for zeile in meta.get_all("Requires-Dist") or []:
        bedarf = Requirement(zeile)
        if bedarf.marker and not bedarf.marker.evaluate(UMGEBUNG):
            continue
        name = canonicalize_name(bedarf.name)
        if name in bekannt:
            abhaengig.append(name)
        elif name != "widgetsnbextension":  # bringt der Kernel selbst als Attrappe mit
            sys.exit(f"{pfad.name} braucht {name}. Bitte in pakete/pypi.txt ergänzen.")
    return {
        "name": canonicalize_name(meta["Name"]), "version": meta["Version"], "file_name": pfad.name,
        "install_dir": "site", "sha256": hashlib.sha256(pfad.read_bytes()).hexdigest(),
        "package_type": "package", "imports": importe, "depends": sorted(set(abhaengig)),
        "unvendored_tests": False,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--nur-cdn", action="store_true", help="Pakete nicht kopieren, sondern vom CDN laden lassen")
    nur_cdn = parser.parse_args().nur_cdn

    ziel = WURZEL / "static" / "pyodide"
    cache = WURZEL / ".cache" / f"pyodide-{PYODIDE_VERSION}"
    cache.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(ziel, ignore_errors=True)
    ziel.mkdir(parents=True)

    kern = cache / "kern.tgz"
    if not kern.exists():
        kern.write_bytes(laden(KERN))
    if hashlib.sha256(kern.read_bytes()).hexdigest() != KERN_SHA256:
        kern.unlink()
        sys.exit(f"Prüfsumme von {KERN} stimmt nicht")
    with tarfile.open(fileobj=io.BytesIO(kern.read_bytes())) as archiv:
        for name in KERN_DATEIEN:
            (ziel / name).write_bytes(archiv.extractfile(f"package/{name}").read())

    lock = json.loads((ziel / "pyodide-lock.json").read_text("utf-8"))
    pakete = lock["packages"]
    nach_name = {canonicalize_name(p["name"]): schluessel for schluessel, p in pakete.items()}

    # 1. Pakete der Distribution samt Abhängigkeiten
    offen, gewollt = [canonicalize_name(n) for n in liste(WURZEL / "pakete" / "pyodide.txt")], set()
    while offen:
        name = offen.pop()
        if name in gewollt:
            continue
        if name not in nach_name:
            sys.exit(f"{name} gibt es nicht in Pyodide {PYODIDE_VERSION}")
        gewollt.add(name)
        offen += [canonicalize_name(d) for d in pakete[nach_name[name]]["depends"]]

    def holen(name: str) -> None:
        eintrag = pakete[nach_name[name]]
        ablage = cache / eintrag["file_name"]
        if not ablage.exists() or hashlib.sha256(ablage.read_bytes()).hexdigest() != eintrag["sha256"]:
            daten = laden(CDN + eintrag["file_name"])
            if hashlib.sha256(daten).hexdigest() != eintrag["sha256"]:
                sys.exit(f"Prüfsumme von {eintrag['file_name']} stimmt nicht")
            ablage.write_bytes(daten)
        eintrag["file_name"] = ablegen(ablage, ziel)

    if nur_cdn:
        gewollt = set()
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(holen, sorted(gewollt)))
    for name, schluessel in nach_name.items():
        if name not in gewollt:
            pakete[schluessel]["file_name"] = CDN + pakete[schluessel]["file_name"]

    # 2. Pakete von PyPI, einzelne Wheels von anderen Stellen und das eigene Hilfspaket
    pip = [sys.executable, "-m", "pip", "--disable-pip-version-check"]
    # Fester Zeitstempel: Gleicher Quelltext ergibt das gleiche Paket und bleibt im Browser zwischengespeichert.
    os.environ["SOURCE_DATE_EPOCH"] = "1767225600"
    # Von PyPI nur laden, wenn sich die Listen geändert haben.
    listen = [WURZEL / "pakete" / "pypi.txt", WURZEL / "pakete" / "quellen.txt"]
    pypi = cache / f"pypi-{hashlib.sha256(b''.join(p.read_bytes() for p in listen)).hexdigest()[:10]}"
    if not pypi.exists():
        for alt in cache.glob("pypi*"):
            shutil.rmtree(alt)
        halb = cache / "pypi-halb"  # erst am Ende umbenennen, damit ein Abbruch nichts Unvollständiges hinterlässt
        subprocess.run([*pip, "download", "-q", "--no-deps", "--only-binary=:all:", "--python-version", "3.13",
                        "--platform", "any", "-d", halb, "-r", listen[0]], check=True)
        subprocess.run([*pip, "wheel", "-q", "--no-deps", "-w", halb, "-r", listen[1]], check=True)
        halb.rename(pypi)
    raeder = cache / "eigene"
    shutil.rmtree(raeder, ignore_errors=True)
    subprocess.run([*pip, "wheel", "-q", "--no-deps", "--no-build-isolation", "-w", raeder,
                    *[p.parent for p in sorted((WURZEL / "pakete").glob("*/pyproject.toml"))]], check=True)
    for zeile in liste(WURZEL / "pakete" / "wheels.txt"):
        url, pruefsumme = zeile.split()
        ablage = cache / url.rsplit("/", 1)[1]
        if not ablage.exists():
            ablage.write_bytes(laden(url))
        if hashlib.sha256(ablage.read_bytes()).hexdigest() != pruefsumme:
            sys.exit(f"Prüfsumme von {ablage.name} stimmt nicht")
        shutil.copy(ablage, raeder)
    alle = sorted([*pypi.glob("*.whl"), *raeder.glob("*.whl")], key=lambda p: p.name)
    bekannt = set(nach_name) | {canonicalize_name(p.name.split("-")[0]) for p in alle}
    for pfad in alle:
        eintrag = rad_eintrag(pfad, bekannt)
        if eintrag["name"] == "plotly":
            eintrag["depends"].append("nbformat")  # ohne nbformat zeigt plotly in Notebooks nichts an
        pakete[eintrag["name"]] = eintrag
        eintrag["file_name"] = ablegen(pfad, ziel)

    (ziel / "pyodide-lock.json").write_text(json.dumps(lock), "utf-8")
    groesse = sum(p.stat().st_size for p in ziel.rglob("*")) / 1e6
    print(f"Pyodide {PYODIDE_VERSION}: {len(gewollt)} Pakete + {len(alle)} eigene, {groesse:.0f} MB")


if __name__ == "__main__":
    main()
