"""Drehbare 3D-Ansicht im Notebook statt eines eigenen Fensters."""

import pathlib

import anywidget
import numpy as np
import traitlets
from IPython.display import display

from ._grenzen import Begrenzt, modul_grenze
from .geometry import LineSet, PointCloud, TriangleMesh, _Quader

__all__ = ["draw_geometries", "draw", "Visualizer"]

HOECHSTENS = 3_000_000  # mehr Punkte zeichnet die Ansicht nicht auf einmal
# Farbverlauf für die Höhe, von tief nach hoch (viridis)
_VERLAUF = np.array([[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]], float)


class _Ansicht(anywidget.AnyWidget):
    _esm = pathlib.Path(__file__).with_name("ansicht.js").read_text("utf-8")
    szene = traitlets.Dict().tag(sync=True)
    daten = traitlets.Bytes(b"").tag(sync=True)

    def zeigen(self, geometrien, **einstellungen):
        szene, daten = _szene(geometrien, **einstellungen)
        with self.hold_sync():
            self.szene, self.daten = szene, daten


def _rgba(farben):
    farben = np.clip(np.nan_to_num(np.asarray(farben, float)), 0, 1)
    return np.column_stack([np.round(farben * 255), np.full(len(farben), 255)]).astype(np.uint8)


def _teile(geometrie, normalen, gitter):
    """Zerlegt eine Geometrie in (Art, Punkte, Farben oder None)."""
    if isinstance(geometrie, PointCloud):
        p = np.asarray(geometrie.points)
        farben = np.asarray(geometrie.colors) if geometrie.has_colors() else None
        n = np.asarray(geometrie.normals) if normalen and geometrie.has_normals() else None
        schritt = -(-len(p) // HOECHSTENS) or 1
        p, farben = p[::schritt], None if farben is None else farben[::schritt]
        gut = np.isfinite(p).all(1)
        yield "punkte", p[gut], None if farben is None else farben[gut]
        if n is not None and gut.any():
            n = n[::schritt][gut]
            p = p[gut]
            weg = 0.02 * np.linalg.norm(np.ptp(p, axis=0))
            yield "linien", np.stack([p, p + weg * n], 1).reshape(-1, 3), np.zeros((2 * len(p), 3))
    elif isinstance(geometrie, TriangleMesh):
        d = np.asarray(geometrie.triangles)
        ecken = np.asarray(geometrie.vertices)[d].reshape(-1, 3)
        if geometrie.has_vertex_colors():
            farben = np.asarray(geometrie.vertex_colors)[d].reshape(-1, 3)
        else:
            farben = np.full((len(ecken), 3), 0.72)
        yield "flaechen", ecken, farben
        if gitter:
            netz = LineSet.create_from_triangle_mesh(geometrie).paint_uniform_color([0, 0, 0])
            yield from _teile(netz, False, False)
    elif isinstance(geometrie, LineSet):
        ecken = np.asarray(geometrie.points)[np.asarray(geometrie.lines)].reshape(-1, 3)
        farben = np.repeat(geometrie.colors, 2, 0) if geometrie.has_colors() else np.zeros((len(ecken), 3))
        yield "linien", ecken, farben
    elif isinstance(geometrie, _Quader):
        yield from _teile(LineSet.create_from_axis_aligned_bounding_box(geometrie), False, False)
    elif isinstance(geometrie, np.ndarray):
        raise TypeError("Eine Zahlentabelle braucht erst eine Punktwolke: "
                        "o3d.geometry.PointCloud(o3d.utility.Vector3dVector(punkte))")
    else:
        raise TypeError(f"{type(geometrie).__name__} lässt sich nicht anzeigen.")


def _szene(geometrien, normalen=False, gitter=False, **rest):
    if not isinstance(geometrien, (list, tuple)):
        raise TypeError("draw_geometries braucht eine Liste. Schreib die eckigen Klammern dazu: draw_geometries([pcd])")
    teile = [t for g in geometrien for t in _teile(g, normalen, gitter) if len(t[1])]
    if not teile:
        raise ValueError("Es gibt nichts anzuzeigen: Alle Geometrien sind leer.")
    klein = np.min([p.min(0) for _, p, _ in teile], 0)
    gross = np.max([p.max(0) for _, p, _ in teile], 0)
    # Um die Mitte verschieben: Landeskoordinaten sind für die Grafikkarte sonst zu groß.
    mitte = (klein + gross) / 2
    ohne_farbe = [p[:, 2] for art, p, f in teile if f is None]
    hoehe = [float(min(z.min() for z in ohne_farbe)), float(max(z.max() for z in ohne_farbe))] if ohne_farbe else None
    puffer, liste, stelle = [], [], 0
    for art, p, farben in teile:
        if farben is None:
            t = (p[:, 2] - hoehe[0]) / ((hoehe[1] - hoehe[0]) or 1)
            farben = np.column_stack([np.interp(t, np.linspace(0, 1, 5), _VERLAUF[:, i]) for i in range(3)]) / 255
        roh = (p - mitte).astype("<f4").tobytes(), _rgba(farben).tobytes()
        liste.append({"art": art, "anzahl": len(p), "ort": stelle, "farbe": stelle + len(roh[0])})
        puffer += roh
        stelle += len(roh[0]) + len(roh[1])
    gesamt = sum(len(g.points) for g in geometrien if isinstance(g, PointCloud))
    szene = {"teile": liste, "mitte": mitte.tolist(), "groesse": (gross - klein).tolist(), "hoehe": hoehe,
             "gesamt": gesamt, **{k: v for k, v in rest.items() if v is not None}}
    return szene, b"".join(puffer)


def _richtung(wert):
    return None if wert is None else np.asarray(wert, float).ravel().tolist()


def draw_geometries(geometry_list, window_name="Open3D", width=None, height=None, left=50, top=50,
                    point_show_normal=False, mesh_show_wireframe=False, mesh_show_back_face=False,
                    lookat=None, up=None, front=None, zoom=None):
    """Zeigt Punktwolken, Netze und Linien direkt unter der Zelle. Mit der Maus drehen und zoomen."""
    ansicht = _Ansicht()
    ansicht.zeigen(geometry_list, normalen=point_show_normal, gitter=mesh_show_wireframe,
                   titel=None if window_name == "Open3D" else str(window_name), breite=width, hoch=height,
                   ziel=_richtung(lookat), oben=_richtung(up), vorn=_richtung(front), zoom=zoom)
    display(ansicht)


def draw(geometry=None, title="Open3D", width=None, height=None, **weitere):
    """Wie draw_geometries, nimmt aber auch eine einzelne Geometrie."""
    if weitere:
        raise TypeError(f"draw kennt im Browser diese Angaben nicht: {', '.join(weitere)}.")
    liste = list(geometry) if isinstance(geometry, (list, tuple)) else [geometry]
    if any(isinstance(g, dict) for g in liste):
        raise TypeError("draw nimmt im Browser nur Geometrien, keine Wörterbücher mit Namen und Material.")
    draw_geometries(liste, title, width, height)


class _Darstellung(Begrenzt):
    point_size, background_color, show_coordinate_frame = 5.0, None, False


class Visualizer(Begrenzt):
    """Die Ansicht Schritt für Schritt aufbauen und später aktualisieren."""

    def __init__(self):
        self._dinge, self._ansicht, self._fenster = [], None, {}
        self._darstellung = _Darstellung()

    def create_window(self, window_name="Open3D", width=None, height=None, left=50, top=50, visible=True):
        self._fenster = {"titel": None if window_name == "Open3D" else window_name, "breite": width, "hoch": height}
        return True

    def add_geometry(self, geometry, reset_bounding_box=True):
        self._dinge.append(geometry)
        return True

    def remove_geometry(self, geometry, reset_bounding_box=True):
        self._dinge = [d for d in self._dinge if d is not geometry]
        return True

    def clear_geometries(self):
        self._dinge = []
        return True

    def get_render_option(self):
        return self._darstellung

    def update_geometry(self, geometry=None):
        return True

    def update_renderer(self):
        if self._ansicht:
            self._zeichnen()

    def poll_events(self):
        if not self._ansicht:
            self.run()
        return True

    def _zeichnen(self):
        d, dinge = self._darstellung, list(self._dinge)
        if d.show_coordinate_frame and dinge:
            groesse = max(float(np.max(g.get_max_bound() - g.get_min_bound())) for g in dinge)
            dinge.append(TriangleMesh.create_coordinate_frame(0.2 * groesse))
        self._ansicht.zeigen(dinge, punkt=None if d.point_size == 5 else float(d.point_size),
                             grund=_richtung(d.background_color), **self._fenster)

    def run(self):
        self._ansicht = _Ansicht()
        self._zeichnen()
        display(self._ansicht)

    def destroy_window(self):
        self._ansicht = None


__getattr__ = modul_grenze("o3d.visualization", __all__)
