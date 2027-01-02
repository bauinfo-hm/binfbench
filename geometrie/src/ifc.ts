/** Ein Körper als kleinste vollständige IFC-Datei (IFC4): ein Bauteil ohne festgelegte Art, die Form als Netz */
import type { INetz } from './kern.ts';

const ZIFFERN = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
/** GlobalId: 128 Bit in 22 Zeichen, das erste trägt nur zwei Bit */
const guid = (): string => { const z = crypto.getRandomValues(new Uint8Array(22)); return Array.from(z, (v, i) => ZIFFERN[i ? v % 64 : v % 4]).join(''); };
const zahl = (v: number): string => { const s = String(+v.toFixed(5)); return /[.]/.test(s) ? s : `${s}.`; };
export function ifc(n: INetz): string {
  const punkte = n.ecken.map(e => `(${e.map(zahl).join(',')})`).join(','), flaechen = n.dreiecke.map(d => `(${d.map(i => i + 1).join(',')})`).join(',');
  const zeit = new Date().toISOString().slice(0, 19);
  const zeilen = [
    `IFCPROJECT('${guid()}',$,'Geometrie-Labor',$,$,$,$,(#5),#8)`, 'IFCCARTESIANPOINT((0.,0.,0.))', 'IFCAXIS2PLACEMENT3D(#2,$,$)', 'IFCLOCALPLACEMENT($,#3)',
    "IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#3,$)", 'IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)', 'IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)', 'IFCUNITASSIGNMENT((#6,#7,#9,#10))',
    'IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)', 'IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)',
    `IFCBUILDING('${guid()}',$,'Geb\\X2\\00E4\\X0\\ude',$,$,#4,$,$,.ELEMENT.,$,$,$)`, `IFCRELAGGREGATES('${guid()}',$,$,$,#1,(#11))`,
    `IFCCARTESIANPOINTLIST3D((${punkte}),$)`, `IFCTRIANGULATEDFACESET(#13,$,.T.,(${flaechen}),$)`, "IFCSHAPEREPRESENTATION(#5,'Body','Tessellation',(#14))", 'IFCPRODUCTDEFINITIONSHAPE($,$,(#15))',
    'IFCLOCALPLACEMENT(#4,#3)', `IFCBUILDINGELEMENTPROXY('${guid()}',$,'K\\X2\\00F6\\X0\\rper aus dem Geometrie-Labor',$,$,#17,#16,$,$)`, `IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid()}',$,$,$,(#18),#11)`
  ];
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');\nFILE_NAME('koerper.ifc','${zeit}',(''),(''),'BINF Bench','BINF Bench','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${zeilen.map((z, i) => `#${i + 1}=${z};`).join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
