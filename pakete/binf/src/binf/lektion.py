"""Selbstcheck für Aufgaben in Lektionen. Gegenstück im Browser: extensions/lektion/src/ablauf.ts."""

from __future__ import annotations

import ast
import json
import math
from numbers import Number

MARKE = "\u2063binf-pruefung:"
ARTEN = {
    "int": "eine ganze Zahl", "float": "eine Kommazahl", "str": "ein Text", "bool": "wahr oder falsch",
    "tuple": "ein Tupel", "list": "eine Liste", "dict": "ein Dictionary", "function": "eine Funktion",
}


def _gleich(a, b) -> bool:
    try:
        if isinstance(a, bool) != isinstance(b, bool) and isinstance(a, Number) and isinstance(b, Number):
            return False  # 1 ist nicht dasselbe wie True
        if isinstance(a, Number) and isinstance(b, Number):
            return math.isclose(a, b, rel_tol=1e-6, abs_tol=1e-9)
        if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
            return type(a) is type(b) and len(a) == len(b) and all(map(_gleich, a, b))
        if isinstance(a, dict) and isinstance(b, dict):
            return a.keys() == b.keys() and all(_gleich(a[k], b[k]) for k in a)
        ergebnis = a == b
        return bool(ergebnis.all() if hasattr(ergebnis, "all") else ergebnis)
    except Exception:
        return False


def _art(wert) -> str:
    return ARTEN.get(type(wert).__name__, type(wert).__name__)


def _hinweis(wert, soll) -> str:
    if wert is None:
        return "Es kommt nichts zurück. Fehlt in der Funktion ein return?"
    if isinstance(soll, (list, tuple)) and isinstance(wert, (list, tuple)):
        if type(wert) is type(soll) and len(wert) == len(soll):
            if any(isinstance(w, tuple) and isinstance(s, Number) for w, s in zip(wert, soll)):
                return "Darin steckt ein Tupel statt einer Zahl. Kommazahlen schreibt man in Python mit Punkt: 0.3 statt 0,3."
            falsch = [str(i) for i, (w, s) in enumerate(zip(wert, soll), 1) if not _gleich(w, s)]
            return f"Noch nicht richtig: Wert {', '.join(falsch)}."
        if len(wert) != len(soll):
            return f"Erwartet werden {len(soll)} Werte, es sind aber {len(wert)}."
    if isinstance(wert, tuple) and isinstance(soll, Number):
        return "Das ist ein Tupel statt einer Zahl. Kommazahlen schreibt man in Python mit Punkt: 0.3 statt 0,3."
    zahlen = isinstance(wert, Number) and isinstance(soll, Number) and isinstance(wert, bool) == isinstance(soll, bool)
    if type(wert) is not type(soll) and not zahlen:
        return f"Erwartet wird {_art(soll)}, es ist aber {_art(wert)}."
    return ""


def _kurz(wert) -> str:
    # 0.1 + 0.2 soll nicht als 0.30000000000000004 dastehen.
    if isinstance(wert, float):
        return repr(float(f"{wert:.10g}"))
    if isinstance(wert, tuple):
        return "(" + ", ".join(map(_kurz, wert)) + ("," if len(wert) == 1 else "") + ")"
    if isinstance(wert, list):
        return "[" + ", ".join(map(_kurz, wert)) + "]"
    text = repr(wert)
    return text if len(text) <= 200 else text[:200] + " …"


def bewerten(pruefungen: list[dict], namen: dict) -> list[dict]:
    ergebnisse = []
    for p in pruefungen:
        eintrag = {"ausdruck": p["ausdruck"], "gut": False, "wert": "", "hinweis": ""}
        ergebnisse.append(eintrag)
        try:
            soll = ast.literal_eval(p["erwartet"])
        except (ValueError, SyntaxError):
            try:
                soll = eval(p["erwartet"], dict(namen))
            except Exception as fehler:
                eintrag["hinweis"] = f"In der Lektion ist das erwartete Ergebnis nicht lesbar ({fehler}). Das liegt nicht an dir."
                continue
        try:
            wert = eval(p["ausdruck"], namen)
        except NameError as fehler:
            eintrag["hinweis"] = f"Python kennt „{fehler.name}“ noch nicht. Heißt es bei dir genauso?"
            continue
        except Exception as fehler:
            eintrag["hinweis"] = f"Dabei bricht dein Code ab: {type(fehler).__name__}: {fehler}"
            continue
        eintrag["wert"] = _kurz(wert)
        eintrag["gut"] = _gleich(wert, soll)
        if not eintrag["gut"]:
            teile = [f"Erwartet: {_kurz(soll)}.", _hinweis(wert, soll), p.get("hinweis", "")]
            eintrag["hinweis"] = " ".join(t for t in teile if t)
    return ergebnisse


def pruefen(text: str) -> None:
    import contextlib
    import io

    from IPython import get_ipython

    # Was die Funktion nebenbei mit print ausgibt, gehört nicht in die Antwort.
    with contextlib.redirect_stdout(io.StringIO()):
        ergebnis = bewerten(json.loads(text), get_ipython().user_ns)
    print(MARKE + json.dumps(ergebnis, ensure_ascii=False))
