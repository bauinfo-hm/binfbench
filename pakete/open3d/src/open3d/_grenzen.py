"""Verständliche Meldungen für alles, was der Nachbau nicht kann."""

import difflib


class NichtImBrowser(AttributeError):
    """Dieser Open3D-Befehl fehlt in der Browser-Fassung."""


def fehlt(wo, name, vorhanden):
    text = f"„{wo}.{name}“ gibt es in der Browser-Fassung von Open3D nicht."
    aehnlich = difflib.get_close_matches(name, [v for v in vorhanden if not v.startswith("_")], 1, 0.75)
    if aehnlich:
        text += f" Meintest du „{aehnlich[0]}“?"
    return NichtImBrowser(text + " Was es gibt, zeigt o3d.hilfe().")


def modul_grenze(modul, namen):
    """Liefert das __getattr__ eines Moduls."""

    def __getattr__(name):
        if name.startswith("__"):
            raise AttributeError(name)
        raise fehlt(modul, name, namen)

    return __getattr__


class _Meta(type):
    def __getattr__(cls, name):
        if name.startswith("_"):
            raise AttributeError(name)
        raise fehlt(cls.__name__, name, dir(cls))


class Begrenzt(metaclass=_Meta):
    """Basisklasse: unbekannte Methoden und Eigenschaften melden sich verständlich."""

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        raise fehlt(type(self).__name__, name, dir(type(self)))

    def __setattr__(self, name, wert):
        if not name.startswith("_") and not hasattr(type(self), name) and name not in self.__dict__:
            raise fehlt(type(self).__name__, name, dir(type(self)))
        object.__setattr__(self, name, wert)
