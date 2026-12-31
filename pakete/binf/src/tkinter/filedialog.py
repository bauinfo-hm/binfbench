import tkinter


def _datei(*_, **__):
    tkinter._nicht_dabei("Die Dateiauswahl", "Zieh die Datei links in die Dateiliste und schreib ihren Namen in den Code oder in ein Entry-Feld.")


askopenfilename = asksaveasfilename = askopenfile = asksaveasfile = askdirectory = askopenfilenames = _datei
