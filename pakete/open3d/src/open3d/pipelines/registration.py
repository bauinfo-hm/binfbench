"""Zwei Punktwolken aufeinander ausrichten (ICP) wie in open3d.pipelines.registration."""

import numpy as np
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation

from .._grenzen import Begrenzt, modul_grenze
from ..utility import Vector2iVector

__all__ = ["registration_icp", "evaluate_registration", "RegistrationResult", "ICPConvergenceCriteria",
           "TransformationEstimationPointToPoint", "TransformationEstimationPointToPlane"]


class ICPConvergenceCriteria(Begrenzt):
    relative_fitness, relative_rmse, max_iteration = 1e-6, 1e-6, 30

    def __init__(self, relative_fitness=1e-6, relative_rmse=1e-6, max_iteration=30):
        self.relative_fitness, self.relative_rmse = float(relative_fitness), float(relative_rmse)
        self.max_iteration = int(max_iteration)


class RegistrationResult(Begrenzt):
    transformation, fitness, inlier_rmse, correspondence_set = np.eye(4), 0.0, 0.0, None

    def __init__(self, transformation=None):
        self.transformation = np.eye(4) if transformation is None else np.array(transformation, float)
        self.correspondence_set = Vector2iVector()

    def __repr__(self):
        return (f"RegistrationResult with fitness={self.fitness:e}, inlier_rmse={self.inlier_rmse:e}, "
                f"and correspondence_set size of {len(self.correspondence_set)}\n"
                "Access transformation to get result.")


class TransformationEstimationPointToPoint(Begrenzt):
    with_scaling = False

    def __init__(self, with_scaling=False):
        self.with_scaling = bool(with_scaling)

    def _schritt(self, p, q, normalen):
        mp, mq = p.mean(0), q.mean(0)
        U, S, Vt = np.linalg.svd((q - mq).T @ (p - mp) / len(p))
        D = np.diag([1, 1, np.sign(np.linalg.det(U) * np.linalg.det(Vt))])
        R = U @ D @ Vt
        s = (S * np.diag(D)).sum() / ((p - mp) ** 2).sum(1).mean() if self.with_scaling else 1.0
        T = np.eye(4)
        T[:3, :3], T[:3, 3] = s * R, mq - s * R @ mp
        return T


class TransformationEstimationPointToPlane(Begrenzt):
    def _schritt(self, p, q, normalen):
        mitte = q.mean(0)  # bei großen Koordinaten bleibt die Rechnung so genau
        A = np.column_stack([np.cross(p - mitte, normalen), normalen])
        x = np.linalg.lstsq(A.T @ A, -A.T @ ((p - q) * normalen).sum(1), rcond=None)[0]
        T = np.eye(4)
        T[:3, :3] = Rotation.from_euler("xyz", x[:3]).as_matrix()
        T[:3, 3] = x[3:] + mitte - T[:3, :3] @ mitte
        return T


def _bewerten(p, baum, abstand, T):
    d, j = baum.query(p, distance_upper_bound=abstand)
    i = np.flatnonzero(np.isfinite(d))
    erg = RegistrationResult(T)
    if len(i):
        erg.fitness, erg.inlier_rmse = len(i) / len(p), float(np.sqrt((d[i] ** 2).mean()))
        erg.correspondence_set = Vector2iVector(np.column_stack([i, j[i]]))
    return erg


def _bewegt(source, T):
    return np.asarray(source.points) @ T[:3, :3].T + T[:3, 3]


def evaluate_registration(source, target, max_correspondence_distance, transformation=np.eye(4)):
    """fitness: Anteil der Punkte mit Partner. inlier_rmse: mittlerer Abstand dieser Paare."""
    T = np.asarray(transformation, float)
    return _bewerten(_bewegt(source, T), cKDTree(np.asarray(target.points)), max_correspondence_distance, T)


def registration_icp(source, target, max_correspondence_distance, init=np.eye(4), estimation_method=None, criteria=None):
    """Schiebt und dreht source schrittweise auf target."""
    methode = estimation_method or TransformationEstimationPointToPoint()
    regeln = criteria or ICPConvergenceCriteria()
    normalen = None
    if isinstance(methode, TransformationEstimationPointToPlane):
        if not target.has_normals():
            raise RuntimeError("Punkt-zu-Ebene braucht Normalen. Rufe zuerst target.estimate_normals() auf.")
        normalen = np.asarray(target.normals)
    T = np.array(init, float)
    ziel = np.asarray(target.points)
    baum, p = cKDTree(ziel), _bewegt(source, T)
    stand = _bewerten(p, baum, max_correspondence_distance, T)
    for _ in range(regeln.max_iteration):
        paare = np.asarray(stand.correspondence_set)
        if len(paare) < 3:
            break
        i, j = paare.T
        schritt = methode._schritt(p[i], ziel[j], None if normalen is None else normalen[j])
        T = schritt @ T
        p = p @ schritt[:3, :3].T + schritt[:3, 3]
        vorher, stand = stand, _bewerten(p, baum, max_correspondence_distance, T)
        if (abs(vorher.fitness - stand.fitness) < regeln.relative_fitness
                and abs(vorher.inlier_rmse - stand.inlier_rmse) < regeln.relative_rmse):
            break
    return stand


__getattr__ = modul_grenze("o3d.pipelines.registration", __all__)
