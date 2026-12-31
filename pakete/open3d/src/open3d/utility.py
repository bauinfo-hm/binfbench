"""Zahlenlisten wie in open3d.utility."""

import numpy as np

from ._grenzen import modul_grenze

__all__ = ["Vector3dVector", "Vector3iVector", "Vector2iVector", "IntVector", "DoubleVector",
           "VerbosityLevel", "VerbosityContextManager", "set_verbosity_level", "random"]


class _Vektor(np.ndarray):
    _spalten, _art = None, np.float64

    def __new__(cls, werte=()):
        feld = np.array(werte, dtype=cls._art)
        if cls._spalten:
            if feld.size == 0:
                feld = feld.reshape(0, cls._spalten)
            if feld.ndim != 2 or feld.shape[1] != cls._spalten:
                raise RuntimeError(f"{cls.__name__} braucht eine Tabelle mit {cls._spalten} Spalten, "
                                   f"bekommen hat es die Form {feld.shape}.")
        elif feld.ndim != 1:
            raise RuntimeError(f"{cls.__name__} braucht eine einfache Zahlenreihe, bekommen hat es die Form {feld.shape}.")
        return np.ascontiguousarray(feld).view(cls)

    def __bool__(self):
        return bool(self.any()) if self.ndim == 0 else len(self) > 0

    def __repr__(self):
        return f"{type(self).__name__} mit {len(self)} Einträgen" if self.ndim else str(self[()])


class Vector3dVector(_Vektor):
    _spalten = 3


class Vector3iVector(_Vektor):
    _spalten, _art = 3, np.int32


class Vector2iVector(_Vektor):
    _spalten, _art = 2, np.int32


class IntVector(_Vektor):
    _art = np.int32


class DoubleVector(_Vektor):
    pass


class VerbosityLevel:
    Error, Warning, Info, Debug = range(4)


def set_verbosity_level(verbosity_level):
    """Ohne Wirkung: Die Browser-Fassung gibt keine Zwischenmeldungen aus."""


class VerbosityContextManager:
    def __init__(self, level):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *fehler):
        return False


class random:
    """Zufall mit festem Startwert, damit Ergebnisse wiederholbar sind."""

    _quelle = np.random.default_rng()

    @staticmethod
    def seed(seed):
        random._quelle = np.random.default_rng(seed)


__getattr__ = modul_grenze("o3d.utility", __all__)
