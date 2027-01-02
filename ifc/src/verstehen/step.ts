/**
 * Der Text einer IFC-Datei als Daten: welche Zeile was beschreibt, wer auf wen verweist und was daran nicht stimmt.
 * Absichtlich klein und ohne Oberfläche, denn er läuft bei jedem Tastendruck mit. Die Form rechnet weiterhin ifc-lite aus.
 */
import { createSchemaEntityNameSnapshot, getSchemaRegistryForVersion, type SchemaRegistry } from '@ifc-lite/parser';

export interface IVerweis { ziel: number; von: number; bis: number; /** Nummer des Werts in der Zeile, ab 0 */ wert: number }
export interface IZeile {
  id: number;
  /** wie in der Norm: IfcWall */
  klasse: string;
  von: number;
  /** nach dem Semikolon */
  bis: number;
  werte: { text: string; von: number; bis: number }[];
  verweise: IVerweis[];
}
export interface IFehler { von: number; bis: number; text: string }
export interface IAttribut { name: string; typ: string; /** Klasse, die das Attribut einführt */ aus: string; liste: boolean }

/** Umlaute stehen in der Datei verschlüsselt: \X2\00FC\X0\ ist ein ü. */
export const klartext = (t: string): string => t.replace(/\\X2\\([0-9A-F]+)\\X0\\/g, (_, h: string) => h.replace(/.{4}/g, x => String.fromCharCode(parseInt(x, 16)))).replace(/\\X\\([0-9A-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));

const ZEICHEN = /\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|#\d+|[(),;]|[^\s'#(),;/]+|\s+|[\s\S]/y;

export class Datei {
  readonly zeilen = new Map<number, IZeile>();
  /** Wer verweist auf diese Zeile? */
  readonly von = new Map<number, number[]>();
  readonly fehler: IFehler[] = [];
  /** Stört nicht, gehört aber anders */
  readonly hinweise: IFehler[] = [];
  readonly schema: SchemaRegistry;
  private folge: IZeile[] = [];
  private namen;
  /** Zeilen mit einem Fehler. Wer auf sie verweist, macht selbst nichts falsch. */
  private kaputt = new Set<number>();
  readonly text: string;

  constructor(text: string) {
    this.text = text;
    const art = text.slice(0, 5000).match(/FILE_SCHEMA\s*\(\s*\(\s*'(IFC\w+)/i)?.[1].toUpperCase() ?? 'IFC4';
    this.schema = getSchemaRegistryForVersion(art.startsWith('IFC2X3') ? 'IFC2X3' : art.startsWith('IFC4X') ? 'IFC4X3' : 'IFC4')!;
    this.namen = createSchemaEntityNameSnapshot(this.schema);
    this.zerlegen();
    for (const z of this.folge) {
      for (const ziel of new Set(z.verweise.map(v => v.ziel))) {
        this.von.get(ziel)?.push(z.id) ?? this.von.set(ziel, [z.id]);
      }
    }
    this.pruefen();
  }

  private zerlegen(): void {
    const { text } = this, los = text.search(/^\s*DATA\s*;/m), anfang = /(?:\s|\/\*[\s\S]*?\*\/)*(?:#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*\(|(ENDSEC)\s*;)?/y;
    if (los < 0) {
      this.fehler.push({ von: 0, bis: 0, text: 'Hier fehlt „DATA;“. Danach beginnen die Zeilen des Modells.' });
      return;
    }
    let p = text.indexOf(';', los) + 1;
    while (p < text.length) {
      anfang.lastIndex = p;
      const a = anfang.exec(text)!, ab = p + a[0].search(/(#\d+\s*=[^#]*|ENDSEC\s*;)$/);
      p += a[0].length;
      if (a[3] || p >= text.length) {
        return;
      }
      if (!a[1]) {
        this.fehler.push({ von: p, bis: this.zeilenende(p), text: 'Hier beginnt keine gültige Zeile. Jede sieht so aus: #Nummer=KLASSE(Werte);' });
        p = this.naechste(p);
        continue;
      }
      const z: IZeile = { id: Number(a[1]), klasse: this.namen.resolve(a[2]) ?? a[2], von: ab, bis: p, werte: [], verweise: [] };
      let tief = 1, von = p, fertig = false, leer = true;
      const wert = (bis: number) => {
        const roh = text.slice(von, bis), vorn = roh.length - roh.trimStart().length;
        z.werte.push({ text: roh.trim(), von: von + vorn, bis: von + roh.trimEnd().length });
        von = bis + 1;
      };
      ZEICHEN.lastIndex = p;
      for (let m = ZEICHEN.exec(text); m; m = ZEICHEN.exec(text)) {
        const t = m[0], c = t[0];
        if (c === ';' || (c === "'" && t.length === 1) || (c === '#' && /^#\d+\s*=/.test(text.slice(m.index, m.index + 24)))) {
          break;
        }
        leer &&= !t.trim() || c === ')';
        tief += c === '(' ? 1 : c === ')' ? -1 : 0;
        if (c === '#') {
          z.verweise.push({ ziel: Number(t.slice(1)), von: m.index, bis: m.index + t.length, wert: z.werte.length });
        } else if (c === ',' && tief === 1) {
          wert(m.index);
        } else if (!tief) {
          leer || wert(m.index);
          fertig = true;
          break;
        }
      }
      const schluss = fertig ? text.slice(ZEICHEN.lastIndex).match(/^\s*;/) : null;
      if (!schluss) {
        const offen = !fertig && (text.slice(ab, this.zeilenende(ab)).match(/'/g)?.length ?? 0) % 2;
        this.fehler.push({ von: ab, bis: this.zeilenende(ab), text: `In #${z.id} fehlt ${offen ? 'ein Hochkomma. Texte stehen zwischen zweien: \'Wand Süd\'' : fertig ? 'am Ende das Semikolon.' : 'eine schließende Klammer.'}` });
        this.kaputt.add(z.id);
        p = this.naechste(ab + 1);
        continue;
      }
      z.bis = p = ZEICHEN.lastIndex + schluss[0].length;
      if (this.zeilen.has(z.id)) {
        this.fehler.push({ von: ab, bis: z.bis, text: `Die Nummer #${z.id} gibt es schon. Jede darf nur einmal vorkommen.` });
        continue;
      }
      this.zeilen.set(z.id, z);
      this.folge.push(z);
    }
  }
  private zeilenende(p: number): number {
    const e = this.text.indexOf('\n', p);
    return e < 0 ? this.text.length : e;
  }
  /** Nach einem Fehler geht es mit der nächsten Zeile weiter, die wie eine aussieht. */
  private naechste(p: number): number {
    const m = this.text.slice(p).search(/^\s*(#\d+\s*=|ENDSEC)/m);
    return m < 0 ? this.text.length : p + Math.max(1, m);
  }

  private pruefen(): void {
    for (const z of this.folge) {
      const stelle = (w?: { von: number; bis: number }) => (w && w.bis > w.von ? { von: w.von, bis: w.bis } : { von: z.von, bis: z.bis });
      const e = this.schema.entities[z.klasse];
      if (!e) {
        this.fehler.push({ ...stelle(), text: `Die Klasse ${z.klasse} gibt es in ${this.schema.name.split('_')[0]} nicht.` });
        continue;
      }
      const attribute = e.allAttributes ?? [], soll = attribute.length;
      if (e.isAbstract) {
        this.fehler.push({ ...stelle(), text: `${z.klasse} ist nur ein Oberbegriff. In einer Datei steht immer eine genauere Klasse.` });
      } else if (z.werte.length !== soll) {
        const komma = z.werte.length > soll && /[(,]\d+,\d/.test(this.text.slice(z.von, z.bis));
        this.fehler.push({ ...stelle(), text: `#${z.id} hat ${z.werte.length} ${z.werte.length === 1 ? 'Wert' : 'Werte'}, zu ${z.klasse} gehören ${soll}. ${komma ? 'Zahlen haben hier einen Punkt: 2.5 statt 2,5.' : 'Was nicht angegeben ist, steht als $ da.'}` });
        continue;
      }
      for (const v of z.verweise) {
        const ziel = this.zeilen.get(v.ziel), a = attribute[v.wert];
        if (this.kaputt.has(v.ziel) || (ziel && !this.schema.entities[ziel.klasse])) {
          continue;
        }
        if (!ziel) {
          this.fehler.push({ von: v.von, bis: v.bis, text: `#${z.id} verweist auf #${v.ziel}, aber diese Zeile gibt es nicht.` });
        } else if (a && this.schema.entities[a.type] && !this.istEin(ziel.klasse, a.type)) {
          this.fehler.push({ von: v.von, bis: v.bis, text: `Bei ${a.name} gehört ein Verweis auf ${a.type} hin, #${v.ziel} ist aber ${ziel.klasse}.` });
        }
      }
      z.werte.forEach((w, i) => {
        const a = attribute[i], auswahl = this.schema.enums[a.type];
        if (!w.text) {
          this.fehler.push({ ...stelle(), text: `In #${z.id} fehlt der ${i + 1}. Wert (${a.name}). Nicht angegeben heißt $.` });
        } else if (auswahl && /^\./.test(w.text) && !auswahl.includes(w.text.replaceAll('.', ''))) {
          this.fehler.push({ ...stelle(w), text: `${w.text} gibt es bei ${a.name} nicht. Möglich: ${auswahl.slice(0, 12).map(x => `.${x}.`).join(', ')}${auswahl.length > 12 ? ' …' : ''}` });
        } else if (/^-?\d+$/.test(w.text) && this.grundart(a.type) === 'REAL') {
          this.hinweise.push({ ...stelle(w), text: `Maße schreibt man mit Punkt: ${w.text}. statt ${w.text}` });
        } else if (w.text === '$' && !a.optional) {
          this.hinweise.push({ ...stelle(w), text: `${a.name} ist Pflicht und darf nicht fehlen.` });
        }
        if (/[^\x00-\x7f]/.test(w.text)) {
          this.hinweise.push({ ...stelle(w), text: 'Umlaute stehen in IFC-Dateien verschlüsselt: ü ist \\X2\\00FC\\X0\\.' });
        }
      });
    }
  }
  private grundart(typ: string): string {
    let t = typ;
    for (let i = 0; i < 6 && this.schema.types[t]; i++) {
      t = this.schema.types[t];
    }
    return t;
  }

  istEin(klasse: string, ober: string): boolean {
    return !!this.schema.entities[klasse]?.inheritanceChain?.includes(ober);
  }
  kette(klasse: string): string[] {
    return this.schema.entities[klasse]?.inheritanceChain ?? [klasse];
  }
  attribute(klasse: string): IAttribut[] {
    const e = this.schema.entities[klasse], kette = this.kette(klasse);
    return e?.allAttributes?.map(a => ({ name: a.name, typ: a.type, liste: a.isList || a.isSet || a.isArray, aus: kette.find(k => this.schema.entities[k]?.attributes.some(x => x.name === a.name)) ?? klasse })) ?? [];
  }
  /** Der Wert, wie er dasteht: '#40', "'Wand'", '2.5', '(#1,#2)' */
  wert(id: number, attribut: string): string | undefined {
    const z = this.zeilen.get(id), i = z ? this.schema.entities[z.klasse]?.allAttributes?.findIndex(a => a.name === attribut) ?? -1 : -1;
    return i < 0 ? undefined : z!.werte[i]?.text;
  }
  ziele(id: number, attribut: string): number[] {
    return [...(this.wert(id, attribut) ?? '').matchAll(/#(\d+)/g)].map(m => Number(m[1]));
  }
  name(id: number): string {
    const k = this.zeilen.get(id)?.klasse ?? '', w = this.wert(id, 'Name') ?? this.wert(id, k.endsWith('Classification') || k === 'IfcClassificationReference' ? 'Name' : 'ProfileName') ?? this.wert(id, 'RepresentationIdentifier') ?? this.wert(id, 'ContextIdentifier');
    return w?.startsWith("'") ? klartext(w.slice(1, -1).replaceAll("''", "'")) : '';
  }
  /** In welcher Zeile steht diese Stelle im Text? */
  bei(p: number): IZeile | undefined {
    let a = 0, b = this.folge.length - 1;
    while (a <= b) {
      const m = (a + b) >> 1, z = this.folge[m];
      if (p < z.von) {
        b = m - 1;
      } else if (p > z.bis) {
        a = m + 1;
      } else {
        return z;
      }
    }
    return undefined;
  }
  get alle(): readonly IZeile[] {
    return this.folge;
  }

  /** Zu welchen Objekten mit Platz im Raum gehört diese Zeile? Eine Höhe gehört zur Wand, ein Merkmalsatz zu allen Wänden, die ihn haben. */
  bauteile(id: number): number[] {
    const gut = new Set<number>(), da = new Set<number>([id]), offen = [id], start = this.zeilen.get(id);
    if (!start) {
      return [];
    }
    if (this.istEin(start.klasse, 'IfcProduct')) {
      return this.istEin(start.klasse, 'IfcSpatialStructureElement') && start.klasse !== 'IfcSpace' ? this.darin(id) : [id];
    }
    if (this.istEin(start.klasse, 'IfcRelationship')) {
      return [...new Set(start.verweise.filter(v => this.attribute(start.klasse)[v.wert]?.name !== 'OwnerHistory').map(v => v.ziel).filter(x => this.istEin(this.zeilen.get(x)?.klasse ?? '', 'IfcElement') || this.zeilen.get(x)?.klasse === 'IfcSpace'))];
    }
    if (/Context|Unit|^IfcProject$|^IfcOwnerHistory$/.test(start.klasse)) {
      return [];
    }
    while (offen.length && da.size < 5000) {
      const x = offen.pop()!;
      for (const v of this.von.get(x) ?? []) {
        const z = this.zeilen.get(v)!;
        if (da.has(v) || /Context$/.test(z.klasse)) {
          continue;
        }
        da.add(v);
        if (this.istEin(z.klasse, 'IfcProduct')) {
          gut.add(v);
        } else if (this.istEin(z.klasse, 'IfcRelationship')) {
          // Von der Eigenschaft über die Beziehung zu den Bauteilen, aber nicht wieder zurück zu anderen Eigenschaften
          z.verweise.filter(w => /^Related(Objects|Elements)$/.test(this.attribute(z.klasse)[w.wert]?.name ?? '')).forEach(w => this.istEin(this.zeilen.get(w.ziel)?.klasse ?? '', 'IfcProduct') && gut.add(w.ziel));
        } else {
          offen.push(v);
        }
      }
    }
    return [...gut].filter(x => !this.istEin(this.zeilen.get(x)!.klasse, 'IfcSpatialStructureElement') || this.zeilen.get(x)!.klasse === 'IfcSpace');
  }
  /** Alles, was in einem Geschoss oder Gebäude steht */
  private darin(id: number, tiefe = 0): number[] {
    return tiefe > 6 ? [] : (this.von.get(id) ?? []).flatMap(v => {
      const k = this.zeilen.get(v)!.klasse;
      return k === 'IfcRelContainedInSpatialStructure' && this.ziele(v, 'RelatingStructure').includes(id) ? this.ziele(v, 'RelatedElements')
        : k === 'IfcRelAggregates' && this.ziele(v, 'RelatingObject').includes(id) ? this.ziele(v, 'RelatedObjects').flatMap(x => (this.istEin(this.zeilen.get(x)?.klasse ?? '', 'IfcSpatialStructureElement') && this.zeilen.get(x)?.klasse !== 'IfcSpace' ? this.darin(x, tiefe + 1) : [])) : [];
    });
  }

  /** Eigenschaften eines Bauteils über seine Beziehungen, ohne die des Typs */
  merkmale(bauteil: number, satz: string): Map<string, string> {
    const r = new Map<string, string>();
    for (const v of this.von.get(bauteil) ?? []) {
      if (this.zeilen.get(v)!.klasse === 'IfcRelDefinesByProperties' && this.ziele(v, 'RelatedObjects').includes(bauteil)) {
        for (const s of this.ziele(v, 'RelatingPropertyDefinition').filter(x => this.name(x) === satz)) {
          this.ziele(s, 'HasProperties').forEach(p => r.set(this.name(p), this.wert(p, 'NominalValue') ?? '$'));
        }
      }
    }
    return r;
  }
}

/** IFCLABEL('F30') wird F30, 2.5 bleibt 2.5 */
export const einfach = (w: string): string => {
  const t = w.replace(/^IFC\w+\((.*)\)$/s, '$1').trim();
  return t.startsWith("'") ? klartext(t.slice(1, -1).replaceAll("''", "'")) : t;
};

// ---- Ziele: Woran erkennt die Seite, dass eine Aufgabe gelöst ist?

export type Vergleich = 'genau' | 'mindestens' | 'hoechstens' | 'enthaelt' | 'ohne' | 'fehlt';
export interface IZiel {
  /** Nummer einer Zeile samt Attribut … */
  zeile?: number;
  attribut?: string;
  /** … oder wie oft eine Klasse vorkommt … */
  klasse?: string;
  /** … oder ein Merkmal an einem Bauteil. Ohne „merkmal“ zählt, wie viele im Satz stehen. */
  bauteil?: number;
  satz?: string;
  merkmal?: string;
  /** Bei Listen wie Koordinaten: der wievielte Wert, ab 1 */
  stelle?: number;
  ist: Vergleich;
  wert?: string | number;
}

export function erfuellt(d: Datei, z: IZiel): boolean {
  let w: string | undefined;
  if (z.klasse) {
    w = String(d.alle.filter(x => d.istEin(x.klasse, z.klasse!)).length);
  } else if (z.bauteil !== undefined) {
    const m = d.merkmale(z.bauteil, z.satz ?? '');
    w = z.merkmal ? m.get(z.merkmal) : String(m.size);
  } else if (z.zeile !== undefined) {
    w = z.attribut ? d.wert(z.zeile, z.attribut) : d.zeilen.get(z.zeile)?.klasse;
  }
  if (z.ist === 'fehlt') {
    return w === undefined || w === '$';
  }
  if (w === undefined) {
    return false;
  }
  if (z.stelle) {
    w = w.replace(/^\(|\)$/g, '').split(',')[z.stelle - 1] ?? '';
  }
  const ist = einfach(w), soll = String(z.wert ?? '');
  const liste = () => ist.replace(/[()\s]/g, '').split(',').includes(soll);
  switch (z.ist) {
    case 'genau': return typeof z.wert === 'number' ? Math.abs(Number.parseFloat(ist) - z.wert) < 1e-6 : ist === soll;
    case 'mindestens': return Number.parseFloat(ist) >= Number(z.wert) - 1e-6;
    case 'hoechstens': return Number.parseFloat(ist) <= Number(z.wert) + 1e-6;
    case 'enthaelt': return liste();
    case 'ohne': return !liste();
  }
}
