"""Läuft beim Start jedes Kernels (PYTHONSTARTUP in jupyter-lite.json)."""


def _einrichten():
    import builtins
    import functools
    import importlib.abc
    import importlib.util
    import io
    import re
    import sys

    from IPython import get_ipython

    # 1. Windows-Pfade: aus "..\data\a.csv" wird "../data/a.csv"
    def pfad(wert):
        return wert.replace("\\", "/") if isinstance(wert, str) else wert

    def erstes_argument(funktion):
        @functools.wraps(funktion)
        def huelle(datei, *args, **kwargs):
            return funktion(pfad(datei), *args, **kwargs)

        return huelle

    builtins.open = io.open = erstes_argument(io.open)

    # 2. Einzelne Bibliotheken nach dem Import anpassen
    def ifcopenshell(modul):
        modul.open = erstes_argument(modul.open)

    def imagetk(modul):
        import tkinter

        modul.PhotoImage = tkinter.PhotoImage

    anpassen = {"ifcopenshell": ifcopenshell, "PIL.ImageTk": imagetk}

    class Finder(importlib.abc.MetaPathFinder):
        def find_spec(self, name, path, target=None):
            if name not in anpassen:
                return None
            sys.meta_path.remove(self)
            try:
                spec = importlib.util.find_spec(name)
            finally:
                sys.meta_path.insert(0, self)
            if spec and spec.loader:
                ausfuehren = spec.loader.exec_module

                def exec_module(modul):
                    ausfuehren(modul)
                    anpassen[name](modul)

                spec.loader.exec_module = exec_module
            return spec

    sys.meta_path.insert(0, Finder())

    # 3. "pip install x" und "!pip install x" wie "%pip install x" behandeln
    eingebaut = {"tkinter", "tk", "sqlite3"}

    async def pip_zeilen(zeilen):
        neu = []
        for zeile in zeilen:
            treffer = re.match(r"^(\s*)[!%]?\s*(?:python3?\s+-m\s+)?pip3?\s+(install|list)\b(.*)$", zeile.rstrip("\n"))
            if treffer:
                einzug, was, rest = treffer.groups()
                worte = [w for w in rest.split() if w not in eingebaut and w not in ("-q", "-U", "--upgrade", "--quiet")]
                if was == "install" and not [w for w in worte if not w.startswith("-")]:
                    zeile = f"{einzug}print('Ist hier schon dabei.')\n"
                else:
                    zeile = f"{einzug}%pip {was} {' '.join(worte)}\n"
            elif re.match(r"^\s*%load_ext\s+sql\s*$", zeile):
                neu.append("%pip install ipython-sql\n")
            neu.append(zeile)
        return neu

    kernel = get_ipython().kernel
    kernel.lite_transform_manager.line_transforms.insert(0, pip_zeilen)

    # 4. Variablenliste und Debugger
    from binf import werkbank

    werkbank.einrichten(get_ipython())


_einrichten()
del _einrichten
