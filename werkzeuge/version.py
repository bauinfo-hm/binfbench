"""Kennzeichnet die Fassung der Umgebung, damit offene Tabs eine neue bemerken.

Schreibt version.json und trägt dieselbe Kennung in jupyter-lite.json ein. Aufruf: python werkzeuge/version.py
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
OHNE = ["kurse.json", "README.md", "tests", ".github", ".gitignore"]
MIT_PRUEFSUMME = re.compile(r"(\.|/|-)[0-9a-f]{7,}[./]")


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
        and not re.match(r"(consoles|edit|tree|files)/|build/schemas/@|[^/]*\.html$", name)
        and p.name not in {"package.json", "service-worker.js", "third-party-licenses.json", "kurse.json"}
        and "/schemas/" not in name.removeprefix("build/")
    )
    (DIST / "version.json").write_text(json.dumps({"version": version, "dateien": namen}, ensure_ascii=False), "utf-8")


if __name__ == "__main__":
    main()
