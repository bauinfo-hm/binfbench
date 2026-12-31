"""Variablenliste und Debugger. Gegenstück im Browser: extensions/editor/src/debugger.ts.

Der Debugger hält das Programm an, indem er wie input() auf eine Antwort aus dem
Browser wartet. Den Zustand schickt er als Eingabeaufforderung mit, die Antwort ist
der nächste Befehl.
"""

from __future__ import annotations

import ast
import builtins
import inspect
import json
import reprlib
import sys
import types

MARKE = "\u2063binf-debugger:"
MAX_VARIABLEN = 200


class DebuggenBeendet(BaseException):
    """Bricht das Programm ab, wenn jemand auf „Stopp“ drückt."""

    def _render_traceback_(self):
        return ["Debuggen beendet. Das Programm wurde an dieser Stelle abgebrochen."]


# ---- Werte lesbar machen ------------------------------------------------------

_kurz = reprlib.Repr()
_kurz.maxlist = _kurz.maxtuple = _kurz.maxset = _kurz.maxdict = 12
_kurz.maxstring = _kurz.maxother = _kurz.maxlong = 120
_kurz.maxlevel = 3


def _wert(objekt) -> str:
    try:
        form = getattr(objekt, "shape", None)
        if isinstance(form, tuple) and form:
            if type(objekt).__name__ == "DataFrame":
                return f"{form[0]} Zeilen × {form[1]} Spalten: {', '.join(map(str, objekt.columns[:12]))}"
            if len(form) > 1 or form[0] > 12:
                return f"{' × '.join(map(str, form))} Werte"
        # Eigene Klassen ohne __repr__: statt der Speicheradresse die Attribute zeigen
        if type(objekt).__repr__ is object.__repr__ and getattr(objekt, "__dict__", None):
            innen = ", ".join(f"{k}={_kurz.repr(v)}" for k, v in list(vars(objekt).items())[:8])
            text = f"{type(objekt).__name__}({innen})"
        else:
            text = _kurz.repr(objekt)
    except Exception as fehler:
        return f"(nicht darstellbar: {type(fehler).__name__})"
    return " ".join(text.split()) if len(text) < 400 else " ".join(text[:400].split()) + " …"


def _liste(namen: dict, ohne=frozenset()) -> list[dict]:
    ergebnis = []
    for name, objekt in list(namen.items()):
        if name.startswith("_") or name in ohne:
            continue
        if isinstance(objekt, (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, type)):
            continue
        ergebnis.append({"name": name, "typ": type(objekt).__name__, "wert": _wert(objekt)})
        if len(ergebnis) == MAX_VARIABLEN:
            break
    return ergebnis


# ---- Debugger -----------------------------------------------------------------


class Debugger:
    def __init__(self, bank: Werkbank, punkte: dict[str, list[int]], gleich_anhalten: bool):
        self.bank = bank
        self.punkte = {zelle: set(zeilen) for zelle, zeilen in punkte.items()}
        self.modus = "rein" if gleich_anhalten else "weiter"
        self.tiefe = 0
        self.rueckgabe = None
        self.gemeldet = None

    def eigene(self, rahmen) -> list:
        """Aufrufkette aus Zellen des Notebooks, die äußerste zuerst."""
        kette = []
        while rahmen:
            if rahmen.f_code.co_filename in self.bank.dateien:
                kette.append(rahmen)
            rahmen = rahmen.f_back
        return kette[::-1]

    def aufruf(self, rahmen, ereignis, wert):
        if rahmen.f_code.co_filename not in self.bank.dateien or rahmen.f_code.co_name in ("<genexpr>", "<lambda>"):
            return None
        return self.innerhalb

    def innerhalb(self, rahmen, ereignis, wert):
        if ereignis == "line":
            if self.soll_halten(rahmen):
                self.anhalten(rahmen)
        elif ereignis == "exception":
            self.ausnahme(rahmen, wert)
        elif ereignis == "return" and rahmen.f_code.co_name != "<module>":
            if self.modus != "weiter" and not inspect.isgeneratorfunction(rahmen.f_code) and wert is not None:
                self.rueckgabe = {"funktion": rahmen.f_code.co_name, "wert": _wert(wert)}
        return self.innerhalb

    def soll_halten(self, rahmen) -> bool:
        zelle = self.bank.dateien[rahmen.f_code.co_filename]
        if rahmen.f_lineno in self.punkte.get(zelle, ()):
            return True
        if self.modus == "rein":
            return True
        if self.modus in ("drueber", "raus"):
            return len(self.eigene(rahmen)) <= self.tiefe - (self.modus == "raus")
        return False

    def ausnahme(self, rahmen, wert) -> None:
        art, fehler, _ = wert
        if fehler is self.gemeldet or issubclass(art, (StopIteration, StopAsyncIteration, GeneratorExit, DebuggenBeendet)):
            return
        kette = self.eigene(rahmen)
        if self.modus == "weiter" and any(self.wird_gefangen(r) for r in kette):
            return
        self.gemeldet = fehler
        self.anhalten(rahmen, f"{art.__name__}: {fehler}")

    def wird_gefangen(self, rahmen) -> bool:
        baum = self.bank.baeume.get(rahmen.f_code.co_filename)
        return any(
            isinstance(k, ast.Try) and k.handlers and k.body[0].lineno <= rahmen.f_lineno <= k.body[-1].end_lineno
            for k in (ast.walk(baum) if baum else ())
        )

    def anhalten(self, rahmen, fehler: str | None = None) -> None:
        kette = self.eigene(rahmen)
        zustand = {
            "zelle": self.bank.dateien[rahmen.f_code.co_filename],
            "zeile": rahmen.f_lineno,
            "fehler": fehler,
            "rueckgabe": self.rueckgabe,
            "aufrufe": [
                {
                    "name": "Hauptprogramm" if r.f_code.co_name == "<module>" else r.f_code.co_name,
                    "zelle": self.bank.dateien[r.f_code.co_filename],
                    "zeile": r.f_lineno,
                    "variablen": _liste(r.f_locals, self.bank.vorgegeben if r.f_locals is r.f_globals else ()),
                }
                for r in kette
            ],
        }
        self.rueckgabe = None
        antwort = None
        while True:
            zustand["antwort"] = antwort
            sys.stdout.flush()
            befehl = json.loads(self.bank.frage(MARKE + json.dumps(zustand)) or '{"tun": "weiter"}')
            if "punkte" in befehl:
                self.punkte = {zelle: set(zeilen) for zelle, zeilen in befehl["punkte"].items()}
            if befehl["tun"] != "auswerten":
                break
            try:
                antwort = _wert(eval(befehl["text"], rahmen.f_globals, dict(rahmen.f_locals)))
            except Exception as f:
                antwort = f"{type(f).__name__}: {f}"
            # Der Ausdruck kann etwas verändert haben, zum Beispiel liste.append(1)
            for r, eintrag in zip(kette, zustand["aufrufe"]):
                eintrag["variablen"] = _liste(r.f_locals, self.bank.vorgegeben if r.f_locals is r.f_globals else ())
        self.modus = befehl["tun"]
        self.tiefe = len(kette)
        if self.modus == "stopp":
            raise DebuggenBeendet


# ---- Verbindung zum Browser ---------------------------------------------------


class Werkbank:
    def __init__(self, shell):
        self.shell = shell
        self.kernel = shell.kernel
        self.leitung = None
        self.auftrag = None
        self.dateien: dict[str, str] = {}
        self.baeume: dict[str, ast.AST] = {}
        self.vorgegeben = frozenset(shell.user_ns) | {"In", "Out", "exit", "quit", "get_ipython", "open"}

        ablegen = shell.compile.cache

        def cache(transformed_code, number=0, raw_code=None):
            name = ablegen(transformed_code, number, raw_code)
            self.dateien[name] = self.zelle()
            try:
                self.baeume[name] = ast.parse(transformed_code)
            except SyntaxError:
                pass
            return name

        shell.compile.cache = cache
        shell.events.register("pre_run_cell", self.vorher)
        shell.events.register("post_run_cell", self.nachher)
        self.kernel.comm_manager.register_target("binf-werkbank", self.verbinden)

    def zelle(self) -> str:
        try:
            return self.kernel._parent_header["metadata"]["cellId"]
        except (KeyError, TypeError, AttributeError):
            return ""

    def frage(self, text: str) -> str:
        return self.shell.input(text)

    def verbinden(self, leitung, nachricht) -> None:
        self.leitung = leitung
        leitung.on_msg(self.empfangen)
        self.variablen_senden()

    def empfangen(self, nachricht) -> None:
        daten = nachricht["content"]["data"]
        if daten.get("art") == "debuggen":
            self.auftrag = daten

    def variablen_senden(self) -> None:
        if self.leitung:
            self.leitung.send({"art": "variablen", "variablen": _liste(self.shell.user_ns, self.vorgegeben)})

    def vorher(self, info) -> None:
        auftrag, self.auftrag = self.auftrag, None
        if auftrag and auftrag["zelle"] == self.zelle():
            sys.settrace(Debugger(self, auftrag["punkte"], auftrag["gleich"]).aufruf)

    def nachher(self, ergebnis) -> None:
        sys.settrace(None)
        self.variablen_senden()


def einrichten(shell) -> None:
    builtins.breakpoint = lambda *a, **k: print("Setz statt breakpoint() einen Haltepunkt: Klick links neben die Zeile.")
    # Ohne Jedi antwortet Python im Browser deutlich schneller. Was sich aus dem Code
    # ablesen lässt, liefert der Sprachdienst.
    shell.Completer.use_jedi = False
    shell.binf_werkbank = Werkbank(shell)
