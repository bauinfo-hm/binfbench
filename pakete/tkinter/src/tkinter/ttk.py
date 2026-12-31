"""Die ttk-Elemente, die es auch im Browser gibt."""

import tkinter
from tkinter import Button, Checkbutton, Entry, Frame, Label, Radiobutton, Scale, Spinbox  # noqa: F401
from tkinter import LabelFrame as Labelframe  # noqa: F401
from tkinter import LabelFrame  # noqa: F401


class Combobox(Entry):
    _typ = "combobox"

    def set(self, value):
        self._aendern(str(value))

    def current(self, newindex=None):
        werte = [str(w) for w in self._opt.get("values", ())]
        if newindex is None:
            return werte.index(self.get()) if self.get() in werte else -1
        self._aendern(werte[newindex])


class Progressbar(tkinter.Widget):
    _typ = "progress"

    def _wert(self):
        variable = self._opt.get("variable")
        return variable.get() if variable is not None else self._opt.get("value", 0)

    def step(self, amount=1.0):
        self.configure(value=self._wert() + amount)


class Separator(tkinter.Widget):
    _typ = "separator"


class Style:
    """Aussehen lässt sich hier nicht über Styles ändern. Aufrufe bewirken nichts."""

    def __init__(self, master=None):
        pass

    def configure(self, *args, **kwargs):
        pass

    map = theme_use = configure
