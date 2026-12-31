import tkinter


def _eingabe(*_, **__):
    tkinter._nicht_dabei("Der Eingabedialog", "Nimm dafür ein Entry-Feld oder input() außerhalb des Fensters.")


askstring = askinteger = askfloat = _eingabe
