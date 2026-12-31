"""Punktwolken, Netze, Linien und Quader wie in open3d.geometry."""

import copy

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import ConvexHull, cKDTree
from scipy.spatial.transform import Rotation

from . import utility
from ._grenzen import Begrenzt, modul_grenze
from .utility import DoubleVector, IntVector, Vector2iVector, Vector3dVector, Vector3iVector

__all__ = ["PointCloud", "TriangleMesh", "LineSet", "AxisAlignedBoundingBox", "OrientedBoundingBox", "KDTreeFlann",
           "KDTreeSearchParamKNN", "KDTreeSearchParamRadius", "KDTreeSearchParamHybrid",
           "get_rotation_matrix_from_xyz", "get_rotation_matrix_from_xzy", "get_rotation_matrix_from_yxz",
           "get_rotation_matrix_from_yzx", "get_rotation_matrix_from_zxy", "get_rotation_matrix_from_zyx",
           "get_rotation_matrix_from_axis_angle", "get_rotation_matrix_from_quaternion"]

BLOCK = 50_000  # so viele Punkte auf einmal, damit der Speicher im Browser reicht


# ---- Hilfen ------------------------------------------------------------------
def _liste(art, name):
    """Eigenschaft, die wie im Original nur die passenden Open3D-Listen annimmt."""
    fach = "_" + name

    def lesen(self):
        return self.__dict__[fach]

    def setzen(self, wert):
        if not isinstance(wert, art) or wert.ndim != 2:
            raise TypeError(f"{name} braucht o3d.utility.{art.__name__}(...). "
                            f"Schreib zum Beispiel: .{name} = o3d.utility.{art.__name__}(werte)")
        self.__dict__[fach] = art(wert)

    return property(lesen, setzen)


def _dreh(folge):
    def funktion(rotation):
        x = dict(zip(folge, np.asarray(rotation, float).ravel()))
        return Rotation.from_euler(folge.upper(), [x[a] for a in folge]).as_matrix()

    funktion.__name__ = f"get_rotation_matrix_from_{folge}"
    funktion.__doc__ = f"Drehmatrix aus drei Winkeln im Bogenmaß, Reihenfolge {folge}."
    return funktion


get_rotation_matrix_from_xyz, get_rotation_matrix_from_xzy = _dreh("xyz"), _dreh("xzy")
get_rotation_matrix_from_yxz, get_rotation_matrix_from_yzx = _dreh("yxz"), _dreh("yzx")
get_rotation_matrix_from_zxy, get_rotation_matrix_from_zyx = _dreh("zxy"), _dreh("zyx")


def get_rotation_matrix_from_axis_angle(rotation):
    return Rotation.from_rotvec(np.asarray(rotation, float).ravel()).as_matrix()


def get_rotation_matrix_from_quaternion(rotation):
    w, x, y, z = np.asarray(rotation, float).ravel()
    return Rotation.from_quat([x, y, z, w]).as_matrix()


def _normiert(v):
    laenge = np.linalg.norm(v, axis=1, keepdims=True)
    return np.divide(v, laenge, out=np.zeros_like(v), where=laenge > 0)


def _farbe(color):
    farbe = np.asarray(color, float).ravel()
    if farbe.shape != (3,):
        raise TypeError("Eine Farbe besteht aus drei Werten für Rot, Grün und Blau, zum Beispiel [1, 0, 0].")
    if farbe.min() < 0 or farbe.max() > 1:
        raise ValueError("Farbwerte liegen zwischen 0 und 1. Teile Werte von 0 bis 255 durch 255.")
    return farbe


def _nachbarn(baum, punkte, suche):
    """Abstände und Nummern der Nachbarn, fehlende haben den Abstand unendlich."""
    if isinstance(suche, KDTreeSearchParamRadius):
        k = int(baum.query_ball_point(punkte, suche.radius, return_length=True).max())
        grenze = suche.radius
    else:
        k = suche.knn if isinstance(suche, KDTreeSearchParamKNN) else suche.max_nn
        grenze = getattr(suche, "_radius", np.inf)
    k = max(1, min(k, baum.n))
    abstand, nummer = baum.query(punkte, k=np.arange(1, k + 1), distance_upper_bound=grenze)
    return abstand, nummer


# ---- Nachbarschaftssuche -----------------------------------------------------
class KDTreeSearchParamKNN(Begrenzt):
    knn = 30

    def __init__(self, knn=30):
        self.knn = int(knn)


class KDTreeSearchParamRadius(Begrenzt):
    radius = 0.0

    def __init__(self, radius):
        self.radius = float(radius)


class KDTreeSearchParamHybrid(Begrenzt):
    radius, max_nn = 0.0, 30

    def __init__(self, radius, max_nn):
        self.radius, self.max_nn = float(radius), int(max_nn)
        self._radius = self.radius


class KDTreeFlann(Begrenzt):
    """Findet schnell die nächsten Nachbarn eines Punktes."""

    def __init__(self, geometry=None):
        if geometry is not None:
            self.set_geometry(geometry)

    def set_geometry(self, geometry):
        self._baum = cKDTree(np.asarray(geometry._koordinaten()))
        return True

    def _ergebnis(self, abstand, nummer):
        da = np.isfinite(abstand)
        return int(da.sum()), IntVector(nummer[da]), DoubleVector(abstand[da] ** 2)

    def search_knn_vector_3d(self, query, knn):
        k = min(int(knn), self._baum.n)
        return self._ergebnis(*self._baum.query(np.asarray(query, float).ravel(), k=np.arange(1, k + 1)))

    def search_radius_vector_3d(self, query, radius):
        query = np.asarray(query, float).ravel()
        nummer = np.array(self._baum.query_ball_point(query, radius), dtype=int)
        abstand = np.linalg.norm(self._baum.data[nummer] - query, axis=1)
        folge = np.argsort(abstand, kind="stable")
        return self._ergebnis(abstand[folge], nummer[folge])

    def search_hybrid_vector_3d(self, query, radius, max_nn):
        k = min(int(max_nn), self._baum.n)
        return self._ergebnis(*self._baum.query(np.asarray(query, float).ravel(), k=np.arange(1, k + 1),
                                                distance_upper_bound=radius))


# ---- Gemeinsames aller Geometrien --------------------------------------------
class _Geometrie(Begrenzt):
    _richtungen = ()

    def _koordinaten(self):
        raise NotImplementedError

    def is_empty(self):
        return len(self._koordinaten()) == 0

    def clear(self):
        self.__init__()
        return self

    def get_min_bound(self):
        p = np.asarray(self._koordinaten())
        return p.min(0) if len(p) else np.zeros(3)

    def get_max_bound(self):
        p = np.asarray(self._koordinaten())
        return p.max(0) if len(p) else np.zeros(3)

    def get_center(self):
        p = np.asarray(self._koordinaten())
        return p.mean(0) if len(p) else np.zeros(3)

    def get_axis_aligned_bounding_box(self):
        return AxisAlignedBoundingBox(self.get_min_bound(), self.get_max_bound())

    def get_oriented_bounding_box(self, robust=False):
        return OrientedBoundingBox.create_from_points(Vector3dVector(self._koordinaten()), robust)

    def translate(self, translation, relative=True):
        p = np.asarray(self._koordinaten())
        weg = np.asarray(translation, float).ravel()
        p += weg if relative else weg - self.get_center()
        return self

    def scale(self, scale, center):
        p, mitte = np.asarray(self._koordinaten()), np.asarray(center, float).ravel()
        p[:] = (p - mitte) * scale + mitte
        return self

    def rotate(self, R, center=None):
        R = np.asarray(R, float)
        if R.shape != (3, 3):
            raise TypeError("rotate braucht eine 3x3-Drehmatrix, zum Beispiel aus get_rotation_matrix_from_xyz.")
        mitte = self.get_center() if center is None else np.asarray(center, float).ravel()
        p = np.asarray(self._koordinaten())
        p[:] = (p - mitte) @ R.T + mitte
        self._richtungen_drehen(R)
        return self

    def transform(self, transformation):
        T = np.asarray(transformation, float)
        if T.shape != (4, 4):
            raise TypeError("transform braucht eine 4x4-Matrix.")
        p = np.asarray(self._koordinaten())
        neu = p @ T[:3, :3].T + T[:3, 3]
        p[:] = neu / (p @ T[3, :3] + T[3, 3])[:, None]
        self._richtungen_drehen(T[:3, :3])
        return self

    def _richtungen_drehen(self, R):
        for name in self._richtungen:
            v = np.asarray(getattr(self, name))
            v[:] = v @ R.T

    get_rotation_matrix_from_xyz = staticmethod(get_rotation_matrix_from_xyz)
    get_rotation_matrix_from_xzy = staticmethod(get_rotation_matrix_from_xzy)
    get_rotation_matrix_from_yxz = staticmethod(get_rotation_matrix_from_yxz)
    get_rotation_matrix_from_yzx = staticmethod(get_rotation_matrix_from_yzx)
    get_rotation_matrix_from_zxy = staticmethod(get_rotation_matrix_from_zxy)
    get_rotation_matrix_from_zyx = staticmethod(get_rotation_matrix_from_zyx)
    get_rotation_matrix_from_axis_angle = staticmethod(get_rotation_matrix_from_axis_angle)
    get_rotation_matrix_from_quaternion = staticmethod(get_rotation_matrix_from_quaternion)


# ---- Punktwolke --------------------------------------------------------------
class PointCloud(_Geometrie):
    """Punktwolke: Punkte und, wenn vorhanden, Farben und Normalen."""

    points = _liste(Vector3dVector, "points")
    colors = _liste(Vector3dVector, "colors")
    normals = _liste(Vector3dVector, "normals")
    _richtungen = ("normals",)

    def __init__(self, points=None):
        if isinstance(points, PointCloud):
            self.points, self.colors, self.normals = points.points, points.colors, points.normals
            return
        self.points = Vector3dVector() if points is None else points
        self.colors = Vector3dVector()
        self.normals = Vector3dVector()

    def _koordinaten(self):
        return self.points

    def __repr__(self):
        return f"PointCloud with {len(self.points)} points."

    def has_points(self):
        return len(self.points) > 0

    def has_colors(self):
        return self.has_points() and len(self.colors) == len(self.points)

    def has_normals(self):
        return self.has_points() and len(self.normals) == len(self.points)

    def _auswahl(self, wahl):
        neu = PointCloud(Vector3dVector(np.asarray(self.points)[wahl]))
        if self.has_colors():
            neu.colors = Vector3dVector(np.asarray(self.colors)[wahl])
        if self.has_normals():
            neu.normals = Vector3dVector(np.asarray(self.normals)[wahl])
        return neu

    def __add__(self, andere):
        neu = PointCloud(Vector3dVector(np.vstack([self.points, andere.points])))
        for name, da in (("colors", "has_colors"), ("normals", "has_normals")):
            if (getattr(self, da)() or self.is_empty()) and (getattr(andere, da)() or andere.is_empty()):
                setattr(neu, name, Vector3dVector(np.vstack([getattr(self, name), getattr(andere, name)])))
        return neu

    def __iadd__(self, andere):
        neu = self + andere
        self.points, self.colors, self.normals = neu.points, neu.colors, neu.normals
        return self

    def paint_uniform_color(self, color):
        """Färbt alle Punkte gleich. Farbe als [rot, grün, blau] mit Werten von 0 bis 1."""
        self.colors = Vector3dVector(np.tile(_farbe(color), (len(self.points), 1)))
        return self

    # Auswählen und ausdünnen
    def select_by_index(self, indices, invert=False):
        """Behält die Punkte mit diesen Nummern, mit invert=True alle anderen."""
        indices = np.asarray(indices)
        if indices.dtype == bool:
            raise TypeError("select_by_index braucht Nummern, keine Wahrheitswerte. Nimm np.where(maske)[0].")
        maske = np.zeros(len(self.points), bool)
        maske[indices.astype(int)] = True
        return self._auswahl(~maske if invert else maske)

    def voxel_down_sample(self, voxel_size):
        """Teilt den Raum in Würfel und behält je Würfel den Mittelwert der Punkte."""
        if voxel_size <= 0:
            raise RuntimeError("voxel_size muss größer als 0 sein.")
        if self.is_empty():
            return PointCloud()
        p = np.asarray(self.points)
        zelle = np.floor((p - (p.min(0) - voxel_size / 2)) / voxel_size).astype(np.int64)
        _, gruppe, anzahl = _gruppen(zelle)

        def mittel(werte):
            werte = np.asarray(werte)
            return Vector3dVector(np.column_stack([np.bincount(gruppe, werte[:, i]) / anzahl for i in range(3)]))

        neu = PointCloud(mittel(p))
        if self.has_colors():
            neu.colors = mittel(self.colors)
        if self.has_normals():
            neu.normals = mittel(self.normals)
        return neu

    def uniform_down_sample(self, every_k_points):
        """Behält jeden k-ten Punkt."""
        if every_k_points < 1:
            raise RuntimeError("every_k_points muss mindestens 1 sein.")
        return self._auswahl(slice(None, None, int(every_k_points)))

    def random_down_sample(self, sampling_ratio):
        """Behält einen zufälligen Anteil der Punkte, 0.1 bedeutet 10 Prozent."""
        if not 0 <= sampling_ratio <= 1:
            raise RuntimeError("sampling_ratio liegt zwischen 0 und 1.")
        n = len(self.points)
        return self._auswahl(utility.random._quelle.permutation(n)[: int(n * sampling_ratio)])

    def farthest_point_down_sample(self, num_samples, start_index=0):
        """Wählt nacheinander den Punkt, der am weitesten von den bisher gewählten entfernt ist."""
        p = np.asarray(self.points)
        if not 0 < num_samples <= len(p):
            raise RuntimeError("num_samples muss zwischen 1 und der Punktzahl liegen.")
        gewaehlt, abstand, i = [], np.full(len(p), np.inf), int(start_index)
        for _ in range(int(num_samples)):
            gewaehlt.append(i)
            abstand = np.minimum(abstand, ((p - p[i]) ** 2).sum(1))
            i = int(abstand.argmax())
        return self.select_by_index(gewaehlt)

    def crop(self, bounding_box, invert=False):
        """Schneidet alles ab, was außerhalb des Quaders liegt."""
        return self.select_by_index(bounding_box.get_point_indices_within_bounding_box(self.points), invert)

    # Aufräumen
    def remove_non_finite_points(self, remove_nan=True, remove_infinite=True):
        p = np.asarray(self.points)
        weg = (remove_nan & np.isnan(p).any(1)) | (remove_infinite & np.isinf(p).any(1))
        return self._uebernehmen(self._auswahl(~weg))

    def remove_duplicated_points(self):
        erste = np.unique(np.asarray(self.points), axis=0, return_index=True)[1]
        return self._uebernehmen(self._auswahl(np.sort(erste)))

    def _uebernehmen(self, neu):
        self.points, self.colors, self.normals = neu.points, neu.colors, neu.normals
        return self

    def remove_statistical_outlier(self, nb_neighbors, std_ratio, print_progress=False):
        """Entfernt Punkte, deren Nachbarn ungewöhnlich weit weg sind."""
        if nb_neighbors < 1 or std_ratio <= 0:
            raise RuntimeError("nb_neighbors muss mindestens 1 und std_ratio größer als 0 sein.")
        p = np.asarray(self.points)
        if not len(p):
            return PointCloud(), IntVector()
        baum, k = cKDTree(p), min(int(nb_neighbors), len(p))
        mittel = np.concatenate([baum.query(p[i:i + BLOCK], k=np.arange(1, k + 1))[0].mean(1)
                                 for i in range(0, len(p), BLOCK)])
        gueltig = mittel[mittel > 0]
        streuung = gueltig.std(ddof=1) if len(gueltig) > 1 else 0.0
        grenze = (gueltig.mean() if len(gueltig) else 0.0) + std_ratio * streuung
        bleibt = np.flatnonzero((mittel > 0) & (mittel < grenze))
        return self.select_by_index(bleibt), IntVector(bleibt)

    def remove_radius_outlier(self, nb_points, radius, print_progress=False):
        """Entfernt Punkte, die im Umkreis zu wenige Nachbarn haben."""
        if nb_points < 1 or radius <= 0:
            raise RuntimeError("nb_points und radius müssen größer als 0 sein.")
        if self.is_empty():
            return PointCloud(), IntVector()
        bleibt = np.flatnonzero(self._anzahl_im_umkreis(radius) > nb_points)
        return self.select_by_index(bleibt), IntVector(bleibt)

    def _anzahl_im_umkreis(self, radius):
        p = np.asarray(self.points)
        return cKDTree(p).query_ball_point(p, radius, return_length=True)

    # Messen
    def compute_nearest_neighbor_distance(self):
        p = np.asarray(self.points)
        if len(p) < 2:
            return DoubleVector(np.zeros(len(p)))
        return DoubleVector(cKDTree(p).query(p, k=[2])[0][:, 0])

    def compute_point_cloud_distance(self, target):
        """Abstand jedes Punktes zum nächsten Punkt der anderen Wolke."""
        return DoubleVector(cKDTree(np.asarray(target.points)).query(np.asarray(self.points))[0])

    def compute_mean_and_covariance(self):
        p = np.asarray(self.points)
        return p.mean(0), np.cov(p.T, bias=True)

    def compute_convex_hull(self, joggle_inputs=False):
        """Kleinste nach außen gewölbte Hülle um alle Punkte."""
        p = np.asarray(self.points)
        huelle = ConvexHull(p, qhull_options="QJ" if joggle_inputs else None)
        ecken = huelle.vertices
        neu = np.empty(len(p), int)
        neu[ecken] = np.arange(len(ecken))
        dreiecke = huelle.simplices.copy()
        a, b, c = (p[dreiecke[:, i]] for i in range(3))
        falsch = (np.cross(b - a, c - a) * huelle.equations[:, :3]).sum(1) < 0
        dreiecke[falsch] = dreiecke[falsch][:, ::-1]
        return TriangleMesh(Vector3dVector(p[ecken]), Vector3iVector(neu[dreiecke])), IntVector(ecken)

    # Normalen
    def estimate_normals(self, search_param=None, fast_normal_computation=True):
        """Berechnet für jeden Punkt die Richtung senkrecht zur Fläche aus seinen Nachbarn."""
        p = np.asarray(self.points)
        if not len(p):
            return
        suche = KDTreeSearchParamKNN() if search_param is None else search_param
        if not isinstance(suche, (KDTreeSearchParamKNN, KDTreeSearchParamRadius, KDTreeSearchParamHybrid)):
            raise TypeError("search_param braucht zum Beispiel o3d.geometry.KDTreeSearchParamHybrid(radius=0.1, max_nn=30).")
        alt = np.asarray(self.normals) if self.has_normals() else None
        baum, normalen = cKDTree(p), np.empty_like(p)
        schritt = 5_000 if isinstance(suche, KDTreeSearchParamRadius) else BLOCK // 2
        for i in range(0, len(p), schritt):
            q = p[i:i + schritt]
            abstand, nummer = _nachbarn(baum, q, suche)
            da = np.isfinite(abstand)
            nah = p[np.where(da, nummer, 0)] - q[:, None]
            nah[~da] = 0
            anzahl = da.sum(1)
            nah -= (nah.sum(1) / np.maximum(anzahl, 1)[:, None])[:, None]
            nah[~da] = 0
            normale = np.linalg.eigh(np.einsum("nki,nkj->nij", nah, nah))[1][:, :, 0]
            normale[anzahl < 3] = (0, 0, 1)
            normalen[i:i + schritt] = normale
        if alt is not None:
            normalen[(normalen * alt).sum(1) < 0] *= -1
        self.normals = Vector3dVector(normalen)

    def normalize_normals(self):
        n = np.asarray(self.normals)
        n[:] = _normiert(n)
        return self

    def _normalen_noetig(self):
        if not self.has_normals():
            raise RuntimeError("Die Punktwolke hat noch keine Normalen. Rufe zuerst estimate_normals() auf.")
        return np.asarray(self.normals)

    def orient_normals_to_align_with_direction(self, orientation_reference=(0.0, 0.0, 1.0)):
        n = self._normalen_noetig()
        n[n @ np.asarray(orientation_reference, float) < 0] *= -1

    def orient_normals_towards_camera_location(self, camera_location=(0.0, 0.0, 0.0)):
        n = self._normalen_noetig()
        n[(n * (np.asarray(camera_location, float) - np.asarray(self.points))).sum(1) < 0] *= -1

    # Flächen und Gruppen finden
    def segment_plane(self, distance_threshold, ransac_n=3, num_iterations=100, probability=0.99999999):
        """Findet mit RANSAC die Ebene mit den meisten Punkten: [a, b, c, d] mit ax + by + cz + d = 0."""
        p = np.asarray(self.points)
        n = len(p)
        if ransac_n < 3 or n < ransac_n:
            raise RuntimeError("Für eine Ebene braucht es mindestens drei Punkte, und ransac_n muss mindestens 3 sein.")
        zufall = utility.random._quelle
        mitte = p.mean(0)
        q = p - mitte
        # Vorschläge an einer Stichprobe vergleichen, die besten an allen Punkten prüfen.
        probe = q if n <= 20_000 else q[zufall.choice(n, 20_000, replace=False)]
        beste, noetig, fertig = [], num_iterations, 0
        while fertig < min(noetig, num_iterations):
            m = min(50, num_iterations - fertig)
            fertig += m
            wahl = q[np.array([zufall.choice(n, ransac_n, replace=False) for _ in range(m)])]
            ebenen = _ebenen(wahl)
            ebenen = ebenen[np.isfinite(ebenen).all(1)]
            if not len(ebenen):
                continue
            nah = np.abs(probe @ ebenen[:, :3].T + ebenen[:, 3]) < distance_threshold
            treffer = nah.sum(0)
            beste = sorted(beste + list(zip(treffer.tolist(), ebenen.tolist())), key=lambda b: -b[0])[:5]
            anteil = beste[0][0] / len(probe)
            if anteil >= 1:
                break
            if anteil > 0:
                noetig = np.log(1 - probability) / min(np.log1p(-anteil ** ransac_n), -1e-300)
        if not beste:
            return np.zeros(4), IntVector()
        drin = max((np.abs(q @ np.array(e[:3]) + e[3]) < distance_threshold for _, e in beste), key=np.count_nonzero)
        ebene = _ebenen(q[drin][None])[0] if drin.sum() >= 3 else np.array(beste[0][1])
        ebene[3] -= ebene[:3] @ mitte
        return ebene, IntVector(np.flatnonzero(drin))

    def cluster_dbscan(self, eps, min_points, print_progress=False):
        """Gruppiert dicht beieinander liegende Punkte. Nummer -1 bedeutet: gehört zu keiner Gruppe."""
        p = np.asarray(self.points)
        marken = np.full(len(p), -1)
        if not len(p):
            return IntVector(marken)
        kern = np.flatnonzero(self._anzahl_im_umkreis(eps) >= min_points)
        if not len(kern):
            return IntVector(marken)
        baum, gruppe = cKDTree(p[kern]), np.arange(len(kern))
        for paar in _paare(baum, p[kern], eps):
            # Gruppen Block für Block zusammenlegen, so bleibt der Speicherbedarf klein.
            a, b = gruppe[paar[0]], gruppe[paar[1]]
            netz = coo_matrix((np.ones(len(a), np.int8), (a, b)), shape=(len(kern),) * 2)
            gruppe = connected_components(netz, directed=False)[1][gruppe]
        # Nummern in der Reihenfolge vergeben, in der die Gruppen in der Wolke auftauchen.
        _, erste, gruppe = np.unique(gruppe, return_index=True, return_inverse=True)
        rang = np.empty(len(erste), int)
        rang[np.argsort(erste)] = np.arange(len(erste))
        marken[kern] = rang[gruppe]
        rand = np.flatnonzero(marken < 0)
        if len(rand):
            abstand, nummer = baum.query(p[rand], distance_upper_bound=np.nextafter(eps, np.inf))
            da = np.isfinite(abstand)
            marken[rand[da]] = marken[kern[nummer[da]]]
        return IntVector(marken)


def _gruppen(zelle):
    """Wie np.unique(axis=0), aber über eine einzige Zahl je Zelle und damit viel schneller."""
    groesse = zelle.max(0) + 1
    if np.prod(groesse.astype(float)) < 2 ** 62:
        schluessel = (zelle[:, 0] * groesse[1] + zelle[:, 1]) * groesse[2] + zelle[:, 2]
        erg = np.unique(schluessel, return_inverse=True, return_counts=True)
    else:
        erg = np.unique(zelle, axis=0, return_inverse=True, return_counts=True)
    return erg[0], erg[1].ravel(), erg[2]


def _paare(baum, punkte, eps):
    dichte = baum.query_ball_point(punkte[:: max(1, len(punkte) // 500)], eps, return_length=True).mean()
    schritt = int(max(200, min(BLOCK, 2_000_000 / max(dichte, 1))))
    for i in range(0, len(punkte), schritt):
        teil = cKDTree(punkte[i:i + schritt]).sparse_distance_matrix(baum, eps, output_type="ndarray")
        yield teil["i"] + i, teil["j"]


def _ebenen(gruppen):
    """Ausgleichsebenen durch Punktgruppen der Form (Anzahl, Punkte, 3)."""
    mitte = gruppen.mean(1)
    if gruppen.shape[1] == 3:
        normale = np.cross(gruppen[:, 1] - gruppen[:, 0], gruppen[:, 2] - gruppen[:, 0])
        with np.errstate(invalid="ignore", divide="ignore"):
            normale = normale / np.linalg.norm(normale, axis=1, keepdims=True)
    else:
        d = gruppen - mitte[:, None]
        normale = np.linalg.eigh(np.einsum("nki,nkj->nij", d, d))[1][:, :, 0]
    # Vorzeichen festlegen: größter Anteil zeigt nach plus
    groesster = np.take_along_axis(normale, np.abs(np.nan_to_num(normale)).argmax(1)[:, None], 1)
    normale = normale * np.where(groesster < 0, -1, 1)
    return np.column_stack([normale, -(normale * mitte).sum(1)])


# ---- Quader ------------------------------------------------------------------
_KANTEN = [[0, 1], [0, 2], [0, 3], [1, 6], [1, 7], [2, 5], [2, 7], [3, 5], [3, 6], [4, 5], [4, 6], [4, 7]]


class _Quader(Begrenzt):
    color = (0.0, 0.0, 0.0)

    def is_empty(self):
        return self.volume() <= 0

    def volume(self):
        return float(np.prod(self.get_extent()))

    def get_center(self):
        return np.array(self.center, float)

    def get_min_bound(self):
        return np.asarray(self.get_box_points()).min(0)

    def get_max_bound(self):
        return np.asarray(self.get_box_points()).max(0)

    def _ecken(self, mitte, achsen):
        x, y, z = achsen
        return Vector3dVector([mitte - x - y - z, mitte + x - y - z, mitte - x + y - z, mitte - x - y + z,
                               mitte + x + y + z, mitte - x + y + z, mitte + x - y + z, mitte + x + y - z])


class AxisAlignedBoundingBox(_Quader):
    """Quader parallel zu den Achsen."""

    min_bound, max_bound = np.zeros(3), np.zeros(3)

    def __init__(self, min_bound=(0, 0, 0), max_bound=(0, 0, 0)):
        self.min_bound = np.array(min_bound, float).ravel()
        self.max_bound = np.array(max_bound, float).ravel()

    def __repr__(self):
        return (f"AxisAlignedBoundingBox: min: ({', '.join(f'{v:g}' for v in self.min_bound)}), "
                f"max: ({', '.join(f'{v:g}' for v in self.max_bound)})")

    @staticmethod
    def create_from_points(points):
        p = np.asarray(points)
        return AxisAlignedBoundingBox(p.min(0), p.max(0))

    def get_center(self):
        return (self.min_bound + self.max_bound) / 2

    def get_extent(self):
        return self.max_bound - self.min_bound

    def get_half_extent(self):
        return self.get_extent() / 2

    def get_max_extent(self):
        return float(self.get_extent().max())

    def get_box_points(self):
        return self._ecken(self.get_center(), np.diag(self.get_half_extent()))

    def get_oriented_bounding_box(self, robust=False):
        return OrientedBoundingBox(self.get_center(), np.eye(3), self.get_extent())

    def get_axis_aligned_bounding_box(self):
        return copy.deepcopy(self)

    def get_point_indices_within_bounding_box(self, points):
        p = np.asarray(points)
        return IntVector(np.flatnonzero(((p >= self.min_bound) & (p <= self.max_bound)).all(1)))

    def translate(self, translation, relative=True):
        weg = np.asarray(translation, float).ravel() - (0 if relative else self.get_center())
        self.min_bound, self.max_bound = self.min_bound + weg, self.max_bound + weg
        return self

    def scale(self, scale, center):
        mitte = np.asarray(center, float).ravel()
        self.min_bound = (self.min_bound - mitte) * scale + mitte
        self.max_bound = (self.max_bound - mitte) * scale + mitte
        return self


class OrientedBoundingBox(_Quader):
    """Gedrehter Quader mit Mittelpunkt, Drehmatrix und Kantenlängen."""

    center, R, extent = np.zeros(3), np.eye(3), np.zeros(3)

    def __init__(self, center=(0, 0, 0), R=((1, 0, 0), (0, 1, 0), (0, 0, 1)), extent=(0, 0, 0)):
        self.center = np.array(center, float).ravel()
        self.R = np.array(R, float)
        self.extent = np.array(extent, float).ravel()

    def __repr__(self):
        return (f"OrientedBoundingBox: center: ({', '.join(f'{v:g}' for v in self.center)}), "
                f"extent: {', '.join(f'{v:g}' for v in self.extent)})")

    @staticmethod
    def create_from_points(points, robust=False):
        p = np.asarray(points)
        ecken = p[ConvexHull(p, qhull_options="QJ" if robust else None).vertices]
        R = np.linalg.eigh(np.cov(ecken.T))[1][:, ::-1].copy()
        R[:, 2] = np.cross(R[:, 0], R[:, 1])
        lokal = ecken @ R
        klein, gross = lokal.min(0), lokal.max(0)
        return OrientedBoundingBox(R @ ((klein + gross) / 2), R, gross - klein)

    @staticmethod
    def create_from_axis_aligned_bounding_box(aabox):
        return aabox.get_oriented_bounding_box()

    def get_extent(self):
        return self.extent

    def get_box_points(self):
        return self._ecken(self.center, (self.R * (self.extent / 2)).T)

    def get_axis_aligned_bounding_box(self):
        return AxisAlignedBoundingBox(self.get_min_bound(), self.get_max_bound())

    def get_point_indices_within_bounding_box(self, points):
        lokal = (np.asarray(points) - self.center) @ self.R
        return IntVector(np.flatnonzero((np.abs(lokal) <= self.extent / 2).all(1)))

    def translate(self, translation, relative=True):
        weg = np.asarray(translation, float).ravel()
        self.center = self.center + weg if relative else weg
        return self

    def rotate(self, R, center=None):
        R = np.asarray(R, float)
        mitte = self.center if center is None else np.asarray(center, float).ravel()
        self.center = R @ (self.center - mitte) + mitte
        self.R = R @ self.R
        return self

    def scale(self, scale, center):
        mitte = np.asarray(center, float).ravel()
        self.center, self.extent = (self.center - mitte) * scale + mitte, self.extent * scale
        return self


# ---- Linien ------------------------------------------------------------------
class LineSet(_Geometrie):
    """Linien zwischen Punkten, zum Beispiel für Kanten oder Achsen."""

    points = _liste(Vector3dVector, "points")
    lines = _liste(Vector2iVector, "lines")
    colors = _liste(Vector3dVector, "colors")

    def __init__(self, points=None, lines=None):
        self.points = Vector3dVector() if points is None else points
        self.lines = Vector2iVector() if lines is None else lines
        self.colors = Vector3dVector()

    def _koordinaten(self):
        return self.points

    def __repr__(self):
        return f"LineSet with {len(self.lines)} lines."

    def has_points(self):
        return len(self.points) > 0

    def has_lines(self):
        return self.has_points() and len(self.lines) > 0

    def has_colors(self):
        return self.has_lines() and len(self.colors) == len(self.lines)

    def paint_uniform_color(self, color):
        self.colors = Vector3dVector(np.tile(_farbe(color), (len(self.lines), 1)))
        return self

    @staticmethod
    def create_from_axis_aligned_bounding_box(box):
        neu = LineSet(box.get_box_points(), Vector2iVector(_KANTEN))
        return neu.paint_uniform_color(box.color)

    create_from_oriented_bounding_box = create_from_axis_aligned_bounding_box

    @staticmethod
    def create_from_triangle_mesh(mesh):
        kanten = np.vstack([np.asarray(mesh.triangles)[:, [a, b]] for a, b in ((0, 1), (1, 2), (2, 0))])
        return LineSet(mesh.vertices, Vector2iVector(np.unique(np.sort(kanten, 1), axis=0)))


# ---- Dreiecksnetz ------------------------------------------------------------
class TriangleMesh(_Geometrie):
    """Oberfläche aus Dreiecken."""

    vertices = _liste(Vector3dVector, "vertices")
    triangles = _liste(Vector3iVector, "triangles")
    vertex_colors = _liste(Vector3dVector, "vertex_colors")
    vertex_normals = _liste(Vector3dVector, "vertex_normals")
    triangle_normals = _liste(Vector3dVector, "triangle_normals")
    _richtungen = ("vertex_normals", "triangle_normals")

    def __init__(self, vertices=None, triangles=None):
        self.vertices = Vector3dVector() if vertices is None else vertices
        self.triangles = Vector3iVector() if triangles is None else triangles
        self.vertex_colors = self.vertex_normals = self.triangle_normals = Vector3dVector()

    def _koordinaten(self):
        return self.vertices

    def __repr__(self):
        return f"TriangleMesh with {len(self.vertices)} points and {len(self.triangles)} triangles."

    def has_vertices(self):
        return len(self.vertices) > 0

    def has_triangles(self):
        return self.has_vertices() and len(self.triangles) > 0

    def has_vertex_colors(self):
        return self.has_vertices() and len(self.vertex_colors) == len(self.vertices)

    def has_vertex_normals(self):
        return self.has_vertices() and len(self.vertex_normals) == len(self.vertices)

    def has_triangle_normals(self):
        return self.has_triangles() and len(self.triangle_normals) == len(self.triangles)

    def __add__(self, andere):
        neu = TriangleMesh(Vector3dVector(np.vstack([self.vertices, andere.vertices])),
                           Vector3iVector(np.vstack([self.triangles, np.asarray(andere.triangles) + len(self.vertices)])))
        for name in ("vertex_colors", "vertex_normals", "triangle_normals"):
            da = "has_" + name
            if (getattr(self, da)() or self.is_empty()) and (getattr(andere, da)() or andere.is_empty()):
                setattr(neu, name, Vector3dVector(np.vstack([getattr(self, name), getattr(andere, name)])))
        return neu

    def __iadd__(self, andere):
        self.__dict__.update((self + andere).__dict__)
        return self

    def paint_uniform_color(self, color):
        self.vertex_colors = Vector3dVector(np.tile(_farbe(color), (len(self.vertices), 1)))
        return self

    def _kreuz(self):
        a, b, c = (np.asarray(self.vertices)[np.asarray(self.triangles)[:, i]] for i in range(3))
        return np.cross(b - a, c - a)

    def compute_triangle_normals(self, normalized=True):
        n = self._kreuz()
        self.triangle_normals = Vector3dVector(_normiert(n) if normalized else n)
        return self

    def compute_vertex_normals(self, normalized=True):
        n = self._kreuz()
        summe = np.zeros((len(self.vertices), 3))
        for i in range(3):
            np.add.at(summe, np.asarray(self.triangles)[:, i], n)
        self.triangle_normals = Vector3dVector(_normiert(n) if normalized else n)
        self.vertex_normals = Vector3dVector(_normiert(summe) if normalized else summe)
        return self

    def get_surface_area(self):
        return float(np.linalg.norm(self._kreuz(), axis=1).sum() / 2)

    def is_watertight(self):
        """Prüft, ob jede Kante zu genau zwei gegenläufigen Dreiecken gehört."""
        d = np.asarray(self.triangles).astype(np.int64)
        kanten = np.vstack([d[:, [0, 1]], d[:, [1, 2]], d[:, [2, 0]]])
        n = len(self.vertices)
        hin, zurueck = kanten[:, 0] * n + kanten[:, 1], kanten[:, 1] * n + kanten[:, 0]
        return len(d) > 0 and len(np.unique(hin)) == len(hin) and np.array_equal(np.sort(hin), np.sort(zurueck))

    def get_volume(self):
        if not self.is_watertight():
            raise RuntimeError("Das Volumen lässt sich nur für ein geschlossenes Netz berechnen.")
        a = np.asarray(self.vertices)[np.asarray(self.triangles)[:, 0]]
        return float(abs((a * self._kreuz()).sum() / 6))

    def sample_points_uniformly(self, number_of_points=100, use_triangle_normal=False):
        """Verteilt Punkte gleichmäßig auf der Oberfläche."""
        flaeche = np.linalg.norm(self._kreuz(), axis=1)
        zufall = utility.random._quelle
        wahl = zufall.choice(len(flaeche), int(number_of_points), p=flaeche / flaeche.sum())
        r1, r2 = np.sqrt(zufall.random(len(wahl))), zufall.random(len(wahl))
        gewicht = np.column_stack([1 - r1, r1 * (1 - r2), r1 * r2])
        ecken = np.asarray(self.triangles)[wahl]

        def mischen(werte):
            return (np.asarray(werte)[ecken] * gewicht[:, :, None]).sum(1)

        neu = PointCloud(Vector3dVector(mischen(self.vertices)))
        if self.has_vertex_colors():
            neu.colors = Vector3dVector(mischen(self.vertex_colors))
        if use_triangle_normal:
            neu.normals = Vector3dVector(_normiert(self._kreuz())[wahl])
        elif self.has_vertex_normals():
            neu.normals = Vector3dVector(_normiert(mischen(self.vertex_normals)))
        return neu

    def remove_duplicated_vertices(self):
        """Fasst Ecken an derselben Stelle zusammen, zum Beispiel nach dem Einlesen einer STL-Datei."""
        _, erste, zurueck = np.unique(np.asarray(self.vertices), axis=0, return_index=True, return_inverse=True)
        folge = np.argsort(erste)
        rang = np.empty(len(erste), int)
        rang[folge] = np.arange(len(erste))
        for name in ("vertex_colors", "vertex_normals"):
            if getattr(self, "has_" + name)():
                setattr(self, name, Vector3dVector(np.asarray(getattr(self, name))[erste[folge]]))
        self.vertices = Vector3dVector(np.asarray(self.vertices)[erste[folge]])
        self.triangles = Vector3iVector(rang[zurueck.ravel()][np.asarray(self.triangles)])
        return self

    # Grundkörper
    @staticmethod
    def create_box(width=1.0, height=1.0, depth=1.0):
        ecken = np.array([[x, y, z] for y in (0, 1) for z in (0, 1) for x in (0, 1)], float)
        d = [[4, 7, 5], [4, 6, 7], [0, 2, 4], [2, 6, 4], [0, 1, 2], [1, 3, 2],
             [1, 5, 7], [1, 7, 3], [2, 3, 7], [2, 7, 6], [0, 4, 1], [1, 4, 5]]
        netz = TriangleMesh(Vector3dVector(ecken * (width, height, depth)), Vector3iVector(d))
        return netz._nach_aussen()

    def _nach_aussen(self):
        a = np.asarray(self.vertices)[np.asarray(self.triangles)[:, 0]]
        n = self._kreuz()
        mitte = (self.get_min_bound() + self.get_max_bound()) / 2
        d = np.asarray(self.triangles)
        falsch = ((a - mitte) * n).sum(1) < 0
        d[falsch] = d[falsch][:, ::-1]
        return self

    @staticmethod
    def _drehkoerper(profil, teile):
        """Dreht ein Profil aus (Radius, Höhe) um die z-Achse. Enden liegen auf der Achse."""
        w = np.arange(teile) * 2 * np.pi / teile
        ecken = [[0, 0, profil[0][1]], [0, 0, profil[-1][1]]]
        for r, z in profil[1:-1]:
            ecken += np.column_stack([r * np.cos(w), r * np.sin(w), np.full(teile, z)]).tolist()
        ringe, d = len(profil) - 2, []
        for j in range(teile):
            k = (j + 1) % teile
            d += [[0, 2 + j, 2 + k], [1, 2 + (ringe - 1) * teile + k, 2 + (ringe - 1) * teile + j]]
            for i in range(ringe - 1):
                a, b = 2 + i * teile, 2 + (i + 1) * teile
                d += [[a + j, b + j, b + k], [a + j, b + k, a + k]]
        return TriangleMesh(Vector3dVector(ecken), Vector3iVector(d))

    @staticmethod
    def create_sphere(radius=1.0, resolution=20):
        w = np.linspace(0, np.pi, int(resolution) + 1)
        return TriangleMesh._drehkoerper(list(zip(radius * np.sin(w), radius * np.cos(w))), 2 * int(resolution))

    @staticmethod
    def create_cylinder(radius=1.0, height=2.0, resolution=20, split=4):
        h = height / 2
        ringe = [(radius, z) for z in np.linspace(h, -h, int(split) + 1)]
        return TriangleMesh._drehkoerper([(0, h), *ringe, (0, -h)], int(resolution))

    @staticmethod
    def create_cone(radius=1.0, height=2.0, resolution=20, split=1):
        ringe = [(radius * t, height * (1 - t)) for t in np.linspace(0, 1, int(split) + 1)[1:]]
        return TriangleMesh._drehkoerper([(0, height), *ringe, (0, 0)], int(resolution))

    @staticmethod
    def create_coordinate_frame(size=1.0, origin=(0.0, 0.0, 0.0)):
        """Achsenkreuz: x ist rot, y ist grün, z ist blau."""
        netz = TriangleMesh.create_sphere(0.06 * size, 10).paint_uniform_color([0.5, 0.5, 0.5])
        drehung = {0: [0, np.pi / 2, 0], 1: [-np.pi / 2, 0, 0], 2: [0, 0, 0]}
        for i, winkel in drehung.items():
            stab = TriangleMesh.create_cylinder(0.035 * size, 0.8 * size).translate([0, 0, 0.4 * size])
            spitze = TriangleMesh.create_cone(0.06 * size, 0.2 * size).translate([0, 0, 0.8 * size])
            pfeil = (stab + spitze).rotate(get_rotation_matrix_from_xyz(winkel), center=(0, 0, 0))
            netz += pfeil.paint_uniform_color(np.eye(3)[i])
        netz.compute_vertex_normals()
        return netz.translate(origin)


__getattr__ = modul_grenze("o3d.geometry", __all__)
