/** Deutsche Namen und kurze Erklärungen zu IFC-Klassen und üblichen Eigenschaften */
const KLASSEN: Record<string, [einzahl: string, mehrzahl: string, erklaerung?: string]> = {
  IfcProject: ['Projekt', 'Projekte', 'Die Wurzel jeder IFC-Datei. Hier stehen zum Beispiel die Einheiten.'],
  IfcSite: ['Grundstück', 'Grundstücke', 'Das Gelände, auf dem die Bauwerke stehen.'],
  IfcBuilding: ['Gebäude', 'Gebäude', 'Ein Bauwerk. Es gliedert sich in Geschosse.'],
  IfcBuildingStorey: ['Geschoss', 'Geschosse', 'Eine Ebene des Gebäudes. Die meisten Bauteile sind einem Geschoss zugeordnet.'],
  IfcSpace: ['Raum', 'Räume', 'Ein begrenzter Bereich, etwa ein Zimmer. Räume haben einen Körper, obwohl dort nichts gebaut wird.'],
  IfcWall: ['Wand', 'Wände', 'Ein senkrechtes Bauteil, das Räume trennt oder Lasten abträgt.'],
  IfcWallStandardCase: ['Wand', 'Wände', 'Eine Wand mit gleichbleibender Dicke (aus älteren IFC-Fassungen).'],
  IfcCurtainWall: ['Vorhangfassade', 'Vorhangfassaden', 'Eine Fassade, die vor dem Tragwerk hängt und nur sich selbst trägt.'],
  IfcSlab: ['Platte', 'Platten', 'Ein flaches Bauteil: Decke, Bodenplatte oder Dachfläche. Welche Art es ist, steht im vordefinierten Typ.'],
  IfcRoof: ['Dach', 'Dächer', 'Fasst alle Teile eines Dachs zusammen.'],
  IfcColumn: ['Stütze', 'Stützen', 'Ein schlankes, meist senkrechtes Bauteil, das Lasten nach unten leitet.'],
  IfcBeam: ['Träger', 'Träger', 'Ein längliches, meist waagrechtes Bauteil, das vor allem auf Biegung beansprucht wird.'],
  IfcMember: ['Stab', 'Stäbe', 'Ein längliches Tragteil, zum Beispiel eine Strebe oder ein Pfosten.'],
  IfcPlate: ['Blech oder Scheibe', 'Bleche und Scheiben', 'Ein dünnes, flaches Bauteil, zum Beispiel eine Glasscheibe in der Fassade.'],
  IfcDoor: ['Tür', 'Türen', 'Füllt eine Öffnung in einer Wand und lässt Menschen hindurch.'],
  IfcWindow: ['Fenster', 'Fenster', 'Füllt eine Öffnung und lässt Licht und Luft hindurch.'],
  IfcOpeningElement: ['Öffnung', 'Öffnungen', 'Ein Loch in einem anderen Bauteil. In IFC ist das Loch ein eigenes Objekt, Tür oder Fenster füllen es.'],
  IfcStair: ['Treppe', 'Treppen', 'Verbindet Geschosse über Stufen.'],
  IfcStairFlight: ['Treppenlauf', 'Treppenläufe', 'Ein durchgehendes Stück Treppe zwischen zwei Podesten.'],
  IfcRamp: ['Rampe', 'Rampen'],
  IfcRampFlight: ['Rampenlauf', 'Rampenläufe'],
  IfcRailing: ['Geländer', 'Geländer', 'Schützt vor dem Absturz.'],
  IfcCovering: ['Bekleidung', 'Bekleidungen', 'Eine Schicht auf einem Bauteil: Bodenbelag, Putz oder abgehängte Decke.'],
  IfcFooting: ['Fundament', 'Fundamente', 'Leitet die Lasten des Bauwerks in den Boden.'],
  IfcPile: ['Pfahl', 'Pfähle', 'Ein tief in den Boden reichendes Gründungsteil.'],
  IfcReinforcingBar: ['Bewehrungsstab', 'Bewehrungsstäbe', 'Stahl im Beton, nimmt Zugkräfte auf.'],
  IfcReinforcingMesh: ['Bewehrungsmatte', 'Bewehrungsmatten'],
  IfcElementAssembly: ['Baugruppe', 'Baugruppen', 'Fasst mehrere Bauteile zu einem zusammen.'],
  IfcBuildingElementProxy: ['Bauteil ohne Klasse', 'Bauteile ohne Klasse', 'Ein Platzhalter. Das Programm konnte oder sollte das Bauteil keiner passenden IFC-Klasse zuordnen. In guten Modellen kommt das selten vor.'],
  IfcFurnishingElement: ['Möbelstück', 'Möbel'], IfcFurniture: ['Möbelstück', 'Möbel'],
  IfcSanitaryTerminal: ['Sanitärobjekt', 'Sanitärobjekte'], IfcPipeSegment: ['Rohr', 'Rohre'], IfcPipeFitting: ['Rohrformstück', 'Rohrformstücke'],
  IfcDuctSegment: ['Lüftungskanal', 'Lüftungskanäle'], IfcDuctFitting: ['Kanalformstück', 'Kanalformstücke'], IfcAirTerminal: ['Luftauslass', 'Luftauslässe'],
  IfcCableCarrierSegment: ['Kabeltrasse', 'Kabeltrassen'], IfcCableSegment: ['Kabel', 'Kabel'], IfcLightFixture: ['Leuchte', 'Leuchten'],
  IfcSpaceHeater: ['Heizkörper', 'Heizkörper'], IfcValve: ['Ventil', 'Ventile'], IfcPump: ['Pumpe', 'Pumpen'], IfcTank: ['Behälter', 'Behälter'], IfcBoiler: ['Heizkessel', 'Heizkessel'],
  IfcFlowSegment: ['Leitung', 'Leitungen'], IfcFlowFitting: ['Formstück', 'Formstücke'], IfcFlowTerminal: ['Anschlussgerät', 'Anschlussgeräte'],
  IfcDistributionElement: ['Technisches Bauteil', 'Technische Bauteile'], IfcTransportElement: ['Aufzug oder Fördermittel', 'Aufzüge und Fördermittel'],
  IfcGeographicElement: ['Geländeobjekt', 'Geländeobjekte'], IfcCivilElement: ['Tiefbauteil', 'Tiefbauteile'],
  IfcBridge: ['Brücke', 'Brücken'], IfcBridgePart: ['Brückenteil', 'Brückenteile'], IfcRoad: ['Straße', 'Straßen'], IfcRailway: ['Bahnstrecke', 'Bahnstrecken'], IfcFacility: ['Bauwerk', 'Bauwerke'], IfcFacilityPart: ['Bauwerksteil', 'Bauwerksteile'],
  IfcAnnotation: ['Beschriftung', 'Beschriftungen'], IfcGrid: ['Raster', 'Raster', 'Die Achsen, an denen sich die Planung ausrichtet.']
};
/** Was man beim Öffnen nicht sehen will: Räume und Löcher verdecken die Bauteile. */
export const ANFANGS_AUS = new Set(['IfcSpace', 'IfcOpeningElement', 'IfcVirtualElement', 'IfcSpatialZone']);

const roh = (klasse: string) => klasse.replace(/^Ifc/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
export const einzahl = (klasse: string): string => KLASSEN[klasse]?.[0] ?? roh(klasse);
export const mehrzahl = (klasse: string): string => KLASSEN[klasse]?.[1] ?? roh(klasse);
export const erklaerung = (klasse: string): string => KLASSEN[klasse]?.[2] ?? '';

const EIGENSCHAFTEN: Record<string, string> = {
  LoadBearing: 'tragend', IsExternal: 'außen liegend', FireRating: 'Feuerwiderstand', ThermalTransmittance: 'U-Wert', AcousticRating: 'Schallschutz', Combustible: 'brennbar',
  Reference: 'Bauteilnummer', Status: 'Status', FireExit: 'Notausgang', SmokeStop: 'rauchdicht', SelfClosing: 'selbstschließend', HandicapAccessible: 'barrierefrei', SecurityRating: 'Einbruchschutz',
  Span: 'Spannweite', Slope: 'Neigung', PitchAngle: 'Neigung', Roll: 'Drehung', GlazingAreaFraction: 'Glasanteil', Infiltration: 'Luftdurchlass', SurfaceSpreadOfFlame: 'Brandausbreitung', Compartmentation: 'Brandabschnitt', ExtendToStructure: 'reicht bis zur Decke',
  NumberOfRiser: 'Anzahl der Steigungen', NumberOfTreads: 'Anzahl der Auftritte', RiserHeight: 'Steigungshöhe', TreadLength: 'Auftrittsbreite', IsExternalSpace: 'im Freien', OccupancyType: 'Nutzung', PubliclyAccessible: 'öffentlich zugänglich',
  Length: 'Länge', Width: 'Breite oder Dicke', Height: 'Höhe', Depth: 'Dicke', Thickness: 'Dicke', Perimeter: 'Umfang', Area: 'Fläche', GrossArea: 'Bruttofläche', NetArea: 'Nettofläche', GrossVolume: 'Bruttovolumen', NetVolume: 'Nettovolumen',
  GrossSideArea: 'Ansichtsfläche brutto', NetSideArea: 'Ansichtsfläche ohne Öffnungen', GrossFootprintArea: 'Grundfläche brutto', NetFootprintArea: 'Grundfläche netto', GrossFloorArea: 'Bodenfläche brutto', NetFloorArea: 'Bodenfläche netto',
  CrossSectionArea: 'Querschnittsfläche', OuterSurfaceArea: 'Mantelfläche', GrossSurfaceArea: 'Oberfläche brutto', NetSurfaceArea: 'Oberfläche netto', GrossWeight: 'Gewicht brutto', NetWeight: 'Gewicht netto', GrossPerimeter: 'Umfang brutto', NetPerimeter: 'Umfang netto', FinishCeilingHeight: 'lichte Höhe'
};
export const deutsch = (name: string): string => EIGENSCHAFTEN[name] ?? '';

export const zahl = (x: number): string => x.toLocaleString('de-DE', { maximumFractionDigits: Math.abs(x) >= 100 ? 1 : 3 });
export const menge = (n: number, ein: string, mehr: string): string => `${n.toLocaleString('de-DE')} ${n === 1 ? ein : mehr}`;
export const groesse = (bytes: number): string => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} kB` : `${(bytes / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`);
