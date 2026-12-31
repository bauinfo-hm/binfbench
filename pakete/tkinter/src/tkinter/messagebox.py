"""Hinweisfenster. Rückfragen, die auf eine Antwort warten, sind im Browser nicht möglich."""

import tkinter


def _hinweis(art, title, message):
    if tkinter._standard is not None and tkinter._standard._ansicht is not None:
        tkinter._standard._melden("hinweis", stufe=art, titel=str(title or ""), text=str(message or ""))
    else:
        print(f"{title}: {message}")
    return "ok"


def showinfo(title=None, message=None, **_):
    return _hinweis("info", title, message)


def showwarning(title=None, message=None, **_):
    return _hinweis("warnung", title, message)


def showerror(title=None, message=None, **_):
    return _hinweis("fehler", title, message)


def _frage(*_, **__):
    tkinter._nicht_dabei("Eine Rückfrage mit messagebox", "Nimm dafür zwei Knöpfe in deinem Fenster.")


askyesno = askokcancel = askquestion = askretrycancel = askyesnocancel = _frage
