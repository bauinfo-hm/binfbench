"""Erzeugt public/beispielhaus-v02.ifc, die umgeplante Fassung des Beispielhauses zum Vergleichen.

Nur nötig, wenn sich das Haus ändert. Aufruf nach beispielhaus.py: python ifc/beispielfassung.py
Die GlobalIds bleiben gleich, sonst ließen sich die Fassungen nicht vergleichen.
"""

from pathlib import Path

import ifcopenshell
import ifcopenshell.api
import ifcopenshell.util.element as el
import ifcopenshell.util.placement as ort

HIER = Path(__file__).parent / "public"
api = ifcopenshell.api.run
f = ifcopenshell.open(HIER / "beispielhaus.ifc")


def teil(name):
    (t,) = [x for x in f.by_type("IfcObject") if x.Name == name]
    return t


def verschieben(t, x=0.0, y=0.0, z=0.0):
    m = ort.get_local_placement(t.ObjectPlacement)
    m[:3, 3] += (x, y, z)
    api("geometry.edit_object_placement", f, product=t, matrix=m)


def eigenschaft(t, satz, **werte):
    api("pset.edit_pset", f, pset=f.by_id(el.get_pset(t, satz)["id"]), properties=werte)


# 1. Die Diele wird größer: Innenwand samt Tür einen halben Meter nach Osten, die Räume wachsen und schrumpfen mit
verschieben(teil("Innenwand quer EG"), x=.5)
verschieben(teil("Zimmertür in Innenwand quer EG"), x=.5)
for raum, breite, x in [("Diele", 3.62, 0), ("Küche", 5.535, .5)]:
    r = teil(raum)
    verschieben(r, x=x)
    flaeche = r.Representation.Representations[0].Items[0].SweptArea
    for p in flaeche.OuterCurve.Points[1:3]:
        p.Coordinates = (breite, p.Coordinates[1])
    mengen = el.get_pset(r, "Qto_SpaceBaseQuantities")
    api("pset.edit_qto", f, qto=f.by_id(mengen["id"]), properties={"NetFloorArea": round(breite * 3.835, 2)})
# 2. Der Brandschutz im Obergeschoss ist geklärt
eigenschaft(teil("Innenwand längs OG"), "Pset_WallCommon", FireRating="F60", LoadBearing=True)
# 3. Andere Wand nach Westen
west = teil("Außenwand West EG")
api("material.unassign_material", f, products=[west])
api("material.assign_material", f, products=[west], type="IfcMaterial", material=next(m for m in f.by_type("IfcMaterial") if m.Name == "Stahlbeton C25/30"))
eigenschaft(west, "Pset_WallCommon", ThermalTransmittance=.21)
# 4. Ein Fenster samt Öffnung fällt weg
fenster = teil("Fenster 3 in Außenwand Süd OG")
loch = fenster.FillsVoids[0].RelatingOpeningElement
api("root.remove_product", f, product=fenster)
api("feature.remove_feature", f, feature=loch)
sued = teil("Außenwand Süd OG")
mengen = el.get_pset(sued, "Qto_WallBaseQuantities")
netto = mengen["NetSideArea"] + 1.5 * 1.35
api("pset.edit_qto", f, qto=f.by_id(mengen["id"]), properties={"NetSideArea": round(netto, 3), "NetVolume": round(netto * .365, 3)})
# 5. Das Vordach bekommt eine dritte Stütze
alt = teil("Stütze 2 am Vordach")
neu = api("root.copy_class", f, product=alt)
neu.Name = "Stütze 3 am Vordach"
api("geometry.assign_representation", f, product=neu, representation=alt.Representation.Representations[0])
verschieben(neu, x=-.85)
# 6. Umbenannt
teil("Arbeiten").Name = "Kinderzimmer"

f.header.file_name.name = "beispielhaus-v02.ifc"
f.write(str(HIER / "beispielhaus-v02.ifc"))
print(len(f.by_type("IfcElement")), "Bauteile")
