"""Führt die Zellen des Programmierfensters aus. Läuft im Browser, in einem eigenen Arbeiter neben der Seite."""
import ast
import base64
import io
import json
import linecache
import os
import re
import sys
import traceback

from pyodide.code import eval_code_async

import _bruecke

ORDNER = "/home/pyodide/modelle"
os.makedirs(ORDNER, exist_ok=True)
os.chdir(ORDNER)
os.environ["MPLBACKEND"] = "AGG"
raum = {"__name__": "__main__", "__builtins__": __builtins__}
_stand = {}


def _eingabe(frage=""):
    raise RuntimeError("input() geht hier nicht. Schreib den Wert direkt in den Code, zum Beispiel: hoehe = 2.75")


raum["input"] = _eingabe


def _dateien():
    return {n: (s.st_mtime_ns, s.st_size) for n in sorted(os.listdir(ORDNER)) if os.path.isfile(n) for s in [os.stat(n)]}


def merken():
    """Was jetzt im Ordner liegt, kam vom Viewer. Alles Spätere hat der Code geschrieben."""
    _stand.clear()
    _stand.update(_dateien())


def _aus(was, **mehr):
    _bruecke.aus(json.dumps({"was": was, **mehr}))


def _kurz(text, laenge=20000):
    return text if len(text) <= laenge else text[:laenge] + f"\n… und {len(text) - laenge} weitere Zeichen"


def zeigen(wert):
    """Der letzte Ausdruck einer Zelle, so wie in Jupyter"""
    if wert is None:
        return
    if type(wert).__name__ == "Figure" and hasattr(wert, "savefig"):
        return _bild(wert)
    html = getattr(type(wert), "_repr_html_", None)
    if html:
        try:
            text = html(wert)
        except Exception:
            text = None
        if text:
            return _aus("html", text=text[:400000])
    if isinstance(wert, (list, tuple, set)) and wert and hasattr(next(iter(wert)), "is_a"):
        n = len(wert)
        zeilen = [repr(x) for _, x in zip(range(50), wert)]
        return _aus("wert", text=f"{n} {'Eintrag' if n == 1 else 'Einträge'}:\n" + "\n".join(zeilen) + (f"\n… und {n - 50} weitere" if n > 50 else ""))
    if isinstance(wert, (dict, list, tuple, set)):
        import pprint
        return _aus("wert", text=_kurz(pprint.pformat(wert, width=90, sort_dicts=False)))
    _aus("wert", text=_kurz(repr(wert)))


def _bild(figur):
    puffer = io.BytesIO()
    figur.savefig(puffer, format="png", dpi=130, bbox_inches="tight", facecolor="white")
    _aus("bild", daten=base64.b64encode(puffer.getvalue()).decode())


def _bilder():
    plt = sys.modules.get("matplotlib.pyplot")
    if plt:
        for n in plt.get_fignums():
            _bild(plt.figure(n))
        plt.close("all")


def _fehler(e, name):
    """Nur die Zeilen aus dem eigenen Code. Was in den Bibliotheken passiert, hilft beim Suchen selten."""
    eigene = [f for f in traceback.extract_tb(e.__traceback__) if f.filename.startswith("Zelle ")]
    zeile = e.lineno if isinstance(e, SyntaxError) else next((f.lineno for f in reversed(eigene) if f.filename == name), None)
    spur = [f"{f.filename}, Zeile {f.lineno}{'' if f.name == '<module>' else ' in ' + f.name + '()'}:  {f.line}" for f in eigene[-6:]]
    _aus("fehler", art=type(e).__name__, meldung=_kurz(str(e.msg if isinstance(e, SyntaxError) else e), 3000), zeile=zeile, spur="\n".join(spur))


async def laufen(code, nummer):
    name = f"Zelle {nummer}"
    linecache.cache[name] = (len(code), None, code.splitlines(True), name)
    gut = True
    try:
        wert = await eval_code_async(code, raum, filename=name)
        if wert is not None:
            raum["_"] = wert
        _bilder()
        zeigen(wert)
    except SystemExit:
        pass
    except BaseException as e:  # auch KeyboardInterrupt soll als Meldung unter der Zelle stehen
        gut = False
        sys.stdout.flush()
        _fehler(e, name)
    sys.stdout.flush()
    sys.stderr.flush()
    jetzt = _dateien()
    neu = [n for n, s in jetzt.items() if _stand.get(n) != s]
    _stand.update(jetzt)
    for n in neu:
        _aus("datei", name=n, groesse=jetzt[n][1])
    return gut


def _klassen():
    """IFC-Klassen, die in den geöffneten Modellen wirklich vorkommen"""
    import ifcopenshell
    return sorted({x for m in raum.values() if isinstance(m, ifcopenshell.file) for x in m.types()})


def ergaenzen(code, zeile, spalte):
    """Vorschläge an dieser Stelle. zeile ab 1, spalte ab 0."""
    davor = code.splitlines()[zeile - 1][:spalte] if code else ""
    if t := re.search(r"""(?:by_type|is_a)\(\s*["'](\w*)$""", davor):
        return json.dumps({"laenge": len(t[1]), "liste": [{"label": k, "type": "class"} for k in _klassen() if t[1].lower() in k.lower()]})
    if (t := re.search(r"([A-Za-z_][\w.]*)\.(\w*)$", davor)) and (ziel := _nachsehen(t[1])) is not None:
        # Was es schon gibt, weiß Python am besten selbst.
        namen = [n for n in dir(ziel) if t[2].lower() in n.lower() and (not n.startswith("_") or t[2].startswith("_"))]
        namen.sort(key=lambda n: (not n.lower().startswith(t[2].lower()), not n[0].isupper(), n))
        return json.dumps({"laenge": len(t[2]), "liste": [{"label": n, "type": _art(ziel, n), "boost": 1 if n[0].isupper() else 0} for n in namen[:200]]})
    import jedi
    jedi.settings.case_insensitive_completion = True
    arten = {"function": "function", "class": "class", "module": "namespace", "instance": "variable", "keyword": "keyword", "statement": "variable", "param": "variable", "property": "property"}
    aus, laenge = [], 0
    for c in jedi.Script(code + _bekannt(code)).complete(zeile, spalte)[:150]:
        if c.name.startswith("_") and not davor.endswith("_"):
            continue
        laenge = c.get_completion_prefix_length()
        aus.append({"label": c.name, "type": arten.get(c.type, "variable"), "boost": 2 if c.name in raum else 0})
    return json.dumps({"laenge": laenge, "liste": aus})


def _nachsehen(pfad):
    """Das Objekt hinter einem Namen wie modell oder element.get_psets, ohne etwas auszuführen"""
    erster, *rest = pfad.split(".")
    ding = raum.get(erster, None)
    try:
        for name in rest:
            ding = getattr(ding, name)
    except Exception:
        return None
    return ding


def _art(ding, name):
    wert = getattr(type(ding), name, None) if not hasattr(ding, "__path__") and not hasattr(ding, "__spec__") else getattr(ding, name, None)
    return "class" if isinstance(wert, type) else "function" if callable(wert) else "property"


def _bekannt(code):
    """Namen aus den anderen Zellen. Sie stehen für die Vorschläge unter dem Code, damit die Zeilen stimmen."""
    return "\n\n" + "\n".join(f"{n} = None" for n in raum if n.isidentifier() and not n.startswith("_") and n not in code)


def erklaeren(code, zeile, spalte):
    """Was ist das unter der Maus? Aufruf und erste Zeilen der Beschreibung."""
    zeilen = code.splitlines()
    text = zeilen[zeile - 1] if zeile <= len(zeilen) else ""
    for t in re.finditer(r"[A-Za-z_][\w.]*", text):
        if t.start() <= spalte < t.end():
            # Bis zum Ende des Worts unter der Maus: Auf „element“ in element.get_psets geht es um das Modul.
            ende = next((t.start() + i for i, z in enumerate(t[0]) if z == "." and t.start() + i >= spalte), t.end())
            pfad = text[t.start():ende]
            ding = _nachsehen(pfad)
            return "" if ding is None else _beschreiben(pfad.split(".")[-1], ding)
    return ""


def _beschreiben(name, ding):
    import inspect
    if isinstance(ding, (int, float, str, bool, list, tuple, dict, set)) or hasattr(ding, "is_a"):
        menge = f" mit {len(ding)} Einträgen" if isinstance(ding, (list, tuple, dict, set)) else ""
        return f"{name}: {type(ding).__name__ if not hasattr(ding, 'is_a') else ding.is_a()}{menge}\n{_kurz(repr(ding), 300)}"
    try:
        kopf = name + str(inspect.signature(ding)) if callable(ding) else f"{name}: {type(ding).__name__}"
    except (TypeError, ValueError):
        kopf = name
    text = inspect.getdoc(ding) or ""
    return _kurz("\n".join([kopf, *text.splitlines()[:12]]), 1000)
