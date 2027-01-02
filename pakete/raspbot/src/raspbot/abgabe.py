"""Aus der Zelle mit run(bot) wird controller.py. Für Lehrende: abgegebene Dateien auf eigenen Strecken prüfen."""

from __future__ import annotations

import ast
import csv
import json
import linecache
import re
import sys
import zipfile
from pathlib import Path

from .fahrt import ZULETZT, Leitung, _pruefen, als_text, bestanden, eine_fahrt, zeigen
from .rover import Rover

DATEI = "controller.py"
NUR_HIER = {"fahren", "testen", "abgabe", "strecke_zeigen", "bewerten"}


class AbgabeFehlt(RuntimeError):
    """Mit diesem Code ließe sich controller.py nicht starten."""

    def _render_traceback_(self):
        return [str(self)]


def _nur_hier(teil: ast.stmt) -> bool:
    """Aufrufe wie fahren(run) und der Import von raspbot gehören ins Notebook, nicht in die Abgabe."""
    if isinstance(teil, ast.ImportFrom):
        return teil.module == "raspbot"
    if isinstance(teil, ast.Import):
        return all(n.name == "raspbot" for n in teil.names)
    ruf = teil.value if isinstance(teil, ast.Expr) else None
    return isinstance(ruf, ast.Call) and isinstance(ruf.func, ast.Name) and ruf.func.id in NUR_HIER


def quelltext(zelle: str) -> str:
    zeilen = ["" if re.match(r"\s*[%!]", z) else z for z in zelle.splitlines()]
    weg = set()
    for teil in ast.parse("\n".join(zeilen)).body:
        if _nur_hier(teil):
            weg.update(range(teil.lineno - 1, teil.end_lineno))
    return "\n".join(z for i, z in enumerate(zeilen) if i not in weg).strip() + "\n"


def laden(code: str, name: str = DATEI):
    """Führt die Datei für sich allein aus, so wie beim Bewerten, und gibt ihre Funktion run zurück."""
    linecache.cache[name] = (len(code), None, code.splitlines(True), name)
    raum = {"__name__": "controller", "__file__": name}
    exec(compile(code, name, "exec"), raum)
    if not callable(raum.get("run")):
        raise AbgabeFehlt("In dieser Datei fehlt die Funktion run(bot).")
    return raum["run"]


def zelle_von(run) -> str:
    """Der Code der Zelle, in der die Funktion steht, ohne das, was nur ins Notebook gehört."""
    name = getattr(run, "__name__", "run")
    try:
        zelle = "".join(linecache.getlines(run.__code__.co_filename))
    except AttributeError:
        zelle = ""
    if not re.search(rf"def {re.escape(name)}\b", zelle):
        raise AbgabeFehlt(f"Ich finde die Zelle mit „def {name}(bot):“ nicht. Führe sie noch einmal aus und dann diese hier.")
    return quelltext(zelle)


def fuer_roboter() -> str:
    """Name und Code des zuletzt virtuell gefahrenen Programms, in der Fassung, die jetzt gilt. Fragt das Fenster „Parcours“ ab."""
    if not ZULETZT:
        return "{}"
    run = ZULETZT[0]
    name = getattr(run, "__name__", "run")
    return json.dumps({"name": name, "code": zelle_von(getattr(run, "__globals__", {}).get(name, run))})


def abgabe(run):
    """Schreibt controller.py aus der Zelle, in der run steht, und lässt genau diese Datei einmal auf deiner Strecke fahren."""
    _pruefen(run)
    code = zelle_von(run)
    fehlt = "Auf {} greift dein Programm zu, aber in der Zelle mit run(bot) kommt es nicht vor. Kopiere den Teil mit in diese Zelle, denn abgegeben wird nur sie."
    leitung = Leitung()
    try:
        allein = laden(code)
        fahrt, fehler = eine_fahrt(allein, None, zeit=180, wettkampf=True, leitung=leitung, ausgabe=None)
    except NameError as e:
        raise AbgabeFehlt(fehlt.format(f"„{e.name}“")) from None
    finally:
        leitung.ende()
    if isinstance(fehler, NameError):
        raise AbgabeFehlt(fehlt.format(f"„{fehler.name}“"))
    Path(DATEI).write_text(code, "utf-8")
    zeigen("abgabe", f"{DATEI} ist geschrieben.\n{als_text(fahrt)}", fahrten=[fahrt], datei=DATEI, code=code)
    if fehler:
        raise fehler


# ---- Für Lehrende ------------------------------------------------------------------------
def _abgaben(ort: Path):
    """Name und Quelltext jeder abgegebenen Python-Datei, auch aus dem ZIP, das Moodle liefert."""

    def text(roh: bytes) -> str:
        return roh.decode("utf-8-sig", "replace")

    for datei in [ort] if ort.is_file() else sorted(ort.rglob("*")):
        if datei.suffix == ".zip":
            with zipfile.ZipFile(datei) as archiv:
                for name in sorted(archiv.namelist()):
                    if name.endswith(".py") and "__MACOSX" not in name:
                        yield name, text(archiv.read(name))
        elif datei.suffix == ".py":
            yield str(datei.relative_to(ort)) if ort.is_dir() else datei.name, text(datei.read_bytes())


def _person(pfad: str) -> str:
    """Moodle legt je Person einen Ordner an: „Erika Muster_12345_assignsubmission_file_/controller.py“."""
    ordner = pfad.split("/")[-2] if "/" in pfad else pfad
    return re.sub(r"_\d+_assignsubmission.*$", "", ordner)


def bewerten(ort: str, strecken, *, zeit: float = 180, datei: str = "bewertung.csv"):
    """Fährt alle abgegebenen Dateien auf den angegebenen Strecken und schreibt das Ergebnis als Tabelle.

    ort: das ZIP aus Moodle oder ein Ordner mit den Dateien
    strecken: die Nummern, die nur du kennst, zum Beispiel [11, 12, 13]
    """
    ziel = Path(ort)
    if not ziel.exists():
        raise FileNotFoundError(f"„{ort}“ gibt es hier nicht. Zieh das ZIP aus Moodle links in die Dateiliste.")
    strecken, zeilen = list(strecken), []
    for pfad, code in _abgaben(ziel):
        person, ergebnisse, hinweise = _person(pfad), [], []
        for strecke in strecken:
            rover = Rover(strecke, wettkampf=True, max_time=zeit, still_beenden=False)
            vorher, sys.stdout = sys.stdout, open("/dev/null", "w")
            try:
                laden(quelltext(code), pfad)(rover)
            except Exception as e:
                hinweise.append(f"{strecke}: {type(e).__name__}")
            finally:
                sys.stdout.close()
                sys.stdout = vorher
            ergebnisse.append(rover.report())
        gut = [bestanden(r) for r in ergebnisse]
        print(f"{person}: {sum(gut)} von {len(gut)} bestanden ({', '.join(f'{s} {"ja" if g else "nein"}' for s, g in zip(strecken, gut))})"
              + (f"  Hinweise: {'; '.join(hinweise)}" if hinweise else ""), flush=True)
        for strecke, g, r in zip(strecken, gut, ergebnisse):
            zeilen.append([
                person, pfad, strecke, "ja" if g else "nein", "ja" if r["runde_komplett"] else "nein",
                "ja" if all(h["angehalten"] and h["signalton"] for h in r["hindernisse"]) else "nein",
                r["kollisionen"], "ja" if r["kontrolliert_gestoppt"] else "nein",
                next((h.split(": ")[1] for h in hinweise if h.startswith(f"{strecke}: ")), ""),
            ])
    if not zeilen:
        print("Hier liegt keine Python-Datei.")
        return
    with open(datei, "w", newline="", encoding="utf-8-sig") as f:
        blatt = csv.writer(f, delimiter=";")
        blatt.writerow(["Person", "Datei", "Strecke", "Bestanden", "Ganze Runde", "Überall gehalten und gewarnt", "Berührungen", "Im Ziel gehalten", "Abbruch"])
        blatt.writerows(zeilen)
    print(f"\nAlle Einzelheiten stehen in {datei}.")
