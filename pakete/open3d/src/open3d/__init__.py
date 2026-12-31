"""Nachbau der gängigen Open3D-Befehle für den Browser.

Das originale Open3D ist in C++ geschrieben und läuft nicht im Browser. Dieses
Paket bildet die Befehle nach, die in der Lehre üblich sind, mit denselben Namen
und Ergebnissen. Alles andere meldet sich mit einer klaren Fehlermeldung.
"""

from . import geometry, io, pipelines, utility, visualization
from ._grenzen import modul_grenze

__version__ = "0.20.0+browser"


def hilfe():
    """Zeigt, welche Befehle es in der Browser-Fassung gibt."""
    print("Open3D im Browser: Diese Befehle gibt es.\n")
    bereiche = {
        "o3d.io": io, "o3d.geometry": geometry, "o3d.visualization": visualization,
        "o3d.pipelines.registration": pipelines.registration, "o3d.utility": utility,
    }
    for titel, modul in bereiche.items():
        print(titel)
        for name in modul.__all__:
            ding = getattr(modul, name)
            teile = [n for n in dir(ding) if not n.startswith("_")] if isinstance(ding, type) else []
            if teile and modul in (geometry, visualization):
                print(f"  {name}: {', '.join(teile)}")
            else:
                print(f"  {name}")
        print()


__getattr__ = modul_grenze("open3d", ["geometry", "io", "pipelines", "utility", "visualization", "hilfe"])

print("Open3D im Browser: ein Nachbau mit den gängigen Befehlen. Was es gibt, zeigt o3d.hilfe().")
