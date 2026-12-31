"""Vergleicht den Browser-Nachbau mit dem echten Open3D.

Aufruf in einer Umgebung mit open3d-cpu, scipy und anywidget:
    python tests/open3d/vergleich.py
Beide Fassungen rechnen dieselben Aufgaben in eigenen Prozessen, danach werden die Zahlen verglichen.
"""

import pickle
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

NACHBAU = Path(__file__).resolve().parents[2] / "pakete" / "open3d" / "src"


def raum(n=4000):
    z = np.random.default_rng(1)
    boden = np.column_stack([z.uniform(0, 6, n), z.uniform(0, 4, n), z.normal(0, 0.01, n)])
    wand = np.column_stack([z.uniform(0, 6, n // 2), z.normal(4, 0.01, n // 2), z.uniform(0, 2.8, n // 2)])
    kiste = z.uniform(0, 0.6, (800, 3)) + (2, 1, 0.6)
    ausreisser = z.uniform(-3, 9, (40, 3))
    return np.vstack([boden, wand, kiste, ausreisser])


def aufgaben(o3d, ordner, andere):
    g, V = o3d.geometry, o3d.utility.Vector3dVector
    a = np.asarray
    erg = {}
    p = raum()
    farben = np.random.default_rng(2).random(p.shape)
    pcd = g.PointCloud(V(p))
    pcd.colors = V(farben)
    o3d.utility.random.seed(0)

    def sortiert(w):
        w = a(w)
        return w[np.lexsort(np.round(w, 7).T)]

    klein = pcd.voxel_down_sample(0.2)
    erg["voxel"], erg["voxel farben"] = sortiert(klein.points), sortiert(klein.colors)
    erg["jeder k-te"] = a(pcd.uniform_down_sample(7).points)
    erg["zufall anzahl"] = len(pcd.random_down_sample(0.3).points)
    erg["weitester punkt"] = sortiert(pcd.farthest_point_down_sample(50).points)
    sauber, bleibt = pcd.remove_statistical_outlier(20, 2.0)
    erg["statistisch"] = a(bleibt)
    erg["umkreis"] = a(pcd.remove_radius_outlier(8, 0.2)[1])
    erg["abstand nachbar"] = a(pcd.compute_nearest_neighbor_distance())
    erg["abstand wolke"] = np.sort(a(klein.compute_point_cloud_distance(pcd)))
    erg["mittel"], erg["kovarianz"] = pcd.compute_mean_and_covariance()
    erg["mitte"], erg["min"], erg["max"] = pcd.get_center(), pcd.get_min_bound(), pcd.get_max_bound()
    erg["duplikate"] = len((pcd + pcd).remove_duplicated_points().points)

    for name, suche in {"knn": g.KDTreeSearchParamKNN(20), "radius": g.KDTreeSearchParamRadius(0.2),
                        "hybrid": g.KDTreeSearchParamHybrid(0.2, 25)}.items():
        pcd.normals = V()
        pcd.estimate_normals(suche)
        pcd.orient_normals_to_align_with_direction([0.3, 0.4, 0.8])
        erg["normalen " + name] = a(pcd.normals).copy()
    pcd.orient_normals_towards_camera_location([3, 2, 1.5])
    erg["normalen kamera"] = a(pcd.normals).copy()

    baum = g.KDTreeFlann(pcd)
    for name, treffer in {"knn": baum.search_knn_vector_3d([1, 1, 0], 9), "radius": baum.search_radius_vector_3d([1, 1, 0], 0.3),
                          "hybrid": baum.search_hybrid_vector_3d([1, 1, 0], 0.3, 5)}.items():
        erg[f"suche {name}"] = np.concatenate([[treffer[0]], a(treffer[1]), a(treffer[2])])

    ebene, drin = pcd.segment_plane(0.05, 3, 1000)
    ebene = a(ebene) * np.sign(ebene[2])
    erg["ebene"], erg["ebene anzahl"] = ebene, len(drin)
    rest = sauber.select_by_index(sauber.segment_plane(0.05, 3, 1000)[1], invert=True)
    del rest
    fest = pcd.select_by_index(np.flatnonzero(p[:, 2] > 0.1))
    erg["gruppen"] = a(fest.cluster_dbscan(0.25, 10))
    erg["gruppen fein"] = a(pcd.cluster_dbscan(0.12, 12))

    kiste = g.AxisAlignedBoundingBox([1.5, 0.5, 0.1], [3, 2, 2])
    teil = pcd.crop(kiste)
    erg["schnitt"] = a(teil.points)
    dreh = g.get_rotation_matrix_from_xyz([0.2, -0.4, 1.1])
    for folge in ("xyz", "xzy", "yxz", "yzx", "zxy", "zyx"):
        erg["dreh " + folge] = getattr(g, "get_rotation_matrix_from_" + folge)([0.2, -0.4, 1.1])
    erg["dreh achse"] = g.get_rotation_matrix_from_axis_angle([0.2, -0.4, 1.1])
    erg["dreh quaternion"] = g.get_rotation_matrix_from_quaternion([0.5, 0.5, -0.1, 0.7])
    T = np.eye(4)
    T[:3, :3], T[:3, 3] = dreh, [1, 2, 3]
    teil.rotate(dreh)
    teil.scale(2, center=(1, 0, 0))
    teil.translate([5, 0, 0], relative=False)
    teil.transform(T)
    erg["bewegt"], erg["bewegt normalen"] = a(teil.points), a(teil.normals)
    schief = g.OrientedBoundingBox([2.2, 1.2, 0.8], dreh, [1, 2, 0.5])
    erg["schiefer kasten"] = a(schief.get_point_indices_within_bounding_box(pcd.points))
    erg["kasten ecken"], erg["kasten ecken schief"] = a(kiste.get_box_points()), a(schief.get_box_points())
    erg["kasten volumen"] = [kiste.volume(), schief.volume()]
    schief.rotate(dreh, center=(0, 0, 0))
    erg["kasten gedreht"] = np.concatenate([schief.center, schief.R.ravel()])
    erg["hülle"] = np.sort(a(teil.compute_convex_hull()[1]))
    linien = g.LineSet.create_from_axis_aligned_bounding_box(kiste)
    ecken = a(linien.points)[a(linien.lines)]
    erg["kanten länge"] = np.sort(np.linalg.norm(ecken[:, 0] - ecken[:, 1], axis=1))
    huelle = pcd.compute_convex_hull()[0]
    erg["hülle volumen"] = [huelle.get_volume(), huelle.get_surface_area()]

    for name, netz in {"quader": g.TriangleMesh.create_box(1, 2, 3), "kugel": g.TriangleMesh.create_sphere(2),
                       "zylinder": g.TriangleMesh.create_cylinder(1, 3), "kegel": g.TriangleMesh.create_cone(1, 3)}.items():
        netz.compute_vertex_normals()
        erg["netz " + name] = np.concatenate([[netz.get_surface_area(), netz.get_volume(), len(netz.vertices), len(netz.triangles)],
                                              netz.get_min_bound(), netz.get_max_bound()])
        n = a(netz.vertex_normals)
        erg["netz außen " + name] = bool(((a(netz.vertices) - netz.get_axis_aligned_bounding_box().get_center()) * n).sum(1).min() > -1e-9)
    achsen = g.TriangleMesh.create_coordinate_frame(2, [1, 1, 1])
    erg["achsenkreuz"] = np.concatenate([achsen.get_min_bound(), achsen.get_max_bound()])
    kugel = g.TriangleMesh.create_sphere(1).sample_points_uniformly(20000)
    erg["stichprobe grob"] = np.concatenate([kugel.get_center(), np.std(a(kugel.points), axis=0)])

    r = o3d.pipelines.registration
    M = np.eye(4)
    M[:3, :3], M[:3, 3] = g.get_rotation_matrix_from_xyz([0.02, -0.01, 0.03]), [0.05, -0.04, 0.03]
    quelle = g.PointCloud(V(p[:6800]))
    quelle.transform(np.linalg.inv(M))
    for name, art in {"punkt": r.TransformationEstimationPointToPoint(), "ebene": r.TransformationEstimationPointToPlane()}.items():
        icp = r.registration_icp(quelle, pcd, 0.3, np.eye(4), art, r.ICPConvergenceCriteria(max_iteration=60))
        erg["icp " + name] = np.concatenate([icp.transformation.ravel(), [icp.fitness, icp.inlier_rmse]])
    stand = r.evaluate_registration(quelle, pcd, 0.1, np.eye(4))
    erg["icp bewertung"] = [stand.fitness, stand.inlier_rmse, len(stand.correspondence_set)]

    # Dateien schreiben, danach liest jede Fassung die Dateien beider
    klein.estimate_normals(g.KDTreeSearchParamKNN(10))
    netz = g.TriangleMesh.create_sphere(1)
    netz.compute_vertex_normals()
    netz.paint_uniform_color([1, 0.5, 0])
    if not andere:
        for endung in ("ply", "pcd", "xyz", "xyzn", "xyzrgb", "pts"):
            for text in (True, False):
                o3d.io.write_point_cloud(str(ordner / f"wolke_{int(text)}.{endung}"), klein, write_ascii=text)
        if "browser" not in o3d.__version__:
            o3d.io.write_point_cloud(str(ordner / "gepackt.pcd"), klein, compressed=True)
        for endung in ("ply", "stl", "obj"):
            o3d.io.write_triangle_mesh(str(ordner / f"netz.{endung}"), netz)
        o3d.io.write_triangle_mesh(str(ordner / "netz_text.ply"), netz, write_ascii=True)
        return erg
    for datei in sorted(Path(ordner).parent.glob("*/wolke*")) + sorted(Path(ordner).parent.glob("*/gepackt*")):
        w = o3d.io.read_point_cloud(str(datei))
        kurz = f"{datei.parent.name}/{datei.name}"
        erg["datei " + kurz] = np.column_stack([a(x) for x in (w.points, w.colors, w.normals) if len(x)])
    for datei in sorted(Path(ordner).parent.glob("*/netz*")):
        w = o3d.io.read_triangle_mesh(str(datei))
        w.compute_vertex_normals()
        erg[f"datei {datei.parent.name}/{datei.name}"] = [len(w.vertices), len(w.triangles), w.get_surface_area(), len(w.vertex_colors)]
    return erg


GENAU = {"ebene": 3e-3, "ebene anzahl": 30, "stichprobe grob": 0.03, "icp punkt": 1e-3, "icp ebene": 1e-3}


def gleich(name, a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    if a.shape != b.shape:
        return f"Form {a.shape} statt {b.shape}"
    if name.startswith("normalen") or name == "bewegt normalen":
        # Bei fast runden Nachbarschaften ist die Richtung nicht eindeutig.
        falsch = (np.abs((a * b).sum(-1)) < 0.999 * (b * b).sum(-1)).mean()
        return f"{falsch:.2%} der Normalen weichen ab" if falsch > 0.002 else ""
    if name.startswith("gruppen"):
        falsch = (a != b).mean()  # Randpunkte zwischen zwei Gruppen sind nicht eindeutig
        return f"{falsch:.2%} der Nummern weichen ab" if falsch > 0.005 else ""
    if name.startswith("datei"):
        return "" if np.allclose(a, b, atol=2e-5) else f"Abweichung {np.abs(a - b).max():.3g}"
    tol = GENAU.get(name, 1e-6)
    return "" if np.allclose(a, b, atol=tol, rtol=1e-6) else f"Abweichung {np.abs(a - b).max():.3g}"


def main():
    if len(sys.argv) > 1:
        import open3d

        assert ("browser" in open3d.__version__) == (sys.argv[1] == "nachbau"), open3d.__file__
        ordner = Path(sys.argv[2]) / sys.argv[1]
        ordner.mkdir(exist_ok=True)
        erg = aufgaben(open3d, ordner, sys.argv[3] == "lesen")
        (ordner.parent / f"{sys.argv[1]}.pkl").write_bytes(pickle.dumps(erg))
        return
    with tempfile.TemporaryDirectory() as ordner:
        import os

        for schritt in ("schreiben", "lesen"):
            laeufe = [subprocess.Popen([sys.executable, __file__, wer, ordner, schritt], stdout=subprocess.DEVNULL,
                                       env={**os.environ, "PYTHONPATH": str(NACHBAU) if wer == "nachbau" else ""})
                      for wer in ("nachbau", "original")]
            if any([lauf.wait() for lauf in laeufe]):
                sys.exit("Ein Lauf ist abgebrochen, siehe oben.")
        nachbau, original = (pickle.loads((Path(ordner) / f"{w}.pkl").read_bytes()) for w in ("nachbau", "original"))
    fehler = 0
    for name in original:
        grund = gleich(name, nachbau[name], original[name])
        fehler += bool(grund)
        if grund:
            print(f"FEHLER  {name}: {grund}")
    print(f"{len(original) - fehler} von {len(original)} Vergleichen stimmen überein.")
    sys.exit(bool(fehler))


if __name__ == "__main__":
    main()
