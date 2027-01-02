"""Die Knöpfe an der Zelle: dieselbe Zelle „Im Parcours“ oder „Auf dem Roboter“.

Die Bench bestellt das Ziel kurz vorher mit naechste(). Es gilt nur für genau diese Zelle und nur einmal. Jede andere,
auch dieselbe später mit Umschalt + Enter, fährt virtuell. Steht in der Zelle kein fahren(), fährt die letzte Funktion,
die nur bot erwartet.
"""

from __future__ import annotations

import ast

PARCOURS, ROBOTER = "parcours", "roboter"
jetzt = PARCOURS  # Ziel der Zelle, die gerade läuft
_bestellt: tuple[str, str] | None = None


def _programm(baum: ast.Module) -> str | None:
    """Der Name der letzten Funktion wie run(bot)."""
    for teil in reversed(baum.body):
        if isinstance(teil, ast.FunctionDef):
            a = teil.args
            alle = a.posonlyargs + a.args
            if len(alle) - len(a.defaults) == 1 and not any(d is None for d in a.kw_defaults) and (teil.name == "run" or alle[0].arg == "bot"):
                return teil.name
    return None


class _Weiche(ast.NodeTransformer):
    """IPython zeigt ihr jede Zelle, bevor sie läuft."""

    def visit(self, baum):
        global jetzt, _bestellt
        jetzt, bestellt, _bestellt = PARCOURS, _bestellt, None
        if not bestellt or not isinstance(baum, ast.Module) or ast.dump(baum) != bestellt[1]:
            return baum
        jetzt = bestellt[0]
        if not any(isinstance(t, ast.Call) and isinstance(t.func, ast.Name) and t.func.id == "fahren" for t in ast.walk(baum)) and (name := _programm(baum)):
            ruf = ast.parse(f"__import__('raspbot').fahren({name})").body[0]
            for t in ast.walk(ruf):
                if hasattr(t, "lineno"):
                    t.lineno = t.end_lineno = baum.body[-1].end_lineno
            baum.body.append(ruf)
        return baum


def naechste(wohin: str | None, zelle: str = "") -> None:
    """Die nächste Zelle mit genau diesem Inhalt fährt dort. None nimmt die Bestellung zurück."""
    global _bestellt
    from IPython import get_ipython

    shell = get_ipython()
    if not any(isinstance(t, _Weiche) for t in shell.ast_transformers):
        shell.ast_transformers.append(_Weiche())
    _bestellt = None
    if wohin:
        try:
            _bestellt = (wohin, ast.dump(ast.parse(shell.transform_cell(zelle))))
        except SyntaxError:
            pass  # die Meldung zeigt gleich die Zelle selbst
