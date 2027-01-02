/** Kurze Erklärungen zu Klassen, die in der Modellansicht nie auftauchen, im Text der Datei aber ständig */
import { einzahl, erklaerung } from '../begriffe.ts';

const WOERTER: Record<string, [wort: string, erklaerung: string]> = {
  IfcRelAggregates: ['Zerlegung', 'Ein Ganzes besteht aus Teilen: Das Gebäude aus Geschossen, ein Dach aus Platten.'],
  IfcRelContainedInSpatialStructure: ['Räumliche Zuordnung', 'Diese Bauteile stehen in diesem Geschoss. Jedes Bauteil gehört höchstens zu einem.'],
  IfcRelDefinesByProperties: ['Zuordnung von Eigenschaften', 'Verbindet einen Merkmalsatz mit allen Objekten, für die er gilt.'],
  IfcRelDefinesByType: ['Zuordnung zum Typ', 'Diese Bauteile sind Exemplare desselben Typs und übernehmen seine Angaben.'],
  IfcRelAssociatesMaterial: ['Zuordnung von Material', 'Verbindet ein Material mit allen Bauteilen daraus.'],
  IfcRelAssociatesClassification: ['Einordnung', 'Verbindet Bauteile mit der Nummer eines Systems außerhalb der Datei, hier DIN 276.'],
  IfcRelVoidsElement: ['Aussparung', 'Diese Öffnung wird aus diesem Bauteil herausgeschnitten.'],
  IfcRelFillsElement: ['Füllung', 'Diese Tür oder dieses Fenster sitzt in dieser Öffnung.'],
  IfcRelConnectsPathElements: ['Anschluss', 'Zwei Wände treffen hier aufeinander.'],
  IfcRelAssignsToGroup: ['Zuordnung zur Gruppe', 'Fasst Objekte zu einem Zweck zusammen, unabhängig davon, wo sie stehen.'],
  IfcRelDeclares: ['Bekanntgabe', 'Meldet Typen und Vorlagen im Projekt an, damit sie auch ohne Exemplar dazugehören.'],
  IfcPropertySet: ['Merkmalsatz', 'Ein benannter Behälter für Merkmale. Sätze mit Pset_ am Anfang sind genormt, andere sind selbst angelegt.'],
  IfcPropertySingleValue: ['Merkmal', 'Ein frei benanntes Merkmal mit einem Wert und dessen Datentyp.'],
  IfcElementQuantity: ['Mengensatz', 'Gemessene Größen wie Länge oder Volumen, als fertige Zahl gespeichert.'],
  IfcQuantityLength: ['Länge', 'Eine gespeicherte Länge.'], IfcQuantityArea: ['Fläche', 'Eine gespeicherte Fläche.'], IfcQuantityVolume: ['Volumen', 'Ein gespeicherter Rauminhalt.'],
  IfcWallType: ['Wandtyp', 'Beschreibt einmal, was für alle Wände dieser Art gilt. Er selbst steht nirgends im Gebäude.'],
  IfcMaterial: ['Material', 'Ein Baustoff mit Namen.'], IfcGroup: ['Gruppe', 'Eine Sammlung von Objekten zu einem Zweck.'],
  IfcClassification: ['Klassifikation', 'Ein Ordnungssystem außerhalb der Datei.'], IfcClassificationReference: ['Eintrag einer Klassifikation', 'Eine Nummer aus diesem System.'],
  IfcLocalPlacement: ['Platzierung', 'Wo ein Objekt steht, gemessen von der Platzierung eines anderen aus.'],
  IfcAxis2Placement3D: ['Koordinatensystem', 'Ein Ursprung und zwei Richtungen. Ohne Richtungen zeigt es wie das darüber.'],
  IfcAxis2Placement2D: ['Koordinatensystem in der Ebene', 'Wo die Mitte eines Querschnitts liegt.'],
  IfcCartesianPoint: ['Punkt', 'Koordinaten, zwei in der Ebene oder drei im Raum.'], IfcDirection: ['Richtung', 'Ein Vektor. Nur die Richtung zählt, nicht die Länge.'],
  IfcProductDefinitionShape: ['Form', 'Sammelt alle Darstellungen eines Bauteils.'],
  IfcShapeRepresentation: ['Darstellung', 'Eine Art, das Bauteil zu zeigen: als Körper (Body), als Achse (Axis) oder als Grundriss. Die Art der Beschreibung steht auch dabei.'],
  IfcExtrudedAreaSolid: ['Extrusion', 'Eine Fläche wird in eine Richtung gezogen, bis ein Körper entsteht.'],
  IfcRevolvedAreaSolid: ['Rotationskörper', 'Eine Fläche dreht sich um eine Achse.'], IfcSweptDiskSolid: ['Kreis an einer Linie entlang', 'Gut für Rohre, Handläufe und Bewehrung.'],
  IfcRectangleProfileDef: ['Rechteck als Querschnitt', 'Nur Breite und Tiefe, die Ecken stehen nirgends.'], IfcArbitraryClosedProfileDef: ['Freier Querschnitt', 'Jede geschlossene Linie kann der Umriss sein.'],
  IfcPolyline: ['Linienzug', 'Punkte, der Reihe nach verbunden.'], IfcAxis1Placement: ['Achse', 'Ein Punkt und eine Richtung.'],
  IfcFacetedBrep: ['Flächenmodell (Brep)', 'Der Körper ist durch seine Oberfläche beschrieben: lauter ebene Flächen, die zusammen dicht sind.'],
  IfcClosedShell: ['Geschlossene Hülle', 'Alle Flächen zusammen, ohne Lücke.'], IfcFace: ['Fläche', 'Eine ebene Fläche der Hülle.'], IfcFaceOuterBound: ['Äußerer Rand', 'Der Umriss einer Fläche. Löcher hätten weitere Ränder.'], IfcPolyLoop: ['Randlinie', 'Die Ecken der Reihe nach, von außen gesehen gegen den Uhrzeigersinn.'],
  IfcTriangulatedFaceSet: ['Dreiecksnetz', 'Dreiecke, die auf eine gemeinsame Punktliste zeigen.'], IfcPolygonalFaceSet: ['Vielecksnetz', 'Vielecke, die auf eine gemeinsame Punktliste zeigen.'], IfcCartesianPointList3D: ['Punktliste', 'Alle Ecken in einer einzigen Zeile.'],
  IfcBooleanResult: ['Verrechneter Körper', 'Zwei Körper werden vereinigt, voneinander abgezogen oder geschnitten.'], IfcBlock: ['Quader', 'Ein Grundkörper mit drei Maßen.'],
  IfcMappedItem: ['Wiederverwendete Form', 'Zeigt eine Form, die an anderer Stelle einmal beschrieben ist.'], IfcRepresentationMap: ['Vorlage einer Form', 'Die Form, auf die andere zeigen.'], IfcCartesianTransformationOperator3D: ['Verschieben und skalieren', 'Wie die Vorlage an dieser Stelle liegt.'],
  IfcUnitAssignment: ['Einheiten', 'Gelten für alle Zahlen der Datei.'], IfcSIUnit: ['SI-Einheit', 'Zum Beispiel Meter. Mit .MILLI. davor werden Millimeter daraus.'],
  IfcGeometricRepresentationContext: ['Darstellungskontext', 'Koordinatensystem und Genauigkeit für alle Formen.'], IfcGeometricRepresentationSubContext: ['Unterkontext', 'Trennt Körper, Achse und andere Darstellungen.'],
  IfcOwnerHistory: ['Herkunft', 'Wer das Objekt wann mit welchem Programm angelegt hat.']
};
export const wortZu = (klasse: string): string => WOERTER[klasse]?.[0] ?? (erklaerung(klasse) ? einzahl(klasse) : '');
export const wasIst = (klasse: string): string => WOERTER[klasse]?.[1] ?? erklaerung(klasse);

const ATTRIBUTE: Record<string, string> = {
  GlobalId: 'weltweit eindeutige Kennung', OwnerHistory: 'wer und wann', Name: 'Name', Description: 'Beschreibung', ObjectType: 'eigene Bezeichnung der Art', ObjectPlacement: 'wo es steht', Representation: 'wie es aussieht', Tag: 'Nummer im Ursprungsprogramm', PredefinedType: 'genormte Unterart',
  RelatingObject: 'das Ganze', RelatedObjects: 'die Objekte', RelatedElements: 'die Bauteile', RelatingStructure: 'das Geschoss', RelatingPropertyDefinition: 'der Merkmalsatz', RelatingType: 'der Typ', RelatingMaterial: 'das Material', RelatingClassification: 'der Eintrag', RelatingBuildingElement: 'das Bauteil', RelatedOpeningElement: 'die Öffnung', RelatingOpeningElement: 'die Öffnung', RelatedBuildingElement: 'Tür oder Fenster', RelatingGroup: 'die Gruppe', RelatingContext: 'das Projekt', RelatedDefinitions: 'die Typen', RelatingElement: 'das eine Bauteil', RelatedElement: 'das andere Bauteil',
  HasProperties: 'die Merkmale', NominalValue: 'Wert mit Datentyp', Unit: 'Einheit', Specification: 'Hinweis', HasPropertySets: 'Merkmalsätze', Quantities: 'die Mengen',
  PlacementRelTo: 'gemessen von', RelativePlacement: 'Lage dazu', Location: 'Ursprung', Axis: 'Richtung z', RefDirection: 'Richtung x', Coordinates: 'Koordinaten', DirectionRatios: 'Anteile x, y, z',
  Representations: 'die Darstellungen', ContextOfItems: 'Kontext', RepresentationIdentifier: 'wozu sie dient', RepresentationType: 'Art der Beschreibung', Items: 'Bestandteile',
  SweptArea: 'Querschnitt', Position: 'Lage', ExtrudedDirection: 'Richtung', Depth: 'wie weit', XDim: 'Breite', YDim: 'Tiefe', ProfileType: 'Fläche oder Linie', ProfileName: 'Name', OuterCurve: 'Umriss', Points: 'Punkte', Outer: 'Hülle', CfsFaces: 'die Flächen', Bounds: 'die Ränder', Bound: 'der Rand', Orientation: 'Umlaufsinn stimmt', Polygon: 'Ecken',
  Operator: 'Rechenart', FirstOperand: 'erster Körper', SecondOperand: 'zweiter Körper', CoordIndex: 'je Dreieck drei Nummern', CoordList: 'alle Ecken', Closed: 'rundum dicht', MappingSource: 'die Vorlage', MappingTarget: 'wie sie liegt', MappedRepresentation: 'die Form', MappingOrigin: 'Ursprung', Directrix: 'Linie', Radius: 'Radius', Angle: 'Winkel in rad',
  LongName: 'ausführlicher Name', CompositionType: 'Ganzes oder Teil', Elevation: 'Höhe', OverallHeight: 'Höhe', OverallWidth: 'Breite', RepresentationContexts: 'Kontexte', UnitsInContext: 'Einheiten', Phase: 'Phase'
};
export const attributwort = (name: string): string => ATTRIBUTE[name] ?? '';
