"""Der virtuelle Rover des Robotik-Workshops.

    from raspbot import fahren, testen, abgabe, strecke_zeigen

Der Simulator selbst steht unverändert in raspbot_sim.py. Hier liegt, was ihn im Notebook bequem macht:
Aufzeichnung der Fahrt für das Fenster „Parcours“, verständliche Meldungen und die Datei für die Abgabe.
"""

from .abgabe import abgabe, bewerten
from .fahrt import fahren, strecke_zeigen, testen

__all__ = ["abgabe", "bewerten", "fahren", "strecke_zeigen", "testen"]
