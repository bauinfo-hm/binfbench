"""Läuft beim Start jedes Kernels (PYTHONSTARTUP in jupyter-lite.json)."""


def _einrichten():
    import builtins
    import functools
    import importlib
    import importlib.abc
    import importlib.util
    import io
    import re
    import sys

    from IPython import get_ipython
    from IPython.core import interactiveshell

    # 1. Windows-Pfade: aus "..\data\a.csv" wird "../data/a.csv"
    def pfad(wert):
        return wert.replace("\\", "/") if isinstance(wert, str) else wert

    def erstes_argument(funktion):
        @functools.wraps(funktion)
        def huelle(datei, *args, **kwargs):
            return funktion(pfad(datei), *args, **kwargs)

        return huelle

    builtins.open = io.open = interactiveshell.io_open = erstes_argument(io.open)

    # 2. Einzelne Bibliotheken nach dem Import anpassen
    def ifcopenshell(modul):
        modul.open = erstes_argument(modul.open)
        # Notebooks nutzen ifcopenshell.util.element oft ohne eigenen Import.
        importlib.import_module("ifcopenshell.util.element")

    def imagetk(modul):
        import tkinter

        modul.PhotoImage = tkinter.PhotoImage

    def urllib_request(modul):
        """Webadressen über den Browser laden, zum Beispiel pd.read_csv("https://...")."""
        from email.message import Message

        import js

        class Browser(modul.HTTPHandler):
            handler_order = 100

            def http_open(self, anfrage):
                url = anfrage.full_url
                if url.startswith("http:") and js.location.protocol == "https:":
                    url = "https:" + url[5:]
                xhr = js.XMLHttpRequest.new()
                xhr.open(anfrage.get_method(), url, False)
                xhr.responseType = "arraybuffer"
                for name, wert in anfrage.header_items():
                    if name.lower() not in ("host", "user-agent", "connection", "accept-encoding", "content-length"):
                        xhr.setRequestHeader(name, wert)
                daten = anfrage.data
                if daten is not None and not isinstance(daten, (bytes, bytearray)):
                    daten = daten.read() if hasattr(daten, "read") else b"".join(daten)
                try:
                    xhr.send(None if daten is None else js.Uint8Array.new(daten))
                except Exception:
                    raise modul.URLError(
                        f"{url} lässt sich nicht laden. Entweder fehlt die Internetverbindung, oder diese Seite "
                        "erlaubt keinen Zugriff aus dem Browser. Lade die Datei dann selbst herunter und zieh sie "
                        "links in die Dateiliste."
                    ) from None
                kopf = Message()
                for zeile in xhr.getAllResponseHeaders().splitlines():
                    name, _, wert = zeile.partition(": ")
                    # Der Browser hat den Inhalt schon entpackt.
                    if name.lower() not in ("content-encoding", "content-length"):
                        kopf[name] = wert
                antwort = modul.addinfourl(io.BytesIO(xhr.response.to_bytes()), kopf, url, xhr.status)
                antwort.msg = xhr.statusText or str(xhr.status)
                return antwort

            https_open = http_open

        modul.install_opener(modul.build_opener(Browser))
        if not hasattr(modul, "HTTPSHandler"):
            modul.HTTPSHandler = Browser

    def webbrowser(modul):
        def oeffnen(url, new=0, autoraise=True):
            import html
            import os
            from urllib.parse import unquote

            from IPython.display import HTML, display

            url = str(url)
            pfad = unquote(url.removeprefix("file://"))
            if re.match(r"https?://", url):
                adresse = html.escape(url)
                display(HTML(f'<a href="{adresse}" target="_blank" rel="noopener">{adresse} öffnen</a>'))
            elif os.path.isfile(pfad):
                # Der Browser kommt an die Dateien im Notebook nicht heran, deshalb erscheint die Seite in der Ausgabe.
                with open(pfad, encoding="utf-8") as datei:
                    inhalt = html.escape(datei.read())
                display(HTML(
                    f'<iframe srcdoc="{inhalt}" sandbox="allow-scripts allow-popups" '
                    'style="width:100%;height:620px;border:0;background:#fff"></iframe>'
                ))
            else:
                return False
            return True

        modul.open = oeffnen
        modul.open_new = modul.open_new_tab = oeffnen

    anpassen = {"webbrowser": webbrowser, "ifcopenshell": ifcopenshell, "PIL.ImageTk": imagetk, "urllib.request": urllib_request}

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

    # 3. "pip install x", "!pip install x" und "%pip install x" gleich behandeln
    async def pip_zeilen(zeilen):
        neu = []
        for zeile in zeilen:
            treffer = re.match(r"^(\s*)[!%]?\s*(?:python3?\s+-m\s+)?pip3?\s+(install|list)\b(.*)$", zeile.rstrip("\n"))
            if treffer and treffer[2] == "install":
                worte = treffer[3].split("#")[0].split()
                zeile = f"{treffer[1]}_pip_ = await __import__('binf.paket').paket.installieren({worte!r})\n"
            elif treffer:
                zeile = f"{treffer[1]}%pip list\n"
            elif re.match(r"^\s*%load_ext\s+sql\s*$", zeile):
                neu.append("_pip_ = await __import__('binf.paket').paket.installieren(['ipython-sql'])\n")
            neu.append(zeile)
        return neu

    if "urllib.request" in sys.modules:
        urllib_request(sys.modules["urllib.request"])

    if "webbrowser" in sys.modules:
        webbrowser(sys.modules["webbrowser"])

    from binf import prozess

    prozess.einrichten(get_ipython())

    kernel = get_ipython().kernel
    kernel.lite_transform_manager.line_transforms.insert(0, pip_zeilen)
    from binf.laden import eigene_module

    kernel.lite_transform_manager.line_transforms.insert(0, eigene_module)

    # 4. Variablenliste und Debugger
    from binf import werkbank

    werkbank.einrichten(get_ipython())

    # 5. Datenbankdateien
    from binf import datenbank

    datenbank.einrichten()


_einrichten()
del _einrichten
