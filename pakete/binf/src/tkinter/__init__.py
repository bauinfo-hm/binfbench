"""tkinter für den Browser.

Das echte tkinter braucht ein Betriebssystem mit Fenstern. Dieses Modul zeigt die
Fenster stattdessen unter der Zelle an und deckt ab, was in Einführungskursen
vorkommt. Wichtigster Unterschied: mainloop() kehrt sofort zurück, und die Zelle
ist fertig. Knöpfe und Eingabefelder funktionieren danach trotzdem.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import io
import itertools
import pathlib
import traceback

import anywidget
import traitlets
from IPython.display import display

TkVersion = 8.6
TOP, BOTTOM, LEFT, RIGHT = "top", "bottom", "left", "right"
X, Y, BOTH, NONE = "x", "y", "both", "none"
N, S, E, W, NE, NW, SE, SW = "n", "s", "e", "w", "ne", "nw", "se", "sw"
NS, EW, NSEW, CENTER = "ns", "ew", "nsew", "center"
HORIZONTAL, VERTICAL = "horizontal", "vertical"
END, INSERT, ALL, WORD, CHAR = "end", "insert", "all", "word", "char"
NORMAL, DISABLED, ACTIVE = "normal", "disabled", "active"
FLAT, RAISED, SUNKEN, GROOVE, RIDGE, SOLID = "flat", "raised", "sunken", "groove", "ridge", "solid"
SINGLE, BROWSE, MULTIPLE, EXTENDED = "single", "browse", "multiple", "extended"
YES = TRUE = True
NO = FALSE = False

_nummern = itertools.count(1)
_standard: "Tk | None" = None


class TclError(Exception):
    pass


def _nicht_dabei(was: str, statt: str):
    raise NotImplementedError(f"{was} gibt es im Browser nicht. {statt}")


class _Fenster(anywidget.AnyWidget):
    _esm = pathlib.Path(__file__).with_name("fenster.js").read_text("utf-8")
    baum = traitlets.Dict().tag(sync=True)


class Event:
    def __init__(self, widget, daten: dict):
        self.widget = widget
        self.x = self.y = self.x_root = self.y_root = 0
        self.keysym = self.char = ""
        self.num = self.delta = 0
        self.__dict__.update({k: v for k, v in daten.items() if k in ("x", "y", "x_root", "y_root", "keysym", "char", "num")})


class Variable:
    _leer: object = ""

    def __init__(self, master=None, value=None, name=None):
        self._wert = self._leer if value is None else self._wandeln(value)
        self._folger: list = []
        self._nutzer: list = []

    def _wandeln(self, wert):
        return wert

    def get(self):
        return self._wert

    def set(self, value):
        self._setzen(value)
        for widget in self._nutzer:
            widget._wv += 1
            widget._neu()

    def _setzen(self, value):
        self._wert = self._wandeln(value)
        for folger in list(self._folger):
            folger("PY_VAR", "", "write")

    def trace_add(self, mode, callback):
        self._folger.append(callback)

    def trace(self, mode, callback):
        self._folger.append(callback)

    def __str__(self):
        return str(self._wert)


class StringVar(Variable):
    def _wandeln(self, wert):
        return str(wert)


class IntVar(Variable):
    _leer = 0

    def _wandeln(self, wert):
        try:
            return int(float(wert))
        except ValueError:
            raise TclError(f'expected integer but got "{wert}"') from None


class DoubleVar(Variable):
    _leer = 0.0

    def _wandeln(self, wert):
        try:
            return float(wert)
        except ValueError:
            raise TclError(f'expected floating-point number but got "{wert}"') from None


class BooleanVar(Variable):
    _leer = False

    def _wandeln(self, wert):
        return bool(wert)


class PhotoImage:
    """Ersetzt tkinter.PhotoImage und PIL.ImageTk.PhotoImage."""

    def __init__(self, image=None, file=None, data=None, **_):
        if image is not None:
            puffer = io.BytesIO()
            image.save(puffer, "PNG")
            roh = puffer.getvalue()
        elif file is not None:
            with open(file, "rb") as datei:
                roh = datei.read()
        else:
            roh = base64.b64decode(data) if isinstance(data, str) else (data or b"")
        art = "gif" if roh[:3] == b"GIF" else "jpeg" if roh[:2] == b"\xff\xd8" else "png"
        self._url = f"data:image/{art};base64,{base64.b64encode(roh).decode()}"
        self._groesse = image.size if image is not None else self._messen(roh)

    @staticmethod
    def _messen(roh):
        if roh[:8] == b"\x89PNG\r\n\x1a\n":
            return int.from_bytes(roh[16:20], "big"), int.from_bytes(roh[20:24], "big")
        if roh[:3] == b"GIF":
            return int.from_bytes(roh[6:8], "little"), int.from_bytes(roh[8:10], "little")
        return 0, 0

    def width(self):
        return self._groesse[0]

    def height(self):
        return self._groesse[1]


class Misc:
    """Gemeinsames Verhalten von Fenstern und Bedienelementen."""

    _typ = "frame"

    def __init__(self, master=None, cnf=None, **optionen):
        global _standard
        if master is None and not isinstance(self, Tk):
            master = _standard or Tk()
        self.master = master
        self.children: dict = {}
        self._id = f"w{next(_nummern)}"
        self._opt: dict = {}
        self._lage: dict | None = None
        self._bindungen: dict = {}
        self._mass = (1, 1, 0, 0)
        self._wv = 0
        self._weg = False
        if master is not None:
            master.children[self._id] = self
            self._wurzel = master._wurzel
            self._wurzel._alle[self._id] = self
        self.configure(cnf, **optionen)

    # Optionen
    def configure(self, cnf=None, **optionen):
        optionen = {**(cnf or {}), **optionen}
        kurz = {"bg": "background", "fg": "foreground", "bd": "borderwidth", "from": "from_"}
        for name, wert in optionen.items():
            name = kurz.get(name, name)
            if name in ("textvariable", "variable") and wert is not None and self not in wert._nutzer:
                wert._nutzer.append(self)
            self._opt[name] = wert
        self._neu()

    config = configure

    def cget(self, name):
        return self._opt.get({"bg": "background", "fg": "foreground", "bd": "borderwidth"}.get(name, name), "")

    __getitem__ = cget

    def __setitem__(self, name, wert):
        self.configure(**{name: wert})

    def _neu(self):
        wurzel = getattr(self, "_wurzel", None)
        if wurzel is not None:
            wurzel._geaendert()

    # Anordnung
    def pack(self, cnf=None, **o):
        self._lage = {"art": "pack", "side": "top", "fill": "none", **(cnf or {}), **o}
        self._lage["expand"] = self._lage.get("expand") in (True, 1, "1", "yes", "true")
        self._nach_hinten()

    def grid(self, cnf=None, **o):
        o = {**(cnf or {}), **o}
        if "row" not in o:
            zeilen = [k._lage["row"] + 1 for k in self.master.children.values() if k._lage and k._lage["art"] == "grid"]
            o["row"] = max(zeilen, default=0)
        self._lage = {"art": "grid", "column": 0, "rowspan": 1, "columnspan": 1, "sticky": "", **o}
        self._neu()

    def place(self, cnf=None, **o):
        alt = self._lage if self._lage and self._lage["art"] == "place" else {"art": "place", "x": 0, "y": 0}
        self._lage = {**alt, **(cnf or {}), **o}
        self._neu()

    def _nach_hinten(self):
        geschwister = self.master.children
        geschwister[self._id] = geschwister.pop(self._id)
        self._neu()

    def _vergessen(self):
        self._lage = None
        self._neu()

    pack_configure, grid_configure, place_configure = pack, grid, place
    pack_forget = grid_forget = place_forget = grid_remove = _vergessen

    def columnconfigure(self, index, weight=0, minsize=0, **_):
        for i in index if isinstance(index, (tuple, list)) else [index]:
            self._opt.setdefault("spalten", {})[str(i)] = [weight, minsize]
        self._neu()

    def rowconfigure(self, index, weight=0, minsize=0, **_):
        for i in index if isinstance(index, (tuple, list)) else [index]:
            self._opt.setdefault("zeilen", {})[str(i)] = [weight, minsize]
        self._neu()

    grid_columnconfigure, grid_rowconfigure = columnconfigure, rowconfigure

    def winfo_children(self):
        return list(self.children.values())

    def winfo_width(self):
        return self._mass[0]

    def winfo_height(self):
        return self._mass[1]

    winfo_reqwidth, winfo_reqheight = winfo_width, winfo_height

    def winfo_x(self):
        return self._lage["x"] if self._lage and self._lage["art"] == "place" else self._mass[2]

    def winfo_y(self):
        return self._lage["y"] if self._lage and self._lage["art"] == "place" else self._mass[3]

    def winfo_exists(self):
        return not self._weg

    def winfo_toplevel(self):
        return self._wurzel

    def destroy(self):
        for kind in list(self.children.values()):
            kind.destroy()
        self._weg = True
        if self.master is not None:
            self.master.children.pop(self._id, None)
            self._wurzel._alle.pop(self._id, None)
            self._neu()

    # Ereignisse
    def bind(self, sequence, func=None, add=None):
        self._bindungen[sequence] = func
        self._neu()

    def unbind(self, sequence, funcid=None):
        self._bindungen.pop(sequence, None)
        self._neu()

    def focus_set(self):
        self._opt["fokus"] = next(_nummern)
        self._neu()

    focus = focus_set

    def after(self, ms, func=None, *args):
        if func is None:
            _nicht_dabei("after() ohne Funktion", "Gib die Funktion an, die danach laufen soll: after(500, funktion).")
        return asyncio.get_event_loop().call_later(int(ms) / 1000, lambda: self._wurzel._ausfuehren(func, *args))

    def after_idle(self, func, *args):
        return self.after(0, func, *args)

    def after_cancel(self, kennung):
        kennung.cancel()

    def mainloop(self, n=0):
        self._wurzel._zeigen()

    def update(self):
        self._neu()

    update_idletasks = update

    def quit(self):
        self._wurzel.destroy()

    def lift(self, aboveThis=None):
        self._neu()

    tkraise = lift

    def _wert(self):
        variable = self._opt.get("variable") or self._opt.get("textvariable")
        return variable.get() if variable is not None else None

    def _vom_browser(self, wert):
        variable = self._opt.get("variable") or self._opt.get("textvariable")
        if variable is not None:
            with contextlib.suppress(TclError):
                variable._setzen(wert)
            for anderer in variable._nutzer:
                if anderer is not self:
                    anderer._wv += 1

    def _befehl(self):
        return self._opt.get("command")

    def _beschreibung(self) -> dict:
        optionen = {}
        for name, wert in self._opt.items():
            if isinstance(wert, PhotoImage):
                optionen[name] = wert._url
            elif isinstance(wert, (str, int, float, bool, list, tuple, dict)):
                optionen[name] = wert
        if self._opt.get("textvariable") is not None:
            optionen["text"] = str(self._opt["textvariable"].get())
        return {
            "id": self._id, "typ": self._typ, "opt": optionen, "lage": self._lage,
            "binds": list(self._bindungen), "wert": self._wert(), "wv": self._wv,
            "kinder": [k._beschreibung() for k in self.children.values() if k._lage or isinstance(k, Toplevel)],
        }


class Wm:
    def title(self, string=None):
        if string is None:
            return self._opt.get("titel", "tk")
        self._opt["titel"] = str(string)
        self._neu()

    wm_title = title

    def geometry(self, newGeometry=None):
        if newGeometry:
            masse = newGeometry.split("+")[0]
            if "x" in masse:
                self._opt["breite"], self._opt["hoehe"] = map(int, masse.split("x"))
                self._neu()
        return f"{self._mass[0]}x{self._mass[1]}+0+0"

    def _egal(self, *args, **kwargs):
        """Betrifft nur echte Fenster und bewirkt im Browser nichts."""

    resizable = minsize = maxsize = attributes = iconbitmap = iconphoto = protocol = _egal
    deiconify = withdraw = iconify = state = _egal
    wm_attributes = focus_force = grab_set = transient = _egal


class Tk(Wm, Misc):
    _typ = "tk"

    def __init__(self, *args, **kwargs):
        global _standard
        self._alle: dict = {}
        self._wurzel = self
        self._ansicht: _Fenster | None = None
        self._pause = 0
        super().__init__()
        self._alle[self._id] = self
        _standard = self

    def _geaendert(self):
        if self._ansicht is not None and not self._pause:
            self._ansicht.baum = {} if self._weg else self._beschreibung()

    def _zeigen(self):
        if self._ansicht is None and not self._weg:
            self._ansicht = _Fenster(baum=self._beschreibung())
            self._ansicht.on_msg(self._nachricht)
            display(self._ansicht)

    def _melden(self, art, **daten):
        if self._ansicht is not None:
            self._ansicht.send({"art": art, **daten})

    def _ausfuehren(self, func, *args):
        """Ruft eine Funktion der Studierenden auf. Ausgaben und Fehler erscheinen unter dem Fenster."""
        ausgabe = io.StringIO()
        self._pause += 1
        try:
            with contextlib.redirect_stdout(ausgabe):
                func(*args)
        except Exception as fehler:
            spur = traceback.extract_tb(fehler.__traceback__)
            eigene = [s for s in spur if "/tkinter/" not in s.filename]
            wo = f" in Zeile {eigene[-1].lineno}: {eigene[-1].line}" if eigene else ""
            self._melden("ausgabe", text=ausgabe.getvalue())
            self._melden("fehler", text=f"{type(fehler).__name__}{wo}\n{fehler}")
        else:
            if ausgabe.getvalue():
                self._melden("ausgabe", text=ausgabe.getvalue())
        finally:
            self._pause -= 1
            self._geaendert()

    def _nachricht(self, _, inhalt, puffer):
        art = inhalt["art"]
        if art == "masse":
            for kennung, mass in inhalt["masse"].items():
                if kennung in self._alle:
                    self._alle[kennung]._mass = tuple(mass)
            return
        widget = self._alle.get(inhalt["id"])
        if widget is None:
            return
        if art == "zu":
            widget.destroy()
        elif art == "wert":
            widget._vom_browser(inhalt["wert"])
            if inhalt.get("befehl") and widget._befehl():
                args = (str(inhalt["wert"]),) if isinstance(widget, Scale) else ()
                self._ausfuehren(widget._befehl(), *args)
            elif widget._opt.get("textvariable") is not None:
                self._geaendert()
        elif art == "befehl":
            if widget._befehl():
                self._ausfuehren(widget._befehl())
        elif art == "ereignis":
            func = widget._bindungen.get(inhalt["folge"])
            if func:
                if widget._lage and widget._lage["art"] == "place" and "px" in inhalt:
                    inhalt["x"] = inhalt["px"] - widget._lage["x"]
                    inhalt["y"] = inhalt["py"] - widget._lage["y"]
                self._ausfuehren(func, Event(widget, inhalt))
            self._melden("fertig")


class Toplevel(Wm, Misc):
    _typ = "toplevel"


class Widget(Misc):
    pass


class Frame(Widget):
    _typ = "frame"


class LabelFrame(Widget):
    _typ = "labelframe"


class Label(Widget):
    _typ = "label"


class Button(Widget):
    _typ = "button"

    def invoke(self):
        return self._befehl()() if self._befehl() else None


class Checkbutton(Widget):
    _typ = "check"

    def __init__(self, master=None, cnf=None, **o):
        o.setdefault("variable", IntVar())
        super().__init__(master, cnf, **o)

    def _wert(self):
        return self._opt["variable"].get() == self._opt.get("onvalue", 1)

    def _vom_browser(self, wert):
        super()._vom_browser(self._opt.get("onvalue", 1) if wert else self._opt.get("offvalue", 0))


class Radiobutton(Widget):
    _typ = "radio"

    def _wert(self):
        variable = self._opt.get("variable")
        return variable is not None and str(variable.get()) == str(self._opt.get("value"))

    def _vom_browser(self, wert):
        super()._vom_browser(self._opt.get("value"))


class Entry(Widget):
    _typ = "entry"

    def __init__(self, master=None, cnf=None, **o):
        self._text = ""
        super().__init__(master, cnf, **o)

    def _wert(self):
        variable = self._opt.get("textvariable")
        return str(variable.get()) if variable is not None else self._text

    def _vom_browser(self, wert):
        self._text = str(wert)
        super()._vom_browser(wert)

    def get(self):
        # Der getippte Text zählt, auch wenn er sich nicht in die Variable umwandeln lässt.
        variable = self._opt.get("textvariable")
        return str(variable.get()) if isinstance(variable, StringVar) else self._text or self._wert()

    def _aendern(self, text):
        self._text = text
        self._wv += 1
        if self._opt.get("textvariable") is not None:
            self._opt["textvariable"]._setzen(text)
        self._neu()

    def _stelle(self, index):
        laenge = len(self.get())
        return laenge if index in (END, INSERT) else min(int(index), laenge)

    def insert(self, index, string):
        text, i = self.get(), self._stelle(index)
        self._aendern(text[:i] + str(string) + text[i:])

    def delete(self, first, last=None):
        text, i = self.get(), self._stelle(first)
        self._aendern(text[:i] + text[self._stelle(last) if last is not None else i + 1:])


class Spinbox(Entry):
    _typ = "spinbox"

    def __init__(self, master=None, cnf=None, **o):
        super().__init__(master, cnf, **o)
        if not self._text:
            self._text = str((self._opt.get("values") or [self._opt.get("from_", 0)])[0])


class Text(Widget):
    _typ = "text"

    def __init__(self, master=None, cnf=None, **o):
        self._text = ""
        super().__init__(master, cnf, **o)

    def _wert(self):
        return self._text

    def _vom_browser(self, wert):
        self._text = wert

    def _stelle(self, index):
        if index in (END, INSERT, "end-1c"):
            return len(self._text)
        zeile, spalte = str(index).split(".")
        zeilen = self._text.split("\n")
        z = int(zeile) - 1
        if z >= len(zeilen):
            return len(self._text)
        s = len(zeilen[z]) if spalte == END else min(int(spalte), len(zeilen[z]))
        return sum(len(t) + 1 for t in zeilen[:z]) + s

    def get(self, index1, index2=None):
        a = self._stelle(index1)
        text = self._text[a:self._stelle(index2) if index2 is not None else a + 1]
        return text + "\n" if index2 == END else text

    def insert(self, index, chars, *tags):
        i = self._stelle(index)
        self._text = self._text[:i] + str(chars) + self._text[i:]
        self._wv += 1
        self._neu()

    def delete(self, index1, index2=None):
        a = self._stelle(index1)
        self._text = self._text[:a] + self._text[self._stelle(index2) if index2 is not None else a + 1:]
        self._wv += 1
        self._neu()

    def see(self, index):
        pass


class Scale(Widget):
    _typ = "scale"

    def __init__(self, master=None, cnf=None, **o):
        o.setdefault("variable", DoubleVar(value=o.get("from_", 0)))
        super().__init__(master, cnf, **o)

    def get(self):
        wert = float(self._opt["variable"].get())
        return wert if float(self._opt.get("resolution", 1)) % 1 else int(wert)

    def set(self, value):
        self._opt["variable"].set(value)


class Listbox(Widget):
    _typ = "listbox"

    def __init__(self, master=None, cnf=None, **o):
        self._eintraege: list = []
        self._wahl: tuple = ()
        super().__init__(master, cnf, **o)

    def _wert(self):
        return {"eintraege": self._eintraege, "wahl": list(self._wahl)}

    def _vom_browser(self, wert):
        self._wahl = tuple(wert)

    def _stelle(self, index):
        return len(self._eintraege) if index == END else int(index)

    def insert(self, index, *elements):
        i = self._stelle(index)
        self._eintraege[i:i] = [str(e) for e in elements]
        self._wv += 1
        self._neu()

    def delete(self, first, last=None):
        a = self._stelle(first)
        del self._eintraege[a:a + 1 if last is None else self._stelle(last) + 1]
        self._wahl = ()
        self._wv += 1
        self._neu()

    def get(self, first, last=None):
        if last is None:
            return self._eintraege[self._stelle(first)]
        return tuple(self._eintraege[self._stelle(first):self._stelle(last) + 1])

    def curselection(self):
        return self._wahl

    def size(self):
        return len(self._eintraege)


class Canvas(Widget):
    _typ = "canvas"

    def __init__(self, master=None, cnf=None, **o):
        self._teile: dict = {}
        super().__init__(master, cnf, **o)

    def _wert(self):
        return list(self._teile.values())

    def _anlegen(self, art, koordinaten, optionen):
        punkte = []
        for k in koordinaten:
            punkte += k if isinstance(k, (list, tuple)) else [k]
        if punkte and isinstance(punkte[0], (list, tuple)):
            punkte = [z for p in punkte for z in p]
        nummer = next(_nummern)
        self._teile[nummer] = {"nr": nummer, "art": art, "punkte": punkte, "opt": self._sauber(optionen)}
        self._neu()
        return nummer

    @staticmethod
    def _sauber(optionen):
        return {k: v._url if isinstance(v, PhotoImage) else v for k, v in optionen.items()} | (
            {"masse": optionen["image"]._groesse} if isinstance(optionen.get("image"), PhotoImage) else {}
        )

    def create_line(self, *k, **o):
        return self._anlegen("line", k, o)

    def create_rectangle(self, *k, **o):
        return self._anlegen("rectangle", k, o)

    def create_oval(self, *k, **o):
        return self._anlegen("oval", k, o)

    def create_polygon(self, *k, **o):
        return self._anlegen("polygon", k, o)

    def create_arc(self, *k, **o):
        return self._anlegen("arc", k, o)

    def create_text(self, *k, **o):
        return self._anlegen("text", k, o)

    def create_image(self, *k, **o):
        return self._anlegen("image", k, o)

    def _finden(self, was):
        if was == ALL:
            return list(self._teile)
        if was in self._teile:
            return [was]
        return [n for n, t in self._teile.items() if was in (
            t["opt"].get("tags", ()) if isinstance(t["opt"].get("tags"), (tuple, list)) else str(t["opt"].get("tags", "")).split()
        )]

    def delete(self, *was):
        for w in was:
            for nummer in self._finden(w):
                del self._teile[nummer]
        self._neu()

    def move(self, was, dx, dy):
        for nummer in self._finden(was):
            punkte = self._teile[nummer]["punkte"]
            self._teile[nummer]["punkte"] = [p + (dy if i % 2 else dx) for i, p in enumerate(punkte)]
        self._neu()

    def coords(self, was, *neu):
        nummern = self._finden(was)
        if not nummern:
            return []
        if neu:
            self._teile[nummern[0]]["punkte"] = list(neu[0]) if isinstance(neu[0], (list, tuple)) else list(neu)
            self._neu()
        return self._teile[nummern[0]]["punkte"]

    def itemconfigure(self, was, **o):
        for nummer in self._finden(was):
            self._teile[nummer]["opt"].update(self._sauber(o))
        self._neu()

    itemconfig = itemconfigure

    def find_withtag(self, was):
        return tuple(self._finden(was))

    find_all = lambda self: tuple(self._teile)  # noqa: E731


def mainloop(n=0):
    if _standard is not None:
        _standard.mainloop()


def __getattr__(name):
    if name in ("messagebox", "filedialog", "colorchooser", "simpledialog", "ttk", "font"):
        import importlib

        return importlib.import_module(f"tkinter.{name}")
    if name[:1].isupper():
        raise AttributeError(f"tkinter.{name} ist in dieser Browser-Fassung von tkinter nicht enthalten.")
    raise AttributeError(f"module 'tkinter' has no attribute '{name}'")


def __dir__():
    return [n for n in globals() if not n.startswith("_")]
