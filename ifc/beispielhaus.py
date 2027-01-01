"""Erzeugt public/beispielhaus.ifc, das Beispielmodell der IFC-Modell-Umgebung.

Nur nötig, wenn sich das Haus ändern soll. Aufruf: pip install ifcopenshell, dann python ifc/beispielhaus.py
"""

from pathlib import Path

import ifcopenshell
import ifcopenshell.api
import numpy as np

ZIEL = Path(__file__).parent / "public" / "beispielhaus.ifc"
L, B, H, D = 10.0, 8.0, 2.75, 0.365  # Länge, Breite, Geschosshöhe ohne Decke, Außenwanddicke
DECKE = 0.2

api = ifcopenshell.api.run
f = api("project.create_file", version="IFC4")
projekt = api("root.create_entity", f, ifc_class="IfcProject", name="Beispielhaus")
api("unit.assign_unit", f, length={"is_metric": True, "raw": "METERS"})
modell = api("context.add_context", f, context_type="Model")
koerper = api("context.add_context", f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=modell)


def teil(klasse, name, eltern):
    t = api("root.create_entity", f, ifc_class=klasse, name=name)
    api("aggregate.assign_object", f, products=[t], relating_object=eltern)
    return t


def lage(x, y, z, winkel=0.0):
    c, s = np.cos(np.radians(winkel)), np.sin(np.radians(winkel))
    return np.array([[c, -s, 0, x], [s, c, 0, y], [0, 0, 1, z], [0, 0, 0, 1.0]])


grundstueck = teil("IfcSite", "Grundstück", projekt)
haus = teil("IfcBuilding", "Einfamilienhaus", grundstueck)
GESCHOSSE = {}
for name, hoehe in [("Erdgeschoss", 0.0), ("Obergeschoss", H + DECKE), ("Dach", 2 * (H + DECKE))]:
    g = teil("IfcBuildingStorey", name, haus)
    g.Elevation = hoehe
    api("geometry.edit_object_placement", f, product=g, matrix=lage(0, 0, hoehe))
    GESCHOSSE[name] = g


def farbe(name, r, g, b, durchsichtig=0.0):
    stil = api("style.add_style", f, name=name)
    api("style.add_surface_style", f, style=stil, ifc_class="IfcSurfaceStyleShading",
        attributes={"SurfaceColour": {"Name": None, "Red": r, "Green": g, "Blue": b}, "Transparency": durchsichtig})
    return stil


PUTZ, INNEN, BETON, ZIEGEL = farbe("Putz", .93, .90, .84), farbe("Innenwand", .97, .97, .95), farbe("Beton", .66, .67, .68), farbe("Ziegel", .70, .34, .26)
HOLZ, GLAS, RAHMEN = farbe("Holz", .62, .43, .27), farbe("Glas", .55, .75, .88, .6), farbe("Rahmen", .25, .28, .31)
STOFFE = {n: api("material.add_material", f, name=n, category=k) for n, k in [
    ("Ziegelmauerwerk", "brick"), ("Kalksandstein", "block"), ("Stahlbeton C25/30", "concrete"), ("Brettschichtholz GL24h", "wood"), ("Dachziegel auf Holz", "wood")]}


def punkt(*x):
    return f.createIfcCartesianPoint(tuple(map(float, x)))


def richtung(*x):
    return f.createIfcDirection(tuple(map(float, x)))


def koerper_aus(punkte, hoehe, achsen=None, start=(0, 0, 0)):
    """Zieht ein Vieleck in die Höhe. achsen: Richtung der Höhe und der x-Achse"""
    profil = f.createIfcArbitraryClosedProfileDef("AREA", None, f.createIfcPolyline([punkt(*p) for p in [*punkte, punkte[0]]]))
    z, x = achsen or ((0, 0, 1), (1, 0, 0))
    return f.createIfcExtrudedAreaSolid(profil, f.createIfcAxis2Placement3D(punkt(*start), richtung(*z), richtung(*x)), richtung(0, 0, 1), float(hoehe))


def quader(x, y, z, start=(0, 0, 0)):
    return koerper_aus([(0, 0), (x, 0), (x, y), (0, y)], z, start=start)


def bauteil(klasse, name, geschoss, formen, wo, stoff=None, satz=None, mengen=None, art=None):
    """formen: Liste aus Körper und Farbe"""
    t = api("root.create_entity", f, ifc_class=klasse, name=name, predefined_type=art)
    for form, stil in formen:
        f.createIfcStyledItem(form, [stil], None)
    form = f.createIfcShapeRepresentation(koerper, "Body", "SweptSolid", [x for x, _ in formen])
    api("geometry.assign_representation", f, product=t, representation=form)
    api("geometry.edit_object_placement", f, product=t, matrix=wo)
    api("spatial.assign_container", f, products=[t], relating_structure=GESCHOSSE[geschoss])
    if stoff:
        api("material.assign_material", f, products=[t], type="IfcMaterial", material=STOFFE[stoff])
    kurz = klasse[3:]
    if satz:
        api("pset.edit_pset", f, pset=api("pset.add_pset", f, product=t, name=f"Pset_{kurz}Common"), properties=satz)
    if mengen:
        api("pset.edit_qto", f, qto=api("pset.add_qto", f, product=t, name=f"Qto_{kurz}BaseQuantities"), properties=mengen)
    return t


def wand(name, geschoss, laenge, dicke, x, y, winkel, aussen, oeffnungen=()):
    """oeffnungen: Art, Abstand vom Anfang der Wand, Breite, Höhe, Brüstung"""
    z = GESCHOSSE[geschoss].Elevation
    wo = lage(x, y, z, winkel)
    flaeche = laenge * H
    loch = sum(b * h for _, _, b, h, _ in oeffnungen)
    w = bauteil("IfcWall", name, geschoss, [(quader(laenge, dicke, H), PUTZ if aussen else INNEN)], wo, "Ziegelmauerwerk" if aussen else "Kalksandstein",
                {"IsExternal": aussen, "LoadBearing": aussen or dicke > .15, "FireRating": "F90" if aussen else "F30", "ThermalTransmittance": .23 if aussen else 1.9},
                {"Length": laenge, "Width": dicke, "Height": H, "GrossSideArea": flaeche, "NetSideArea": round(flaeche - loch, 3), "NetVolume": round((flaeche - loch) * dicke, 3)}, "SOLIDWALL")
    for nr, (art, ab, b, h, bruestung) in enumerate(oeffnungen, 1):
        dort = wo @ lage(ab, 0, bruestung)
        o = api("root.create_entity", f, ifc_class="IfcOpeningElement", name=f"Öffnung {nr} in {name}", predefined_type="OPENING")
        api("geometry.assign_representation", f, product=o, representation=f.createIfcShapeRepresentation(koerper, "Body", "SweptSolid", [quader(b, dicke + .2, h, (0, -.1, 0))]))
        api("geometry.edit_object_placement", f, product=o, matrix=dort)
        api("feature.add_feature", f, feature=o, element=w)
        r, t, v = .07, .08, dicke / 2 - .04  # Rahmen: Breite, Tiefe, Abstand von außen
        if art == "Fenster":
            formen = [(quader(b, t, r, (0, v, 0)), RAHMEN), (quader(b, t, r, (0, v, h - r)), RAHMEN), (quader(r, t, h - 2 * r, (0, v, r)), RAHMEN),
                      (quader(r, t, h - 2 * r, (b - r, v, r)), RAHMEN), (quader(b - 2 * r, .03, h - 2 * r, (r, v + .025, r)), GLAS)]
            e = bauteil("IfcWindow", f"Fenster {nr} in {name}", geschoss, formen, dort, None,
                        {"IsExternal": True, "ThermalTransmittance": .9, "FireRating": "ohne"}, {"Width": b, "Height": h, "Area": round(b * h, 3)}, "WINDOW")
        else:
            e = bauteil("IfcDoor", f"{art} in {name}", geschoss, [(quader(b, .06, h, (0, v, 0)), HOLZ)], dort, None,
                        {"IsExternal": aussen, "FireExit": aussen, "FireRating": "ohne"}, {"Width": b, "Height": h, "Area": round(b * h, 3)}, "DOOR")
        e.OverallWidth, e.OverallHeight = b, h
        api("feature.add_filling", f, opening=o, element=e)


def platte(name, geschoss, z, dicke, art, rand=0.0):
    x, y = L + 2 * rand, B + 2 * rand
    bauteil("IfcSlab", name, geschoss, [(quader(x, y, dicke), BETON)], lage(-rand, -rand, z), "Stahlbeton C25/30",
            {"IsExternal": art == "BASESLAB", "LoadBearing": True, "FireRating": "F90"},
            {"Width": dicke, "GrossArea": round(x * y, 3), "GrossVolume": round(x * y * dicke, 3)}, art)


platte("Bodenplatte", "Erdgeschoss", -.25, .25, "BASESLAB", .15)
for geschoss, kurz in [("Erdgeschoss", "EG"), ("Obergeschoss", "OG")]:
    unten = kurz == "EG"
    fenster = lambda ab, b=1.5: ("Fenster", ab, b, 1.35, .9)  # noqa: E731
    wand(f"Außenwand Süd {kurz}", geschoss, L, D, 0, 0, 0, True, [("Haustür", 1.2, 1.1, 2.2, 0), fenster(4), fenster(7)] if unten else [fenster(1.2), fenster(4), fenster(7)])
    wand(f"Außenwand Ost {kurz}", geschoss, B - 2 * D, D, L, D, 90, True, [fenster(2.8, 2.0)])
    wand(f"Außenwand Nord {kurz}", geschoss, L, D, L, B, 180, True, [("Fenster", 1.5, 3.0, 2.2, 0), fenster(6.5)] if unten else [fenster(1.5), fenster(6.5)])
    wand(f"Außenwand West {kurz}", geschoss, B - 2 * D, D, 0, B - D, 270, True, [fenster(1.2, 1.0)])
    wand(f"Innenwand längs {kurz}", geschoss, L - 2 * D, .175, D, 4.2, 0, False, [("Zimmertür", 1.0, .9, 2.05, 0), ("Zimmertür", 7.0, .9, 2.05, 0)])
    wand(f"Innenwand quer {kurz}", geschoss, 4.2 - D, .115, 3.6, D, 90, False, [("Zimmertür", 1.6, .9, 2.05, 0)])
platte("Decke über Erdgeschoss", "Erdgeschoss", H, DECKE, "FLOOR")
platte("Decke über Obergeschoss", "Obergeschoss", 2 * H + DECKE, DECKE, "FLOOR")

stufen, steig = 15, (H + DECKE) / 15
bauteil("IfcStair", "Treppe", "Erdgeschoss", [(quader(.27, 1.0, steig * (i + 1), (i * .27, 0, 0)), HOLZ) for i in range(stufen - 1)], lage(4.1, 3.1, 0), "Brettschichtholz GL24h",
        {"NumberOfRiser": stufen, "NumberOfTreads": stufen - 1, "RiserHeight": round(steig, 3), "TreadLength": .27}, None, "STRAIGHT_RUN_STAIR")

for i, x in enumerate([.9, 2.6], 1):
    bauteil("IfcColumn", f"Stütze {i} am Vordach", "Erdgeschoss", [(quader(.14, .14, 2.45), HOLZ)], lage(x - .07, -1.5, 0), "Brettschichtholz GL24h",
            {"IsExternal": True, "LoadBearing": True, "FireRating": "F30"}, {"Length": 2.45, "CrossSectionArea": .0196, "NetVolume": .048}, "COLUMN")
bauteil("IfcBeam", "Träger am Vordach", "Erdgeschoss", [(quader(2.2, .14, .2), HOLZ)], lage(.65, -1.5, 2.45), "Brettschichtholz GL24h",
        {"IsExternal": True, "LoadBearing": True, "FireRating": "F30", "Span": 1.7}, {"Length": 2.2, "CrossSectionArea": .028, "NetVolume": .062}, "BEAM")
bauteil("IfcSlab", "Vordach", "Erdgeschoss", [(quader(2.4, 1.7, .1), BETON)], lage(.55, -1.7, 2.65), "Stahlbeton C25/30",
        {"IsExternal": True, "LoadBearing": False}, {"Width": .1, "GrossArea": 4.08, "GrossVolume": .408}, "ROOF")

# Satteldach: zwei Flächen und zwei Giebel, der First läuft in Längsrichtung
oben, neigung, ueber, dick = 2 * (H + DECKE), np.radians(35), .5, .25
first = oben + np.tan(neigung) * B / 2
tief = (B / 2 + ueber) / np.cos(neigung)
for name, seite in [("Dachfläche Süd", 1), ("Dachfläche Nord", -1)]:
    traufe = -ueber if seite > 0 else B + ueber
    hoch = oben - np.tan(neigung) * ueber
    # Querschnitt in der Ebene quer zum First, in Längsrichtung gezogen
    senkrecht = dick / np.cos(neigung)
    quer = [(traufe, hoch), (B / 2, first), (B / 2, first + senkrecht), (traufe, hoch + senkrecht)]
    bauteil("IfcSlab", name, "Dach", [(koerper_aus(quer, L + 2 * ueber, ((1, 0, 0), (0, 1, 0)), (-ueber, 0, 0)), ZIEGEL)], lage(0, 0, 0), "Dachziegel auf Holz",
            {"IsExternal": True, "LoadBearing": True, "FireRating": "F30", "PitchAngle": round(float(neigung), 4), "ThermalTransmittance": .18},
            {"Width": dick, "GrossArea": round(tief * (L + 2 * ueber), 3), "GrossVolume": round(tief * (L + 2 * ueber) * dick, 3)}, "ROOF")
for name, x in [("Giebel West", 0), ("Giebel Ost", L - D)]:
    bauteil("IfcWall", name, "Dach", [(koerper_aus([(0, oben), (B, oben), (B / 2, first)], D, ((1, 0, 0), (0, 1, 0)), (x, 0, 0)), PUTZ)], lage(0, 0, 0), "Ziegelmauerwerk",
            {"IsExternal": True, "LoadBearing": True, "FireRating": "F90", "ThermalTransmittance": .23},
            {"Width": D, "GrossSideArea": round(B * (first - oben) / 2, 3), "NetVolume": round(B * (first - oben) / 2 * D, 3)}, "SOLIDWALL")

for name, geschoss, x, y, b, t in [("Wohnen und Essen", "Erdgeschoss", D, 4.375, L - 2 * D, B - D - 4.375), ("Diele", "Erdgeschoss", D, D, 3.12, 4.2 - D), ("Küche", "Erdgeschoss", 3.6, D, L - D - 3.6, 4.2 - D),
                                   ("Schlafen", "Obergeschoss", D, 4.375, L - 2 * D, B - D - 4.375), ("Bad", "Obergeschoss", D, D, 3.12, 4.2 - D), ("Arbeiten", "Obergeschoss", 3.6, D, L - D - 3.6, 4.2 - D)]:
    r = api("root.create_entity", f, ifc_class="IfcSpace", name=name, predefined_type="INTERNAL")
    api("aggregate.assign_object", f, products=[r], relating_object=GESCHOSSE[geschoss])
    api("geometry.assign_representation", f, product=r, representation=f.createIfcShapeRepresentation(koerper, "Body", "SweptSolid", [quader(b, t, H)]))
    api("geometry.edit_object_placement", f, product=r, matrix=lage(x, y, GESCHOSSE[geschoss].Elevation))
    api("pset.edit_qto", f, qto=api("pset.add_qto", f, product=r, name="Qto_SpaceBaseQuantities"), properties={"NetFloorArea": round(b * t, 2), "Height": H})

f.header.file_name.name = ZIEL.name
ZIEL.parent.mkdir(exist_ok=True)
f.write(str(ZIEL))
print(f"{ZIEL.name}: {len(f.by_type('IfcElement'))} Bauteile, {ZIEL.stat().st_size / 1000:.0f} kB")
