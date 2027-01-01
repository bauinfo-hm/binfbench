"""Erzeugt public/beispielhaus-technik.ifc: Heizung, Wasser und Lüftung zum Beispielhaus.

Zum Üben stecken Planungsfehler darin: Ein Fallrohr und ein Lüftungskanal haben keinen Durchbruch, ein Heizkörper steht in
der Wand. Aufruf wie bei beispielhaus.py.
"""

from pathlib import Path

import ifcopenshell
import ifcopenshell.api
import numpy as np

ZIEL = Path(__file__).parent / "public" / "beispielhaus-technik.ifc"
OG = 2.95  # Fußboden im Obergeschoss, wie in beispielhaus.py

api = ifcopenshell.api.run
f = api("project.create_file", version="IFC4")
projekt = api("root.create_entity", f, ifc_class="IfcProject", name="Beispielhaus Haustechnik")
api("unit.assign_unit", f, length={"is_metric": True, "raw": "METERS"})
modell = api("context.add_context", f, context_type="Model")
koerper = api("context.add_context", f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=modell)


def teil(klasse, name, eltern):
    t = api("root.create_entity", f, ifc_class=klasse, name=name)
    api("aggregate.assign_object", f, products=[t], relating_object=eltern)
    return t


haus = teil("IfcBuilding", "Einfamilienhaus", teil("IfcSite", "Grundstück", projekt))
GESCHOSSE = {name: teil("IfcBuildingStorey", name, haus) for name in ["Erdgeschoss", "Obergeschoss"]}
GESCHOSSE["Obergeschoss"].Elevation = OG
GESCHOSSE["Erdgeschoss"].Elevation = 0.0


def farbe(name, r, g, b):
    stil = api("style.add_style", f, name=name)
    api("style.add_surface_style", f, style=stil, ifc_class="IfcSurfaceStyleShading", attributes={"SurfaceColour": {"Name": None, "Red": r, "Green": g, "Blue": b}, "Transparency": 0.0})
    return stil


ROT, BRAUN, SILBER, WEISS = farbe("Heizung", .80, .22, .18), farbe("Abwasser", .55, .38, .22), farbe("Lüftung", .62, .70, .76), farbe("Keramik", .94, .95, .96)
STOFFE = {n: api("material.add_material", f, name=n) for n in ["Kupfer", "Polypropylen", "Stahlblech verzinkt", "Keramik", "Stahl"]}


def punkt(*x):
    return f.createIfcCartesianPoint(tuple(map(float, x)))


def richtung(*x):
    return f.createIfcDirection(tuple(map(float, x)))


def bauteil(klasse, name, geschoss, profil, von, nach, stil, stoff, art=None, satz=None):
    """Zieht ein Profil von einem Punkt zum anderen, in Metern und Koordinaten des Hauses."""
    von, nach = np.array(von, float), np.array(nach, float)
    laenge = float(np.linalg.norm(nach - von))
    z = (nach - von) / laenge
    x = (1, 0, 0) if abs(z[0]) < .9 else (0, 1, 0)
    k = f.createIfcExtrudedAreaSolid(profil, f.createIfcAxis2Placement3D(punkt(*von), richtung(*z), richtung(*x)), richtung(0, 0, 1), laenge)
    f.createIfcStyledItem(k, [stil], None)
    t = api("root.create_entity", f, ifc_class=klasse, name=name, predefined_type=art)
    api("geometry.assign_representation", f, product=t, representation=f.createIfcShapeRepresentation(koerper, "Body", "SweptSolid", [k]))
    api("geometry.edit_object_placement", f, product=t, matrix=np.eye(4))
    api("spatial.assign_container", f, products=[t], relating_structure=GESCHOSSE[geschoss])
    api("material.assign_material", f, products=[t], type="IfcMaterial", material=STOFFE[stoff])
    if satz:
        api("pset.edit_pset", f, pset=api("pset.add_pset", f, product=t, name=f"Pset_{klasse[3:]}TypeCommon"), properties=satz)
    if klasse.endswith("Segment"):
        api("pset.edit_qto", f, qto=api("pset.add_qto", f, product=t, name=f"Qto_{klasse[3:]}BaseQuantities"), properties={"Length": round(laenge, 3)})


rund = lambda d: f.createIfcCircleProfileDef("AREA", None, None, d / 2)  # noqa: E731
eckig = lambda b, t: f.createIfcRectangleProfileDef("AREA", None, None, b, t)  # noqa: E731

# Abwasser: fällt ohne Durchbruch durch die Decke
bauteil("IfcPipeSegment", "Fallrohr DN 100", "Erdgeschoss", rund(.11), (.55, 2.2, .0), (.55, 2.2, OG + .25), BRAUN, "Polypropylen", "RIGIDSEGMENT", {"NominalDiameter": .11})
bauteil("IfcPipeSegment", "Anschluss WC", "Obergeschoss", rund(.1), (.60, 2.2, OG + .15), (1.0, 2.2, OG + .15), BRAUN, "Polypropylen", "RIGIDSEGMENT", {"NominalDiameter": .1})
bauteil("IfcSanitaryTerminal", "WC", "Obergeschoss", eckig(.38, .55), (1.28, 2.2, OG + .01), (1.28, 2.2, OG + .42), WEISS, "Keramik", "TOILETPAN")
bauteil("IfcSanitaryTerminal", "Waschbecken", "Obergeschoss", eckig(.6, .45), (1.2, .65, OG + .7), (1.2, .65, OG + .88), WEISS, "Keramik", "WASHHANDBASIN")
bauteil("IfcSanitaryTerminal", "Badewanne", "Obergeschoss", eckig(.75, 1.7), (2.95, 3.2, OG + .01), (2.95, 3.2, OG + .56), WEISS, "Keramik", "BATH")

# Heizung: Der Heizkörper in der Küche steht halb in der Wand.
bauteil("IfcBoiler", "Heizkessel", "Erdgeschoss", eckig(.6, .6), (.75, 3.3, .01), (.75, 3.3, 1.4), WEISS, "Stahl", "WATER")
for name, geschoss, x, y, unten in [("Heizkörper Wohnen links", "Erdgeschoss", 2.75, 7.55, .12), ("Heizkörper Küche", "Erdgeschoss", 3.62, 1.0, .12), ("Heizkörper Arbeiten", "Obergeschoss", 7.75, .45, OG + .12), ("Heizkörper Schlafen", "Obergeschoss", 7.75, 7.55, OG + .12)]:
    quer = name.endswith("Küche")
    bauteil("IfcSpaceHeater", name, geschoss, eckig(.1, .9) if quer else eckig(1.1, .1), (x, y, unten), (x, y, unten + .6), WEISS, "Stahl", "RADIATOR")
for name, y in [("Vorlauf", 4.12), ("Rücklauf", 4.04)]:
    bauteil("IfcPipeSegment", f"{name} Heizung", "Erdgeschoss", rund(.028), (1.1, y, 2.6), (3.55, y, 2.6), ROT, "Kupfer", "RIGIDSEGMENT", {"NominalDiameter": .028})

# Lüftung: Der Kanal kreuzt die tragende Innenwand, der Durchbruch fehlt im Architekturmodell.
bauteil("IfcDuctSegment", "Abluftkanal", "Obergeschoss", eckig(.3, .2), (2.0, 1.2, OG + 2.55), (2.0, 6.4, OG + 2.55), SILBER, "Stahlblech verzinkt", "RIGIDSEGMENT", {"NominalDiameterOrWidth": .3, "NominalHeight": .2})
bauteil("IfcAirTerminal", "Abluftventil Bad", "Obergeschoss", eckig(.2, .2), (2.0, 1.4, OG + 2.40), (2.0, 1.4, OG + 2.445), WEISS, "Stahlblech verzinkt", "DIFFUSER")
bauteil("IfcAirTerminal", "Abluftventil Schlafen", "Obergeschoss", eckig(.2, .2), (2.0, 6.0, OG + 2.40), (2.0, 6.0, OG + 2.445), WEISS, "Stahlblech verzinkt", "DIFFUSER")

f.header.file_name.name = ZIEL.name
f.write(str(ZIEL))
print(f"{ZIEL.name}: {len(f.by_type('IfcElement'))} Bauteile, {ZIEL.stat().st_size / 1000:.0f} kB")
