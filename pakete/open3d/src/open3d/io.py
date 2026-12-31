"""Punktwolken und Netze lesen und schreiben wie in open3d.io."""

import os
import re
import struct

import numpy as np

from ._grenzen import modul_grenze
from .geometry import PointCloud, TriangleMesh
from .utility import Vector3dVector, Vector3iVector

__all__ = ["read_point_cloud", "write_point_cloud", "read_triangle_mesh", "write_triangle_mesh"]

WOLKEN = ("ply", "pcd", "xyz", "xyzn", "xyzrgb", "pts")
NETZE = ("ply", "stl", "obj")
LAS = """{endung}-Dateien liest auch das originale Open3D nicht selbst. Nimm dafür laspy:

import laspy
las = laspy.read("{name}")
pcd = o3d.geometry.PointCloud()
pcd.points = o3d.utility.Vector3dVector(las.xyz)"""
LAZ = "\n\nHinweis: Gepackte .laz-Dateien kann laspy im Browser nicht öffnen. Wandle sie vorher in .las um."


# ---- Gemeinsames -------------------------------------------------------------
def _endung(datei, format, erlaubt, was):
    name = os.fspath(datei)
    endung = os.path.splitext(name)[1].lower().lstrip(".") if format == "auto" else format.lower()
    if endung in ("las", "laz"):
        raise ValueError(LAS.format(endung=endung.upper(), name=name) + (LAZ if endung == "laz" else ""))
    if endung not in erlaubt:
        raise ValueError(f"{was} im Format „{endung}“ kann die Browser-Fassung nicht verarbeiten. "
                         f"Möglich sind: {', '.join(erlaubt)}.")
    return name, endung


def _lesen(name):
    try:
        with open(name, "rb") as datei:
            return datei.read()
    except FileNotFoundError:
        raise FileNotFoundError(f"Die Datei „{name}“ gibt es nicht. Liegt sie links in der Dateiliste, "
                                "und stimmt der Ordner?") from None


def _tabelle(text, spalten=None, ueberspringen=0):
    zeilen = text.decode("utf-8", "replace").splitlines()[ueberspringen:]
    try:
        return np.loadtxt(zeilen, ndmin=2, usecols=spalten) if zeilen else np.empty((0, len(spalten or ()) or 3))
    except (ValueError, IndexError) as fehler:
        raise ValueError("In der Datei stehen Zeilen, die keine passenden Zahlenreihen sind. "
                         f"Python meldet: {fehler}") from None


def _wolke(punkte, farben=None, normalen=None):
    neu = PointCloud(Vector3dVector(punkte))
    if farben is not None:
        neu.colors = Vector3dVector(farben)
    if normalen is not None:
        neu.normals = Vector3dVector(normalen)
    return neu


def _bytefarben(farben):
    return np.clip(np.round(np.asarray(farben) * 255), 0, 255).astype(np.uint8)


# ---- PLY ---------------------------------------------------------------------
_PLY = {"char": "i1", "int8": "i1", "uchar": "u1", "uint8": "u1", "short": "i2", "int16": "i2", "ushort": "u2",
        "uint16": "u2", "int": "i4", "int32": "i4", "uint": "u4", "uint32": "u4", "float": "f4", "float32": "f4",
        "double": "f8", "float64": "f8"}


def _ply_lesen(daten):
    ende = re.search(rb"end_header\r?\n", daten)
    if not daten.startswith(b"ply") or not ende:
        raise ValueError("Das ist keine gültige PLY-Datei.")
    form, elemente = "ascii", []
    for zeile in daten[:ende.start()].decode("latin-1").splitlines():
        w = zeile.split()
        if not w:
            continue
        if w[0] == "format":
            form = w[1]
        elif w[0] == "element":
            elemente.append((w[1], int(w[2]), []))
        elif w[0] == "property":
            elemente[-1][2].append((w[-1], w[2:4] if w[1] == "list" else w[1]))
    ordnung = ">" if form == "binary_big_endian" else "<"
    stelle, ergebnis = ende.end(), {}
    zeilen = daten[stelle:].decode("latin-1").splitlines() if form == "ascii" else None
    zeile = 0
    for name, anzahl, felder in elemente:
        hat_liste = any(isinstance(art, list) for _, art in felder)
        if form == "ascii":
            teil, zeile = zeilen[zeile:zeile + anzahl], zeile + anzahl
            if hat_liste:
                if len(felder) == 1:
                    ergebnis[name] = [np.array(z.split()[1:], dtype=int) for z in teil]
            elif anzahl:
                werte = np.loadtxt(teil, ndmin=2)
                ergebnis[name] = {f: (werte[:, i], art) for i, (f, art) in enumerate(felder)}
        elif not hat_liste:
            typ = np.dtype([(f, ordnung + _PLY[art]) for f, art in felder])
            werte = np.frombuffer(daten, typ, anzahl, stelle)
            stelle += anzahl * typ.itemsize
            ergebnis[name] = {f: (werte[f], art) for f, art in felder}
        else:
            stelle, ergebnis[name] = _ply_listen(daten, stelle, anzahl, felder, ordnung)
    return ergebnis


def _ply_listen(daten, stelle, anzahl, felder, ordnung):
    """Flächen lesen: erst der schnelle Weg für lauter Dreiecke, sonst Zeile für Zeile."""
    typ = np.dtype([t for f, art in felder for t in (
        [(f + "#", ordnung + _PLY[art[0]]), (f, ordnung + _PLY[art[1]], (3,))] if isinstance(art, list)
        else [(f, ordnung + _PLY[art])])])
    ecken = next(f for f, art in felder if isinstance(art, list))
    if len(daten) - stelle >= anzahl * typ.itemsize:
        werte = np.frombuffer(daten, typ, anzahl, stelle)
        if all((werte[f + "#"] == 3).all() for f, art in felder if isinstance(art, list)):
            return stelle + anzahl * typ.itemsize, list(werte[ecken].astype(int))
    flaechen = []
    for _ in range(anzahl):
        for f, art in felder:
            if isinstance(art, list):
                zahl = np.dtype(ordnung + _PLY[art[0]])
                n = int(np.frombuffer(daten, zahl, 1, stelle)[0])
                stelle += zahl.itemsize
                wert = np.dtype(ordnung + _PLY[art[1]])
                if f == ecken:
                    flaechen.append(np.frombuffer(daten, wert, n, stelle).astype(int))
                stelle += n * wert.itemsize
            else:
                stelle += np.dtype(_PLY[art]).itemsize
    return stelle, flaechen


def _spalten(felder, namen, farbe=False):
    if not felder or not all(n in felder for n in namen):
        return None
    werte = np.column_stack([felder[n][0] for n in namen]).astype(float)
    if farbe and felder[namen[0]][1] not in ("float", "float32", "double", "float64"):
        werte /= np.iinfo(_PLY[felder[namen[0]][1]]).max
    return werte


def _ply_ecken(daten):
    alles = _ply_lesen(daten)
    ecken = alles.get("vertex")
    punkte = _spalten(ecken, "xyz")
    if punkte is None:
        punkte = np.empty((0, 3))
    return alles, punkte, _spalten(ecken, ("red", "green", "blue"), True), _spalten(ecken, ("nx", "ny", "nz"))


def _ply_schreiben(name, punkte, farben, normalen, dreiecke, text):
    felder = [(a, "<f8", "double") for a in "xyz"]
    teile = [np.asarray(punkte)]
    if normalen is not None:
        felder += [(a, "<f8", "double") for a in ("nx", "ny", "nz")]
        teile.append(np.asarray(normalen))
    if farben is not None:
        felder += [(a, "u1", "uchar") for a in ("red", "green", "blue")]
        teile.append(_bytefarben(farben))
    kopf = ["ply", f"format {'ascii' if text else 'binary_little_endian'} 1.0", "comment Created by Open3D im Browser",
            f"element vertex {len(punkte)}", *(f"property {art} {f}" for f, _, art in felder)]
    if dreiecke is not None:
        kopf += [f"element face {len(dreiecke)}", "property list uchar uint vertex_indices"]
    werte = np.empty(len(punkte), [(f, t) for f, t, _ in felder])
    for i, spalte in enumerate(s for teil in teile for s in teil.T):
        werte[felder[i][0]] = spalte
    with open(name, "wb") as datei:
        datei.write(("\n".join(kopf) + "\nend_header\n").encode())
        if text:
            np.savetxt(datei, werte, fmt=" ".join("%.10g" if t == "<f8" else "%d" for _, t, _ in felder))
        else:
            datei.write(werte.tobytes())
        if dreiecke is not None:
            d = np.asarray(dreiecke)
            if text:
                np.savetxt(datei, np.column_stack([np.full(len(d), 3), d]), fmt="%d")
            else:
                f = np.empty(len(d), [("n", "u1"), ("d", "<u4", (3,))])
                f["n"], f["d"] = 3, d
                datei.write(f.tobytes())


# ---- PCD ---------------------------------------------------------------------
def _lzf(daten, laenge):
    """Entpackt die LZF-Kompression aus binary_compressed."""
    aus, i, n = bytearray(), 0, len(daten)
    while i < n:
        kopf = daten[i]
        i += 1
        if kopf < 32:
            aus += daten[i:i + kopf + 1]
            i += kopf + 1
            continue
        lang = kopf >> 5
        if lang == 7:
            lang += daten[i]
            i += 1
        start = len(aus) - ((kopf & 31) << 8) - daten[i] - 1
        i += 1
        lang += 2
        stueck = aus[start:start + lang]
        aus += (stueck * (lang // len(stueck) + 1))[:lang]
    if len(aus) != laenge:
        raise ValueError("Die gepackten Daten der PCD-Datei sind beschädigt.")
    return bytes(aus)


def _pcd_lesen(daten):
    ende = re.search(rb"DATA[ \t]+(\w+)[ \t]*\r?\n", daten)
    if not ende:
        raise ValueError("Das ist keine gültige PCD-Datei.")
    kopf = {w[0].upper(): w[1:] for w in (z.split() for z in daten[:ende.start()].decode("latin-1").splitlines())
            if w and not w[0].startswith("#")}
    felder, anzahl = kopf["FIELDS"], int(kopf["POINTS"][0]) if "POINTS" in kopf else (
        int(kopf["WIDTH"][0]) * int(kopf["HEIGHT"][0]))
    mal = [int(c) for c in kopf.get("COUNT", ["1"] * len(felder))]
    arten = [np.dtype("<" + {"F": "f", "I": "i", "U": "u"}[t] + s) for t, s in zip(kopf["TYPE"], kopf["SIZE"])]
    # Füllfelder heißen oft alle "_", deshalb bekommt jedes Feld eine Nummer.
    typ = np.dtype([(f"{i}", a, (m,)) for i, (a, m) in enumerate(zip(arten, mal))])
    form, rest = ende.group(1).decode().lower(), daten[ende.end():]
    spalten = {}
    if form == "ascii":
        # Als Text einlesen, damit gepackte Farben alle Stellen behalten.
        zeilen = [z.split() for z in rest.decode("latin-1").splitlines()[:anzahl]]
        stelle = 0
        for f, art, m in zip(felder, arten, mal):
            spalten[f] = np.array([float(z[stelle]) if art.kind == "f" else int(float(z[stelle])) for z in zeilen]).astype(art)
            stelle += m
    elif form == "binary":
        werte = np.frombuffer(rest, typ, anzahl)
        spalten = {f: werte[f"{i}"][:, 0] for i, f in enumerate(felder)}
    elif form == "binary_compressed":
        gepackt, laenge = struct.unpack("<II", rest[:8])
        roh, stelle = _lzf(rest[8:8 + gepackt], laenge), 0
        for f, art, m in zip(felder, arten, mal):
            spalten[f] = np.frombuffer(roh, art, anzahl * m, stelle)[::m]
            stelle += anzahl * m * art.itemsize
    else:
        raise ValueError(f"PCD-Dateien der Art „{form}“ sind unbekannt.")
    farben = normalen = None
    schluessel = next((f for f in ("rgb", "rgba") if f in spalten), None)
    if schluessel:
        gepackt = np.ascontiguousarray(spalten[schluessel]).view("<u4")
        farben = np.column_stack([gepackt >> 16 & 255, gepackt >> 8 & 255, gepackt & 255]) / 255
    if "normal_x" in spalten:
        normalen = np.column_stack([spalten[f"normal_{a}"] for a in "xyz"])
    return _wolke(np.column_stack([spalten[a] for a in "xyz"]), farben, normalen)


def _pcd_schreiben(name, wolke, text):
    felder, teile = ["x", "y", "z"], [np.asarray(wolke.points)]
    if wolke.has_normals():
        felder += ["normal_x", "normal_y", "normal_z"]
        teile.append(np.asarray(wolke.normals))
    werte = np.column_stack(teile).astype("<f4")
    if wolke.has_colors():
        felder.append("rgb")
        f = _bytefarben(wolke.colors).astype("<u4")
        rgb = np.ascontiguousarray(f[:, 0] << 16 | f[:, 1] << 8 | f[:, 2])
        werte = np.column_stack([werte, rgb.view("<f4")])
    n, m = werte.shape
    kopf = (f"# .PCD v0.7 - Point Cloud Data file format\nVERSION 0.7\nFIELDS {' '.join(felder)}\n"
            f"SIZE{' 4' * m}\nTYPE{' F' * m}\nCOUNT{' 1' * m}\nWIDTH {n}\nHEIGHT 1\nVIEWPOINT 0 0 0 1 0 0 0\n"
            f"POINTS {n}\nDATA {'ascii' if text else 'binary'}\n")
    with open(name, "wb") as datei:
        datei.write(kopf.encode())
        if text:
            np.savetxt(datei, werte, fmt="%.10g")
        else:
            datei.write(np.ascontiguousarray(werte).tobytes())


# ---- Öffentliche Befehle -----------------------------------------------------
def read_point_cloud(filename, format="auto", remove_nan_points=False, remove_infinite_points=False, print_progress=False):
    """Liest eine Punktwolke aus PLY, PCD, XYZ, XYZN, XYZRGB oder PTS."""
    name, endung = _endung(filename, format, WOLKEN, "Punktwolken")
    daten = _lesen(name)
    if endung == "ply":
        _, punkte, farben, normalen = _ply_ecken(daten)
        wolke = _wolke(punkte, farben, normalen)
    elif endung == "pcd":
        wolke = _pcd_lesen(daten)
    elif endung == "pts":
        t = _tabelle(daten, None, 1)
        farben = t[:, -3:] / 255 if t.shape[1] in (6, 7) else None
        wolke = _wolke(t[:, :3], farben)
    elif endung == "xyz":
        wolke = _wolke(_tabelle(daten, (0, 1, 2)))
    else:
        t = _tabelle(daten, range(6))
        wolke = _wolke(t[:, :3], **{"normalen" if endung == "xyzn" else "farben": t[:, 3:]})
    if remove_nan_points or remove_infinite_points:
        wolke.remove_non_finite_points(remove_nan_points, remove_infinite_points)
    return wolke


def write_point_cloud(filename, pointcloud, format="auto", write_ascii=False, compressed=False, print_progress=False):
    """Schreibt eine Punktwolke. Das Format ergibt sich aus der Endung."""
    name, endung = _endung(filename, format, WOLKEN, "Punktwolken")
    p = np.asarray(pointcloud.points)
    farben = np.asarray(pointcloud.colors) if pointcloud.has_colors() else None
    normalen = np.asarray(pointcloud.normals) if pointcloud.has_normals() else None
    if endung == "ply":
        _ply_schreiben(name, p, farben, normalen, None, write_ascii)
    elif endung == "pcd":
        _pcd_schreiben(name, pointcloud, write_ascii)
    else:
        teile, kopf, fmt = [p], "", "%.10f"
        if endung == "xyzn":
            if normalen is None:
                raise ValueError("Für .xyzn braucht die Punktwolke Normalen. Rufe zuerst estimate_normals() auf.")
            teile.append(normalen)
        elif endung == "xyzrgb":
            if farben is None:
                raise ValueError("Für .xyzrgb braucht die Punktwolke Farben.")
            teile.append(farben)
        elif endung == "pts":
            kopf = str(len(p))
            if farben is not None:
                teile += [np.zeros((len(p), 1)), _bytefarben(farben)]
                fmt = "%.10f %.10f %.10f %d %d %d %d"
        np.savetxt(name, np.column_stack(teile), fmt=fmt, header=kopf, comments="")
    return True


def _netz(ecken, flaechen):
    # Vielecke als Fächer in Dreiecke teilen
    dreiecke = [[f[0], f[i], f[i + 1]] for f in flaechen for i in range(1, len(f) - 1)]
    return TriangleMesh(Vector3dVector(ecken), Vector3iVector(dreiecke))


def _stl_lesen(daten):
    anzahl = struct.unpack("<I", daten[80:84])[0] if len(daten) >= 84 else -1
    if len(daten) == 84 + 50 * anzahl:
        werte = np.frombuffer(daten, [("n", "<f4", 3), ("e", "<f4", (3, 3)), ("a", "<u2")], anzahl, 84)
        ecken, normalen = werte["e"].reshape(-1, 3).astype(float), werte["n"].astype(float)
    else:
        treffer = re.findall(rb"vertex\s+(\S+)\s+(\S+)\s+(\S+)", daten)
        if not treffer:
            raise ValueError("Das ist keine gültige STL-Datei.")
        ecken = np.array(treffer).astype(float)
        normalen = np.array(re.findall(rb"normal\s+(\S+)\s+(\S+)\s+(\S+)", daten)).astype(float)
    # Wie im Original: gleiche Ecken nur zusammenfassen, wenn auch die Richtung der Fläche gleich ist.
    beides = np.column_stack([ecken, np.repeat(normalen, 3, 0)])
    einmalig, nummer = np.unique(beides, axis=0, return_inverse=True)
    netz = TriangleMesh(Vector3dVector(einmalig[:, :3]), Vector3iVector(nummer.reshape(-1, 3)))
    netz.vertex_normals = Vector3dVector(einmalig[:, 3:])
    return netz


def read_triangle_mesh(filename, enable_post_processing=False, print_progress=False):
    """Liest ein Dreiecksnetz aus PLY, STL oder OBJ."""
    name, endung = _endung(filename, "auto", NETZE, "Netze")
    daten = _lesen(name)
    if endung == "stl":
        return _stl_lesen(daten)
    if endung == "ply":
        alles, ecken, farben, normalen = _ply_ecken(daten)
        netz = _netz(ecken, alles.get("face", []))
        if farben is not None:
            netz.vertex_colors = Vector3dVector(farben)
        if normalen is not None:
            netz.vertex_normals = Vector3dVector(normalen)
        return netz
    ecken, farben, flaechen = [], [], []
    for zeile in daten.decode("utf-8", "replace").splitlines():
        w = zeile.split()
        if w and w[0] == "v":
            ecken.append([float(x) for x in w[1:4]])
            if len(w) >= 7:
                farben.append([float(x) for x in w[4:7]])
        elif w and w[0] == "f":
            nummern = [int(x.split("/")[0]) for x in w[1:]]
            flaechen.append([n - 1 if n > 0 else len(ecken) + n for n in nummern])
    netz = _netz(ecken, flaechen)
    if ecken and len(farben) == len(ecken):
        netz.vertex_colors = Vector3dVector(farben)
    return netz


def write_triangle_mesh(filename, mesh, write_ascii=False, compressed=False, write_vertex_normals=True,
                        write_vertex_colors=True, write_triangle_uvs=True, print_progress=False):
    """Schreibt ein Dreiecksnetz als PLY, STL oder OBJ."""
    name, endung = _endung(filename, "auto", NETZE, "Netze")
    ecken, dreiecke = np.asarray(mesh.vertices), np.asarray(mesh.triangles)
    farben = np.asarray(mesh.vertex_colors) if write_vertex_colors and mesh.has_vertex_colors() else None
    normalen = np.asarray(mesh.vertex_normals) if write_vertex_normals and mesh.has_vertex_normals() else None
    if endung == "ply":
        _ply_schreiben(name, ecken, farben, normalen, dreiecke, write_ascii)
    elif endung == "obj":
        with open(name, "w", encoding="utf-8") as datei:
            np.savetxt(datei, ecken if farben is None else np.column_stack([ecken, farben]),
                       fmt="v" + " %.10g" * (3 if farben is None else 6))
            np.savetxt(datei, dreiecke + 1, fmt="f %d %d %d")
    else:
        if write_ascii:
            raise ValueError("STL schreibt die Browser-Fassung nur binär. Lass write_ascii weg.")
        f = np.zeros(len(dreiecke), [("n", "<f4", 3), ("e", "<f4", (3, 3)), ("a", "<u2")])
        k = mesh._kreuz()
        f["n"] = k / np.maximum(np.linalg.norm(k, axis=1, keepdims=True), 1e-300)
        f["e"] = ecken[dreiecke]
        with open(name, "wb") as datei:
            datei.write(b"Created by Open3D im Browser".ljust(80, b"\0") + struct.pack("<I", len(f)) + f.tobytes())
    return True


__getattr__ = modul_grenze("o3d.io", __all__)
