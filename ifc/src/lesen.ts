/**
 * Liest IFC-Dateien. Nur hier und in pruefen.ts, anmerkungen.ts und kollisionen.ts kommt ifc-lite vor, denn es ändert seine
 * Schnittstelle oft. Alles läuft in diesem Browser.
 */
import type { IfcDataStore } from '@ifc-lite/parser';

import { zahl } from './begriffe.ts';

type Bibliothek = typeof import('@ifc-lite/parser') & Pick<typeof import('@ifc-lite/data'), 'RelationshipType'>;
export type Punkt = [number, number, number];

/** Ein Stück Oberfläche eines Bauteils, in Metern, y zeigt nach oben */
export interface INetz {
  id: number;
  farbe: [number, number, number, number];
  ecken: Float32Array;
  dreiecke: Uint32Array;
  ursprung: Punkt;
}
export interface IKnoten {
  id: number;
  name: string;
  klasse: string;
  kinder: IKnoten[];
  teile: number[];
}
export interface IWert {
  name: string;
  wert: string;
  /** Zahl, Text oder Ja/Nein, wie es in der Datei steht */
  roh: unknown;
  einheit: string;
}
export interface ISatz {
  name: string;
  art: 'eigenschaften' | 'mengen' | 'typ';
  werte: IWert[];
}
/** Eine Eigenschaft oder Menge, die im Modell vorkommt, mit Datentyp aus IFC und einigen Werten */
export interface IAngabe {
  satz: string;
  name: string;
  typ: string;
  werte: Set<string>;
}
/** Text für die Oberfläche statt einer technischen Meldung */
export class Lesefehler extends Error {}

const EINHEIT = ['LENGTHUNIT', 'AREAUNIT', 'VOLUMEUNIT', '', 'MASSUNIT', 'TIMEUNIT', ''];
const MENGENART = ['IFCLENGTHMEASURE', 'IFCAREAMEASURE', 'IFCVOLUMEMEASURE', 'IFCCOUNTMEASURE', 'IFCMASSMEASURE', 'IFCTIMEMEASURE'];
const SI = ['m', 'm²', 'm³', '', 'kg', 's', ''];

const text = (x: unknown): string =>
  x === null || x === undefined || x === '' ? '–' : x === true ? 'Ja' : x === false ? 'Nein' : typeof x === 'number' ? zahl(x) : Array.isArray(x) ? x.map(text).join(', ') : String(x);

/** Prüfsumme, an der alle in einer Live-Runde erkennen, ob sie dieselbe Datei haben */
export async function pruefsumme(daten: ArrayBuffer): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', daten)).subarray(0, 8), b => b.toString(16).padStart(2, '0')).join('');
}

export class Modell {
  /** Ist das Modell eingeschaltet? */
  an = true;
  private einheiten;
  private stoffe = new Map<number, string>();

  constructor(readonly name: string, readonly datei: Blob, readonly summe: string, readonly quelle: string, readonly store: IfcDataStore,
    readonly baum: IKnoten, /** Verschiebung ins Blickfeld, in IFC-Koordinaten */ readonly versatz: Punkt, private p: Bibliothek) {
    this.einheiten = p.extractProjectUnits(store.source, store.entityIndex as never);
  }

  nameVon(id: number): string {
    return this.store.entities.getName(id) || '';
  }
  klasseVon(id: number): string {
    return this.store.entities.getTypeName(id) || 'Unbekannt';
  }
  guid(id: number): string {
    return this.store.entities.getGlobalId(id) || '';
  }
  idVon(guid: string): number | null {
    const id = this.store.entities.getExpressIdByGlobalId(guid);
    return id > 0 ? id : null;
  }
  geschoss(id: number): string {
    const g = this.store.spatialHierarchy?.elementToStorey.get(id);
    return g ? this.nameVon(g) : '';
  }
  /** Woran oder worin ein Bauteil planmäßig steckt: die Wand zur Tür, die Baugruppe zum Einzelteil */
  traeger(id: number): number[] {
    const r = this.store.relationships, { FillsElement, VoidsElement, Aggregates } = this.p.RelationshipType;
    return [...r.getRelated(id, Aggregates, 'inverse'), ...r.getRelated(id, FillsElement, 'inverse').flatMap(o => r.getRelated(o, VoidsElement, 'inverse'))];
  }
  vordefiniert(id: number): string {
    const w = this.p.extractAllEntityAttributes(this.store, id).find(a => a.name === 'PredefinedType')?.value, art = typeof w === 'string' ? w.replaceAll('.', '') : '';
    return art === 'NOTDEFINED' ? '' : art;
  }
  typ(id: number): string {
    return this.p.extractTypePropertiesOnDemand(this.store, id)?.typeName || this.store.entities.getObjectType(id) || '';
  }

  material(id: number): string {
    let m = this.stoffe.get(id);
    if (m === undefined) {
      const i = this.p.extractMaterialsOnDemand(this.store, id);
      const dick = (d?: number) => (d ? ` (${zahl(d)} ${this.einheit(0)})` : '');
      const namen = !i ? [] : i.layers?.map(l => (l.materialName || l.name || 'ohne Namen') + dick(l.thickness)) ?? i.profiles?.map(x => x.materialName || x.name || '')
        ?? i.constituents?.map(x => (x as { materialName?: string }).materialName || x.name || '') ?? i.materials?.map(x => x.name) ?? [i.name ?? ''];
      this.stoffe.set(id, (m = [...new Set(namen.filter(Boolean))].join(', ')));
    }
    return m;
  }

  private einheit(art: number): string {
    return EINHEIT[art] ? this.einheiten.unitForType(EINHEIT[art], SI[art])?.symbol ?? '' : '';
  }

  saetze(id: number): ISatz[] {
    const { p, store } = this;
    const aus = (name: string, art: ISatz['art'], werte: readonly { name: string; value: unknown; unit?: string; dataType?: string }[]): ISatz => ({
      name, art, werte: werte.map(w => {
        const einheit = typeof w.value === 'number' ? w.unit ?? (w.dataType ? this.einheiten.unitForMeasure(w.dataType)?.symbol ?? '' : '') : '';
        return { name: w.name, roh: w.value, einheit, wert: text(w.value) + (einheit ? ` ${einheit}` : '') + (einheit === 'rad' ? ` (${zahl((Number(w.value) * 180) / Math.PI)}°)` : '') };
      })
    });
    const typ = p.extractTypePropertiesOnDemand(store, id);
    return [
      ...p.extractPropertiesOnDemand(store, id).map(s => aus(s.name, 'eigenschaften', s.properties as never)),
      ...(typ?.properties.map(s => aus(s.name, 'typ', s.properties as never)) ?? []),
      ...p.extractQuantitiesOnDemand(store, id).map(s => aus(s.name, 'mengen', s.quantities.map(q => ({ name: q.name, value: q.value, unit: (q as { unit?: string }).unit ?? this.einheit(q.type as number) }))))
    ];
  }

  /** Hat das Bauteil überhaupt Eigenschaften oder Mengen, selbst oder über seinen Typ? */
  hatSaetze(id: number): boolean {
    const { store } = this;
    return !!store.onDemandPropertyMap?.get(id)?.length || !!store.onDemandQuantityMap?.get(id)?.length || !!this.saetze(id).length;
  }
  /** Nummern aus einem Klassifikationssystem, zum Beispiel Kostengruppen */
  klassen(id: number): { system: string; nummer: string; name: string }[] {
    return this.p.extractClassificationsOnDemand(this.store, id).map(k => ({ system: k.system ?? '', nummer: k.identification ?? '', name: k.name ?? '' }));
  }
  /** Welche Eigenschaften und Mengen kommen an diesen Bauteilen vor? */
  angaben(ids: number[]): IAngabe[] {
    const r = new Map<string, IAngabe>(), { p, store } = this;
    const dazu = (satz: string, name: string, typ: string | undefined, wert: unknown) => {
      const k = `${satz}|${name}`, a = r.get(k) ?? { satz, name, typ: (typ ?? 'IFCLABEL').toUpperCase(), werte: new Set<string>() };
      r.set(k, a);
      if (wert !== null && wert !== undefined && a.werte.size < 20) {
        a.werte.add(text(wert));
      }
    };
    for (const id of ids) {
      [...p.extractPropertiesOnDemand(store, id), ...(p.extractTypePropertiesOnDemand(store, id)?.properties ?? [])].forEach(s => s.properties.forEach(x => dazu(s.name, x.name, (x as { dataType?: string }).dataType, x.value)));
      p.extractQuantitiesOnDemand(store, id).forEach(s => s.quantities.forEach(q => dazu(s.name, q.name, MENGENART[q.type as number], q.value)));
    }
    return [...r.values()];
  }
  /** Namen der Werte einer Zeile, in der Reihenfolge der Datei */
  attribute(klasse: string): string[] {
    return this.p.getAttributeNames(klasse);
  }
  /** In der Datei steht IFCWALL, in der Norm IfcWall. */
  klassenname(klasse: string): string {
    return this.p.normalizeIfcTypeName(klasse);
  }
  /** Projekt, Grundstück, Gebäude und Geschosse, von oben nach unten */
  get gliederung(): IKnoten[] {
    const alle = (k: IKnoten): IKnoten[] => [k, ...k.kinder.flatMap(alle)];
    return alle(this.baum).filter(k => k.id > 0);
  }
  /** Kennungen, die in der Datei mehrfach vorkommen, mit allen Objekten dazu */
  doppelteKennungen(): number[][] {
    const { expressId, globalId, count } = this.store.entities, je = new Map<number, number[]>();
    for (let i = 0; i < count; i++) {
      const g = globalId[i];
      je.get(g)?.push(expressId[i]) ?? je.set(g, [expressId[i]]);
    }
    return [...je.values()].filter(ids => ids.length > 1 && this.guid(ids[0]));
  }
  /** Womit und wann die Datei geschrieben wurde */
  get herkunft(): string {
    const k = this.store.sourceHeader, zeit = k?.timeStamp && new Date(k.timeStamp);
    return [this.store.schemaVersion, k?.originatingSystem && `aus ${k.originatingSystem}`, zeit && !Number.isNaN(+zeit) && `vom ${zeit.toLocaleDateString('de-DE')}`].filter(Boolean).join(', ');
  }

  /** Eine Eigenschaft, egal in welchem Satz und ob am Bauteil oder am Typ */
  wert(id: number, name: string): unknown {
    for (const s of this.saetze(id)) {
      const w = s.werte.find(x => x.name === name);
      if (w) {
        return w.roh;
      }
    }
    return undefined;
  }
}

function baumAus(store: IfcDataStore, mitForm: Set<number>, name: string, { Aggregates, VoidsElement }: Bibliothek['RelationshipType']): IKnoten {
  const h = store.spatialHierarchy;
  const { entities: e } = store;
  const je = new Map<number, IKnoten>();
  const da = new Set<number>();
  const knoten = (n: NonNullable<typeof h>['project']): IKnoten => {
    const k: IKnoten = { id: n.expressId, name: [n.name, n.longName].filter(Boolean).join(' · '), klasse: e.getTypeName(n.expressId), kinder: [], teile: n.elements.filter(t => mitForm.has(t)) };
    je.set(k.id, k);
    k.teile.forEach(t => da.add(t));
    if (mitForm.has(k.id)) {
      da.add(k.id);
    }
    // Oben im Gebäude steht auch hier oben
    k.kinder = n.children.map(knoten).sort((a, b) => (h!.storeyElevations.get(b.id) ?? 0) - (h!.storeyElevations.get(a.id) ?? 0));
    return k;
  };
  const wurzel = h ? knoten(h.project) : { id: 0, name, klasse: 'IfcProject', kinder: [], teile: [] };
  const uebrig: number[] = [];
  // Räume gehören zu ihrem Geschoss, Öffnungen und Einzelteile dorthin, wo ihr Bauteil steht.
  const wo = (t: number, tiefe = 0): IKnoten | undefined => je.get(h?.elementToContainer?.get(t) ?? h?.elementToStorey.get(t) ?? t)
    ?? (tiefe > 5 ? undefined : [Aggregates, VoidsElement].flatMap(r => store.relationships.getRelated(t, r, 'inverse')).map(x => wo(x, tiefe + 1)).find(Boolean));
  for (const t of mitForm) {
    if (!da.has(t)) {
      (wo(t)?.teile ?? uebrig).push(t);
    }
  }
  if (uebrig.length) {
    wurzel.kinder.push({ id: -1, name: 'Ohne Geschoss', klasse: '', kinder: [], teile: uebrig });
  }
  return wurzel;
}

/** melden bekommt kurze Sätze zum Fortschritt. gemeinsam ist die Verschiebung der schon geöffneten Modelle. */
export async function lesen(datei: Blob, name: string, quelle: string, summe: string, gemeinsam: Punkt | null, melden: (text: string) => void): Promise<{ modell: Modell; netze: INetz[] }> {
  melden('Datei wird geöffnet …');
  const [{ GeometryProcessor }, parser, { RelationshipType }] = await Promise.all([import('@ifc-lite/geometry'), import('@ifc-lite/parser'), import('@ifc-lite/data')]);
  const p = { ...parser, RelationshipType };
  const urspruenglich = await datei.arrayBuffer();
  let puffer: ArrayBuffer;
  try {
    puffer = await p.unwrapIfcZip(urspruenglich);
  } catch {
    throw new Lesefehler('In dieser ZIP-Datei liegt nicht genau ein IFC-Modell. Entpacke sie und öffne die IFC-Dateien einzeln.');
  }
  const kopf = new TextDecoder('latin1').decode(puffer.slice(0, 4000)).trimStart();
  if (kopf.startsWith('{')) {
    throw new Lesefehler('Das ist eine Datei im neuen Format IFC5 (ifcx). Hier gehen bisher IFC2x3, IFC4 und IFC4.3.');
  }
  if (!kopf.includes('ISO-10303-21')) {
    throw new Lesefehler('Das ist keine IFC-Datei. Sie endet meist auf .ifc und entsteht in Programmen wie Revit, Archicad oder Allplan über „Exportieren“.');
  }
  melden('Geometrie wird berechnet …');
  // Ohne diese Einstellung kommen gleiche Bauteile in großen Dateien in einem eigenen Format an und fehlten im Bild.
  const rechner = new GeometryProcessor({ enableInstancing: false });
  const netze: INetz[] = [];
  let versatz: Punkt = gemeinsam ?? [0, 0, 0];
  try {
    await rechner.init();
    const verschieben = gemeinsam ? { x: gemeinsam[0], y: gemeinsam[1], z: gemeinsam[2] } : undefined;
    let letzte = 0;
    for await (const e of rechner.processAdaptive(new Uint8Array(puffer), { sharedRtcOffset: verschieben } as never)) {
      const info = 'coordinateInfo' in e ? e.coordinateInfo : undefined;
      if (info) {
        const r = info.wasmRtcFrame, s = info.originShift;
        // Im Blickfeld zeigt y nach oben, in IFC z.
        versatz = [(r?.needsShift ? r.x : 0) + s.x, (r?.needsShift ? r.y : 0) - s.z, (r?.needsShift ? r.z : 0) + s.y];
      }
      if (e.type === 'batch') {
        for (const m of e.meshes) {
          netze.push({ id: m.expressId, farbe: m.color, ecken: m.positions, dreiecke: m.indices, ursprung: m.origin ?? [0, 0, 0] });
        }
        if (performance.now() - letzte > 250) {
          letzte = performance.now();
          melden(`Geometrie wird berechnet … ${netze.length.toLocaleString('de-DE')} Teile`);
        }
      }
    }
  } finally {
    rechner.dispose();
  }
  melden('Eigenschaften werden gelesen …');
  const store = await new p.IfcParser().parseColumnar(puffer);
  if (!store.entityCount) {
    throw new Lesefehler('In dieser Datei steht kein Modell. Vielleicht wurde sie nicht vollständig heruntergeladen.');
  }
  const modell = new Modell(name, datei, summe, quelle, store, baumAus(store, new Set(netze.map(n => n.id)), name, RelationshipType), versatz, p);
  return { modell, netze };
}
