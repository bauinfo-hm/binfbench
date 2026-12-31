"""pip install mit verständlichen Hinweisen."""

import re
import sys

EINGEBAUT = {"tkinter", "tk", "sqlite3", "pip", "jupyter", "jupyterlab", "notebook", "ipykernel"}
IGNORIEREN = {"-q", "-qq", "--quiet", "-U", "--upgrade", "--user", "--no-cache-dir", "-y"}

_RECHNEN = "Für neuronale Netze gibt es hier sklearn.neural_network (MLPClassifier, MLPRegressor)."
_SERVER = "Dieses Paket startet einen Webserver, und den gibt es im Browser nicht. Bedienoberflächen baust du mit ipywidgets, Diagramme mit plotly."
_DATENBANK = "Eine Datenbank im Netz ist aus dem Browser nicht erreichbar. Nimm sqlite3, das ist schon dabei."
_FENSTER = "Eigene Fenster gibt es im Browser nicht. Nimm ipywidgets oder tkinter, das unter der Zelle angezeigt wird."
_DREID = "Drehbare 3D-Ansichten zeichnest du mit plotly.graph_objects (Scatter3d, Mesh3d)."
# Neuere Fassungen brauchen Teile, die es im Browser nicht gibt.
PASSEND = {"reportlab": "reportlab==4.2.5", "gymnasium": "gymnasium==0.29.1"}
STATT = {
    **dict.fromkeys(["torch", "torchvision", "tensorflow", "keras", "jax", "transformers"], _RECHNEN),
    **dict.fromkeys(["dash", "streamlit", "flask", "django", "gradio", "fastapi", "uvicorn"], _SERVER),
    **dict.fromkeys(["psycopg2", "psycopg2-binary", "mysqlclient", "pyodbc", "mysql-connector-python"], _DATENBANK),
    **dict.fromkeys(["pyqt5", "pyqt6", "pyside2", "pyside6", "pygame", "kivy", "wxpython"], _FENSTER),
    **dict.fromkeys(["vtk", "pyvista", "mayavi", "vedo"], _DREID),
    "pybullet": "Physiksimulationen mit 3D-Fenster laufen nur auf dem eigenen Rechner.",
    "polars": "Tabellen wertest du mit pandas aus, das ist schon dabei.",
    "duckdb": _DATENBANK.split(". ")[1],
    "onnxruntime": _RECHNEN,
    "selenium": "Webseiten liest du mit requests und BeautifulSoup, soweit die Seite das erlaubt.",
}


def _name(paket):
    return re.split(r"[\[<>=!~;@ ]", paket)[0].lower().replace("_", "-")


def _hinweis(paket, grund):
    zeilen = [f"„{paket}“ lässt sich hier nicht installieren. {grund}"]
    if _name(paket) in STATT:
        zeilen.append(STATT[_name(paket)])
    elif not grund.startswith("Entweder"):
        zeilen.append("Frag im Kurs nach einer Alternative, oder nutze das Paket in einer Python-Installation auf deinem Rechner.")
    print("\n".join(zeilen))


async def installieren(argumente):
    """Gibt True zurück, wenn alles installiert ist."""
    import micropip
    import piplite

    alles_da = True
    pakete, worte = [], iter(argumente)
    for wort in worte:
        if wort in ("-r", "--requirement"):
            with open(next(worte), encoding="utf-8") as datei:
                pakete += [z.split("#")[0].strip() for z in datei if z.split("#")[0].strip()]
        elif wort not in IGNORIEREN:
            pakete.append(wort.strip("'\""))
    for paket in pakete:
        name = _name(paket)
        if name in EINGEBAUT:
            print(f"„{paket}“ ist schon dabei.")
            continue
        try:
            await piplite.install([PASSEND.get(paket.lower(), paket)])
        except Exception as fehler:
            alles_da = False
            text = str(fehler)
            # Feste Versionen gibt es für den Browser oft nicht. Dann hilft die mitgelieferte.
            if name in STATT:
                _hinweis(paket, "Es gibt keine Fassung für den Browser.")
            elif re.search(r"[=<>~]", paket) and await _ohne_version(piplite, name):
                alles_da = True
                print(f"„{paket}“ gibt es nicht für den Browser. Installiert ist jetzt {name} {micropip.list()[name].version}."
                      if name in micropip.list() else f"„{paket}“ gibt es nicht für den Browser, {name} ist in einer anderen Version da.")
            elif "pure Python 3 wheel" in text:
                fehlt = re.search(r"wheel for '([^']+)'", text)
                teil = _name(fehlt[1]) if fehlt else name
                _hinweis(paket, "Es enthält Teile, die nur auf einem normalen Betriebssystem laufen."
                         if teil == name else f"Es braucht „{teil}“, und davon gibt es keine Fassung für den Browser.")
            elif "metadata" in text or "404" in text or "not found" in text.lower():
                _hinweis(paket, "Ein Paket mit diesem Namen habe ich nicht gefunden. Ist der Name richtig geschrieben?")
            else:
                _hinweis(paket, "Entweder fehlt gerade die Internetverbindung, oder das Paket passt nicht zu dieser Umgebung.")
                print(f"({type(fehler).__name__}: {text.strip().splitlines()[0][:200] if text.strip() else ''})", file=sys.stdout)
    return alles_da


async def _ohne_version(piplite, name):
    try:
        await piplite.install([name])
        return True
    except Exception:
        return False
