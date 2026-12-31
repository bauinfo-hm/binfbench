"""Lädt vor dem Ausführen die Pakete, die eigene Module und Programme brauchen.

Pyodide sieht nur die Importe in der Zelle selbst. Steht „import trimesh“ in auswertung.py,
fehlte das Paket sonst bei „import auswertung“, „%run auswertung.py“ und „python auswertung.py“.
"""

import os
import re

_IMPORT = re.compile(r"^[ \t]*(?:from|import)[ \t]+([\w.]+(?:[ \t]*,[ \t]*[\w.]+)*)", re.M)
_DATEI = re.compile(r"""["']([^"'\n]+\.py)["']|([^\s"']+\.py)\b""")
_AUFRUF = re.compile(r"\bpython3?\b|\bpy\b|%run\b|\bsubprocess\b|\bPopen\b|\brunpy\b")


def _lokal(name, ordner):
    basis = os.path.join(ordner, *name.split("."))
    for datei in (basis + ".py", os.path.join(basis, "__init__.py")):
        if os.path.isfile(datei):
            yield datei


def quelltexte(code):
    """Inhalt aller eigenen Dateien, die dieser Code direkt oder über andere Dateien benutzt."""
    offen, gesehen, texte = [], set(), []
    aufrufe = [z for z in code.splitlines() if _AUFRUF.search(z)]
    for zeile in aufrufe:
        for a, b in _DATEI.findall(zeile):
            datei = (a or b).replace("\\", "/")
            offen += {datei, datei.split()[-1]}  # "python aus.py" kann auch ein einziger Text sein
        for name in re.findall(r"\s-m\s+([\w.]+)", zeile):
            offen += _lokal(name, ".")
        # python -c "import x; ..."
        for namen in re.findall(r"\b(?:import|from)\s+([A-Za-z_][\w.]*(?:\s*,\s*[A-Za-z_][\w.]*)*)", zeile):
            texte.append(f"import {namen}")

    def folgen(text, ordner):
        for gruppe in _IMPORT.findall(text):
            for name in re.split(r"\s*,\s*", gruppe):
                for wo in {ordner, "."}:
                    offen.extend(_lokal(name.strip("."), wo))

    folgen(code, ".")
    while offen and len(gesehen) < 200:
        datei = os.path.realpath(offen.pop())
        if datei in gesehen or not os.path.isfile(datei):
            continue
        gesehen.add(datei)
        with open(datei, encoding="utf-8", errors="replace") as f:
            texte.append(f.read())
        folgen(texte[-1], os.path.dirname(datei))
    return texte


async def eigene_module(zeilen):
    code = "".join(zeilen)
    if "import" in code or _AUFRUF.search(code):
        import pyodide_js

        for text in quelltexte(code):
            await pyodide_js.loadPackagesFromImports(text)
    return zeilen
