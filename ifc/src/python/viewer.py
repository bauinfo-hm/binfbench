"""Zeigt Ergebnisse aus Python direkt im Modell daneben.

    viewer.faerben(waende, "rot")              Bauteile einfärben
    viewer.faerben({"tragend": a, "nicht": b}) mehrere Gruppen mit Legende
    viewer.faerben_nach(waende, funktion)      Farbe nach einem Wert
    viewer.waehlen(waende)                     auswählen und hinsehen
    viewer.nur_zeigen(waende)                  alles andere ausblenden
    viewer.ausblenden(waende)
    viewer.beschriften(waende, funktion)       Text an Bauteile heften
    viewer.auswahl(modell)                     was im Modell angeklickt ist
    viewer.zuruecksetzen()                     alles wie am Anfang
"""
import json as _json

import _bruecke

_FARBEN = {
    "rot": "#d62728", "red": "#d62728", "gruen": "#2ca02c", "grün": "#2ca02c", "green": "#2ca02c", "blau": "#1f77b4", "blue": "#1f77b4",
    "gelb": "#f0c419", "yellow": "#f0c419", "orange": "#e69f00", "lila": "#9467bd", "violett": "#9467bd", "purple": "#9467bd",
    "rosa": "#e377c2", "pink": "#e377c2", "braun": "#8c564b", "brown": "#8c564b", "grau": "#9a9aa0", "gray": "#9a9aa0", "grey": "#9a9aa0",
    "schwarz": "#222222", "black": "#222222", "weiss": "#f5f5f5", "weiß": "#f5f5f5", "white": "#f5f5f5", "tuerkis": "#17becf", "türkis": "#17becf", "cyan": "#17becf",
}
_REIHE = ["#0072b2", "#e69f00", "#009e73", "#cc79a7", "#56b4e9", "#d55e00", "#f0e442", "#7a5195", "#8c564b", "#17becf", "#bcbd22", "#555555"]
_STUFEN = ["#440154", "#3b528b", "#21918c", "#5ec962", "#fde725"]


def _farbe(f):
    if isinstance(f, (tuple, list)) and len(f) in (3, 4):
        zahlen = [float(x) for x in f[:3]]
        if max(zahlen) <= 1:
            zahlen = [x * 255 for x in zahlen]
        return "#" + "".join(f"{max(0, min(255, round(x))):02x}" for x in zahlen)
    text = str(f).strip().lower()
    if text in _FARBEN:
        return _FARBEN[text]
    ziffern = text.removeprefix("#")
    if text.startswith("#") and len(ziffern) in (3, 6) and all(z in "0123456789abcdef" for z in ziffern):
        return "#" + (ziffern if len(ziffern) == 6 else "".join(z * 2 for z in ziffern))
    raise ValueError(f"Die Farbe {f!r} kenne ich nicht. Nimm einen Namen wie \"rot\" oder \"blau\" oder einen Wert wie \"#ff8800\".")


def _liste(bauteile):
    """Ein Bauteil oder mehrere. Geschosse stehen für ihren Inhalt, Typen für alle Bauteile dieses Typs."""
    from ifcopenshell import entity_instance

    if bauteile is None:
        return []
    if isinstance(bauteile, entity_instance):
        bauteile = [bauteile]
    elif isinstance(bauteile, str):
        raise TypeError("Hier gehören Bauteile hinein, kein Text. Hol sie zum Beispiel mit modell.by_type(\"IfcWall\").")
    aus = []
    for b in bauteile:
        if not isinstance(b, entity_instance):
            raise TypeError(f"Hier gehören Bauteile hinein, {b!r} ist keines.")
        if b.is_a("IfcTypeObject"):
            import ifcopenshell.util.element as element
            aus += element.get_types(b)
        elif b.is_a("IfcObjectDefinition") and not b.is_a("IfcSpace") and (b.is_a("IfcProject") or b.is_a("IfcSpatialStructureElement") or b.is_a("IfcSpatialElement")):
            import ifcopenshell.util.element as element
            aus += [x for x in element.get_decomposition(b) if not x.is_a("IfcSpatialStructureElement")]
        elif getattr(b, "GlobalId", None):
            aus.append(b)
            if getattr(b, "Representation", b) is None:  # eine Treppe besteht oft nur aus ihren Läufen
                import ifcopenshell.util.element as element
                aus += element.get_decomposition(b)
        else:
            raise TypeError(f"{b.is_a()} ist kein Bauteil und hat keine GlobalId, deshalb ist es im Modell nicht zu sehen.")
    return aus


def _ids(bauteile):
    return [b.GlobalId for b in _liste(bauteile)]


def _senden(befehl, **mehr):
    _bruecke.senden(_json.dumps({"befehl": befehl, **mehr}))


def faerben(bauteile, farbe=None, name=None):
    """Färbt Bauteile ein, alles andere wird grau.

    Mehrere Aufrufe im selben Lauf ergänzen sich. Mit einem Dictionary entstehen mehrere Gruppen auf einmal:
    viewer.faerben({"tragend": tragende, "nicht tragend": andere})
    """
    if isinstance(bauteile, dict):
        farben = farbe if isinstance(farbe, dict) else {}
        gruppen = [{"name": str(n), "farbe": _farbe(farben.get(n, _REIHE[i % len(_REIHE)])), "ids": _ids(b)} for i, (n, b) in enumerate(bauteile.items())]
    else:
        gruppen = [{"name": str(name or "aus Python"), "farbe": _farbe(farbe or "rot"), "ids": _ids(bauteile)}]
    _senden("faerben", gruppen=gruppen)


def faerben_nach(bauteile, wert):
    """Färbt nach einem Wert. wert ist eine Funktion, zum Beispiel lambda w: w.Name, oder eine Liste mit einem Wert je Bauteil.

    Gleiche Werte bekommen die gleiche Farbe, viele verschiedene Zahlen werden in fünf Stufen geteilt.
    """
    teile = _liste(bauteile)
    werte = [wert(b) for b in teile] if callable(wert) else list(wert)
    if len(werte) != len(teile):
        raise ValueError(f"Es sind {len(teile)} Bauteile, aber {len(werte)} Werte.")
    zahlen = [float(w) for w in werte if isinstance(w, (int, float)) and not isinstance(w, bool) and w == w]
    if len(set(zahlen)) > 8 and all(w is None or w != w or (isinstance(w, (int, float)) and not isinstance(w, bool)) for w in werte):
        von, bis = min(zahlen), max(zahlen)
        weite = (bis - von) / 5 or 1
        namen = [f"{von + i * weite:.4g} bis {von + (i + 1) * weite:.4g}".replace(".", ",") for i in range(5)]
        je = {n: [] for n in namen}
        ohne = []
        for b, w in zip(teile, werte):
            (ohne if w is None or w != w else je[namen[min(4, int((w - von) / weite))]]).append(b)
        faerben(je | ({"ohne Wert": ohne} if ohne else {}), dict(zip(namen, _STUFEN)) | {"ohne Wert": "grau"})
        return
    je = {}
    for b, w in zip(teile, werte):
        je.setdefault("ohne Wert" if w is None else {True: "ja", False: "nein"}[w] if isinstance(w, bool) else str(w), []).append(b)
    faerben(dict(sorted(je.items(), key=lambda x: (x[0] == "ohne Wert", x[0]))), {"ohne Wert": "grau"})


def waehlen(bauteile):
    """Wählt Bauteile aus und holt sie ins Bild. Rechts stehen dann ihre Eigenschaften."""
    _senden("waehlen", ids=_ids(bauteile))


def nur_zeigen(bauteile):
    """Blendet alles andere aus."""
    _senden("nur", ids=_ids(bauteile))


def ausblenden(bauteile):
    _senden("aus", ids=_ids(bauteile))


def einblenden(bauteile=None):
    """Blendet Bauteile wieder ein, auch Räume. Ohne Angabe alles."""
    _senden("ein", ids=None if bauteile is None else _ids(bauteile))


def beschriften(bauteile, text=lambda b: b.Name):
    """Heftet einen Text an jedes Bauteil. text ist ein fester Text oder eine Funktion, zum Beispiel lambda w: w.Name."""
    teile = _liste(bauteile)
    _senden("text", schilder=[[b.GlobalId, str(text(b) if callable(text) else text)] for b in teile[:200]])
    if len(teile) > 200:
        print("Beschriftet sind nur die ersten 200 Bauteile, mehr wäre nicht zu lesen.")


def auswahl(modell):
    """Die Bauteile, die du im Modell angeklickt hast. Mehrere wählst du mit Strg oder ⌘."""
    gefunden = []
    for kennung in _json.loads(_bruecke.auswahl()):
        try:
            gefunden.append(modell.by_guid(kennung))
        except RuntimeError:
            pass  # gehört zu einem anderen Modell
    return gefunden


def zuruecksetzen():
    """Farben, Beschriftungen und Ausgeblendetes zurücknehmen."""
    _senden("zurueck")
