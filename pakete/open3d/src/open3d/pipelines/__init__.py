from .._grenzen import modul_grenze
from . import registration

__getattr__ = modul_grenze("o3d.pipelines", ["registration"])
