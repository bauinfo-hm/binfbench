/** IDS selbst schreiben: Anforderungen im Formular zusammenstellen, am offenen Modell ausprobieren, als .ids speichern */
import type { IDSConstraint, IDSDocument, IDSFacet, IDSSpecification } from '@ifc-lite/ids';

import { deutsch, einzahl, mehrzahl } from './begriffe.ts';
import type { IAngabe } from './lesen.ts';
import { el, fragen, hinweis, knopf, satz, speichern, taste } from './oberflaeche.ts';
import type { Umgebung } from './umgebung.ts';

type Wie = 'da' | 'gleich' | 'eine' | 'min' | 'max';
interface IBedingung {
  /** '' ist eine Eigenschaft, sonst material, klassifikation oder der Name eines Attributs wie Name */
  was: string;
  satz: string;
  name: string;
  typ: string;
  wie: Wie;
  wert: string;
}
interface IRegel {
  titel: string;
  text: string;
  klasse: string;
  /** Mindestens ein solches Bauteil muss es geben. */
  muss: boolean;
  nur: IBedingung | null;
  verlangt: IBedingung[];
  /** So stand es in der geladenen Datei. Was das Formular nicht kennt, bleibt dadurch erhalten. */
  alt?: IDSSpecification;
  /** Diese Anforderung kann das Formular nicht zeigen. */
  fest?: boolean;
}
interface IEntwurf {
  info: IDSDocument['info'];
  regeln: IRegel[];
}
const ENTWURF = 'binf-ifc-ids-entwurf';
const ATTRIBUTE: [string, string][] = [['Name', 'Name'], ['Description', 'Beschreibung (Description)'], ['ObjectType', 'Typ (ObjectType)'], ['Tag', 'Kennzeichen (Tag)']];
const TYPEN: [string, string][] = [['IFCLABEL', 'Text (IfcLabel)'], ['IFCIDENTIFIER', 'Kennzeichen (IfcIdentifier)'], ['IFCTEXT', 'langer Text (IfcText)'], ['IFCBOOLEAN', 'Ja oder Nein (IfcBoolean)'], ['IFCINTEGER', 'ganze Zahl (IfcInteger)'], ['IFCREAL', 'Zahl (IfcReal)'],
  ['IFCLENGTHMEASURE', 'Länge in m'], ['IFCPOSITIVELENGTHMEASURE', 'Länge größer 0 in m'], ['IFCAREAMEASURE', 'Fläche in m²'], ['IFCVOLUMEMEASURE', 'Volumen in m³'], ['IFCTHERMALTRANSMITTANCEMEASURE', 'U-Wert in W/(m²K)']];
const ganz = (typ: string) => /INTEGER|COUNT/.test(typ), istZahl = (typ: string) => ganz(typ) || /MEASURE$|REAL$/.test(typ), jaNein = (typ: string) => /BOOLEAN|LOGICAL/.test(typ);
const leer = (): IBedingung => ({ was: '', satz: '', name: '', typ: 'IFCLABEL', wie: 'da', wert: '' });

// ---- Zwischen Formular und IDS übersetzen

function grenze(b: IBedingung): IDSConstraint | undefined {
  const w = b.wert.trim(), z = istZahl(b.typ) && !b.was, norm = (x: string) => (z ? x.trim().replace(',', '.') : x.trim());
  switch (b.wie) {
    case 'da': return undefined;
    case 'gleich': return { type: 'simpleValue', value: norm(w) };
    // Bei Zahlen trennt das Semikolon, sonst wäre 0,24 zwei Werte.
    case 'eine': return { type: 'enumeration', base: z ? (ganz(b.typ) ? 'xs:integer' : 'xs:double') : 'xs:string', values: w.split(z ? ';' : /[,;]/).map(norm).filter(Boolean) };
    default: return { type: 'bounds', base: ganz(b.typ) ? 'xs:integer' : 'xs:double', ...(b.wie === 'min' ? { minInclusive: Number(norm(w)) } : { maxInclusive: Number(norm(w)) }) };
  }
}
const einfach = (value: string): IDSConstraint => ({ type: 'simpleValue', value });
function facette(b: IBedingung): IDSFacet {
  const value = grenze(b);
  return b.was === 'material' ? { type: 'material', value } : b.was === 'klassifikation' ? { type: 'classification', system: einfach(b.satz), value } : b.was ? { type: 'attribute', name: einfach(b.was), value }
    : { type: 'property', propertySet: einfach(b.satz), baseName: einfach(b.name), dataType: einfach(b.typ), value };
}
function bedingung(f: IDSFacet): IBedingung | null {
  const wort = (c?: IDSConstraint) => (c?.type === 'simpleValue' && !c.toleranceRule ? c.value : null);
  const b = leer(), v = f.type === 'entity' || f.type === 'partOf' ? undefined : f.value;
  if (f.type === 'property') {
    const [satz, name, typ] = [f.propertySet, f.baseName, f.dataType].map(wort);
    if (satz === null || name === null || typ === null || f.uri) {
      return null;
    }
    Object.assign(b, { satz, name, typ: typ.toUpperCase() });
  } else if (f.type === 'attribute' && ATTRIBUTE.some(a => a[0] === wort(f.name))) {
    b.was = wort(f.name)!;
  } else if (f.type === 'material') {
    b.was = 'material';
  } else if (f.type === 'classification' && wort(f.system) !== null) {
    Object.assign(b, { was: 'klassifikation', satz: wort(f.system) });
  } else {
    return null;
  }
  if (!v) {
    return b;
  }
  if (v.type !== 'simpleValue' && v.and?.length) {
    return null;
  }
  const deutscheZahl = (x: string | number) => (istZahl(b.typ) && !b.was ? String(x).replace('.', ',') : String(x));
  if (v.type === 'simpleValue') {
    return v.toleranceRule ? null : { ...b, wie: 'gleich', wert: deutscheZahl(v.value) };
  }
  if (v.type === 'enumeration') {
    return v.toleranceRule || v.values.some(x => /[,;]/.test(x)) ? null : { ...b, wie: 'eine', wert: v.values.map(deutscheZahl).join('; ') };
  }
  if (v.type === 'bounds') {
    const { type: _, base: __, minInclusive: min, maxInclusive: max, ...rest } = v;
    return Object.values(rest).some(x => x !== undefined) || (min === undefined) === (max === undefined) ? null : { ...b, wie: min === undefined ? 'max' : 'min', wert: deutscheZahl((min ?? max)!) };
  }
  return null;
}
function regel(s: IDSSpecification): IRegel {
  const [erste, ...weitere] = s.applicability.facets, nur = weitere[0] ? bedingung(weitere[0]) : null, verlangt = s.requirements.map(r => (r.optionality === 'required' ? bedingung(r.facet) : null));
  const klasse = erste?.type === 'entity' && !erste.predefinedType && erste.name.type === 'simpleValue' ? erste.name.value : '';
  const fest = !klasse || weitere.length > 1 || (weitere.length === 1 && !nur) || verlangt.some(b => !b) || s.maxOccurs === 0 || (typeof s.maxOccurs === 'number') || (s.minOccurs ?? 0) > 1;
  return { titel: s.name, text: s.description ?? '', klasse, muss: (s.minOccurs ?? 0) > 0, nur, verlangt: verlangt.filter(b => !!b), alt: s, ...(fest ? { fest } : {}) };
}
const beschreibung = (b: IBedingung, kurz = false): string => {
  const was = b.was === 'material' ? 'Material' : b.was === 'klassifikation' ? `Klassifikation ${b.satz}` : b.was ? ATTRIBUTE.find(a => a[0] === b.was)![1].replace(/ \(.*/, '') : deutsch(b.name) || b.name;
  const wert = jaNein(b.typ) && !b.was ? (b.wert === 'true' ? 'Ja' : 'Nein') : b.wert || '…';
  return `${was} ${{ da: 'angegeben', gleich: kurz ? wert : `ist ${wert}`, eine: `ist eines von ${wert}`, min: `mindestens ${wert}`, max: `höchstens ${wert}` }[b.wie]}`;
};
const vorschlag = (r: IRegel) => `${mehrzahl(r.klasse)}${r.nur ? ` (${beschreibung(r.nur, true)})` : ''}: ${r.verlangt.map(b => beschreibung(b)).join(', ')}`;

function dokument(e: IEntwurf): IDSDocument {
  return {
    info: { ...e.info, title: e.info.title.trim() || 'Meine Anforderungen' }, specifications: e.regeln.map((r, i) => (r.fest ? r.alt! : {
      ...(r.alt ?? { id: `s${i + 1}`, ifcVersions: ['IFC2X3', 'IFC4', 'IFC4X3_ADD2'] }), name: r.titel.trim() || vorschlag(r), description: r.text.trim() || undefined, minOccurs: r.muss ? 1 : 0, maxOccurs: 'unbounded',
      applicability: { facets: [{ type: 'entity', name: einfach(r.klasse.toUpperCase()) }, ...(r.nur ? [facette(r.nur)] : [])] },
      requirements: r.verlangt.map((b, j) => ({ ...(r.alt?.requirements[j] ?? {}), id: `s${i + 1}r${j + 1}`, facet: facette(b), optionality: 'required' }))
    } satisfies IDSSpecification))
  };
}

// ---- Formular

export class Idsbau {
  readonly node = el('div', 'stapel');
  private e!: IEntwurf;
  private titel = el('input');
  private regeln = el('div', 'stapel');

  constructor(private u: Umgebung, private tun: { pruefen(text: string, name: string): Promise<void>; zurueck(): void }) {}

  /** doc: eine geladene Datei bearbeiten, sonst am eigenen Entwurf weiterschreiben */
  async oeffnen(doc: IDSDocument | null): Promise<boolean> {
    let alt: IEntwurf | null = null;
    try {
      alt = JSON.parse(localStorage.getItem(ENTWURF) ?? 'null');
    } catch { /* beschädigter Entwurf: dann eben neu */ }
    if (doc && alt && alt.info.title !== doc.info.title && (await fragen('Entwurf ersetzen?', [`Du hast schon „${alt.info.title}“ angefangen. Das Formular merkt sich nur einen Entwurf. Speichere ihn vorher, wenn du ihn behalten willst.`], 'Ersetzen')) === null) {
      return false;
    }
    this.e = doc ? { info: { ...doc.info }, regeln: doc.specifications.map(regel) } : alt ?? this.neu();
    this.bauen(this.e.regeln.length === 1 ? 0 : -1);
    return true;
  }
  private neu(): IEntwurf {
    return { info: { title: 'Meine Anforderungen' }, regeln: [this.anfang()] };
  }
  /** Zum Anfangen steht schon etwas da, das zum offenen Modell passt. */
  private anfang(): IRegel {
    const klasse = this.klassen[0] ?? 'IfcWall', a = this.angaben(klasse).find(x => x.name === 'FireRating') ?? this.angaben(klasse)[0];
    return { titel: '', text: '', klasse, muss: false, nur: null, verlangt: [a ? { ...leer(), satz: a.satz, name: a.name, typ: a.typ } : { ...leer(), was: 'Name' }] };
  }
  private get klassen(): string[] {
    const je = new Map<string, number>();
    this.u.teile.forEach(t => je.set(t.klasse, (je.get(t.klasse) ?? 0) + 1));
    return [...je].sort((a, b) => Number(b[0] === 'IfcWall') - Number(a[0] === 'IfcWall') || b[1] - a[1]).map(x => x[0]);
  }
  /** Was die offenen Modelle zu dieser Bauteilart schon wissen, aus höchstens 300 Bauteilen je Modell */
  private angaben(klasse: string): IAngabe[] {
    const r = new Map<string, IAngabe>();
    for (const m of this.u.modelle.filter(x => x.an)) {
      m.angaben(this.u.szene.von(m).filter(t => t.klasse.toUpperCase() === klasse.toUpperCase()).slice(0, 300).map(t => t.id)).forEach(a => {
        const k = `${a.satz}|${a.name}`, da = r.get(k);
        da ? a.werte.forEach(w => da.werte.add(w)) : r.set(k, a);
      });
    }
    return [...r.values()].sort((a, b) => a.satz.localeCompare(b.satz) || a.name.localeCompare(b.name));
  }
  private merken = () => localStorage.setItem(ENTWURF, JSON.stringify(this.e));

  private bauen(auf: number): void {
    const { e, titel } = this;
    Object.assign(titel, { value: e.info.title, maxLength: 200 });
    titel.oninput = () => {
      e.info.title = titel.value;
      this.merken();
    };
    const form: HTMLFormElement = el('form', 'stapel', el('h3', '', 'IDS selbst schreiben'), satz('Lege fest, welche Angaben in einem Modell stehen müssen. Jede Anforderung sagt, für welche Bauteile sie gilt und was dort stehen muss.'), el('label', '', 'Titel der Datei', titel), this.regeln,
      taste('plus', 'Weitere Anforderung', () => {
        e.regeln.push(this.anfang());
        this.merken();
        this.zeichnen(e.regeln.length - 1);
      }), el('div', 'leiste', taste('ausfuehren', 'Am Modell prüfen', () => this.fertig(form, async text => this.tun.pruefen(text, this.dateiname)), '', 'haupt'),
        taste('sichern', 'Als IDS-Datei speichern', () => this.fertig(form, async text => speichern(this.dateiname, new Blob([text], { type: 'application/xml' })))),
        taste('links', 'Zurück', () => this.tun.zurueck()), taste('loeschen', 'Neu anfangen', async () => {
          if ((await fragen('Neu anfangen?', ['Alle Anforderungen in diesem Formular werden gelöscht. Gespeicherte Dateien bleiben.'], 'Löschen')) !== null) {
            localStorage.removeItem(ENTWURF);
            this.e = this.neu();
            this.bauen(0);
          }
        })), el('small', '', 'Der Entwurf bleibt in diesem Browser. Eine IDS-Datei können auch andere Programme prüfen, zum Beispiel Solibri.'));
    form.addEventListener('submit', ev => ev.preventDefault());
    form.querySelectorAll('button').forEach(k => (k.type = 'button'));
    this.node.replaceChildren(form);
    this.zeichnen(auf);
  }
  private get dateiname(): string {
    return `${this.e.info.title.trim().replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80) || 'Anforderungen'}.ids`;
  }

  private async fertig(form: HTMLFormElement, dann: (text: string) => Promise<void>): Promise<void> {
    if (!this.e.regeln.length) {
      return hinweis('Es gibt noch keine Anforderung.');
    }
    // Ein leeres Feld in einer zugeklappten Anforderung könnte der Browser nicht zeigen.
    form.querySelectorAll<HTMLInputElement>('input:invalid, select:invalid').forEach(f => (f.closest('details')!.open = true));
    if (!form.reportValidity()) {
      return;
    }
    const { auditIDSDocument, writeIdsXml } = await import('@ifc-lite/ids');
    try {
      const text = writeIdsXml(dokument(this.e), { canonical: true }), mangel = (await auditIDSDocument(text)).issues.filter(i => i.severity === 'error');
      if (mangel.length) {
        console.warn(mangel);
        hinweis(`Die Datei entspricht nicht ganz der Norm: ${mangel[0].message}`, 12_000);
      }
      await dann(text);
    } catch (f) {
      console.error(f);
      hinweis('So lässt sich keine IDS-Datei schreiben. Prüfe, ob alle Werte zum Datentyp passen.', 9000);
    }
  }

  private zeichnen(auf: number): void {
    this.regeln.replaceChildren(...this.e.regeln.map((r, i) => this.karte(r, i, i === auf)));
  }
  private karte(r: IRegel, i: number, offen: boolean): HTMLElement {
    const { e } = this, name = el('span', 'name'), d = el('details', 'pruefung', el('summary', '', name));
    const geaendert = () => {
      name.textContent = r.titel || (r.fest ? 'Anforderung' : vorschlag(r));
      this.merken();
    };
    const weg = taste('loeschen', 'Anforderung löschen', () => {
      e.regeln.splice(i, 1);
      this.merken();
      this.zeichnen(-1);
    });
    const innen = el('div', 'darunter');
    d.append(innen);
    d.open = offen;
    const bauen = () => {
      if (r.fest) {
        return innen.replaceChildren(satz('Diese Anforderung ist aufwendiger, als das Formular zeigen kann. Sie bleibt in der Datei, wie sie ist.'), weg);
      }
      const klasse = el('select'), titel = el('input'), text = el('input'), muss = el('input'), hier = this.klassen;
      const alle = hier.some(k => k.toUpperCase() === r.klasse.toUpperCase()) ? hier : [...hier, r.klasse];
      klasse.append(...alle.map(k => new Option(`${mehrzahl(k)} (${k})`, k)), new Option('andere Klasse …', '*'));
      klasse.value = alle.find(k => k.toUpperCase() === r.klasse.toUpperCase())!;
      klasse.onchange = async () => {
        if (klasse.value === '*') {
          const feld = el('input');
          Object.assign(feld, { required: true, pattern: 'Ifc[A-Za-z0-9]+', placeholder: 'IfcFooting' });
          feld.setAttribute('aria-label', 'IFC-Klasse');
          r.klasse = (await fragen('Andere Klasse', ['Wie heißt sie in IFC? Der Name beginnt mit Ifc.', feld], 'Übernehmen', feld)) ?? r.klasse;
        } else {
          r.klasse = klasse.value;
        }
        geaendert();
        bauen();
      };
      Object.assign(titel, { value: r.titel, placeholder: 'wird sonst aus der Anforderung gebildet', maxLength: 200 });
      titel.oninput = () => ((r.titel = titel.value), geaendert());
      Object.assign(text, { value: r.text, placeholder: 'freiwillig', maxLength: 1000 });
      text.oninput = () => ((r.text = text.value), geaendert());
      Object.assign(muss, { type: 'checkbox', checked: r.muss });
      muss.onchange = () => ((r.muss = muss.checked), geaendert());
      const angaben = this.angaben(r.klasse), neu = () => (geaendert(), bauen());
      innen.replaceChildren(
        el('label', '', 'Gilt für', klasse),
        ...(r.nur ? [el('fieldset', '', el('legend', '', 'aber nur, wenn'), ...this.felder(r.nur, angaben, neu, geaendert), knopf('Einschränkung entfernen', () => ((r.nur = null), neu())))]
          : [taste('trennen', 'Nur für manche davon', () => ((r.nur = { ...leer(), ...(angaben[0] ? { satz: angaben[0].satz, name: angaben[0].name, typ: angaben[0].typ } : { was: 'Name' }), wie: 'gleich' }), neu()))]),
        ...r.verlangt.map((b, j) => el('fieldset', '', el('legend', '', j ? 'und außerdem' : 'Verlangt wird'), ...this.felder(b, angaben, neu, geaendert), ...(r.verlangt.length > 1 ? [knopf('Entfernen', () => (r.verlangt.splice(j, 1), neu()))] : []))),
        taste('plus', 'Noch eine Angabe verlangen', () => (r.verlangt.push({ ...leer(), was: 'Name' }), neu())),
        el('label', 'haken', muss, el('span', '', `Mindestens ein Bauteil dieser Art muss vorkommen (${einzahl(r.klasse)})`)), el('label', '', 'Titel', titel), el('label', '', 'Warum? Hinweis für andere', text), weg
      );
      innen.querySelectorAll('button').forEach(k => (k.type = 'button'));
    };
    bauen();
    geaendert();
    return d;
  }

  /** Die Felder einer Bedingung: was, wie, welcher Wert */
  private felder(b: IBedingung, angaben: IAngabe[], neu: () => void, geaendert: () => void): HTMLElement[] {
    const was = el('select'), wie = el('select'), r: HTMLElement[] = [el('label', '', 'Angabe', was)];
    const gruppe = (name: string, o: HTMLOptionElement[]) => {
      const g = el('optgroup');
      g.label = name;
      g.append(...o);
      return g;
    };
    const schluessel = `p:${b.satz}|${b.name}`, da = angaben.find(a => `p:${a.satz}|${a.name}` === schluessel);
    was.append(gruppe('Allgemein', [...ATTRIBUTE.map(([a, wort]) => new Option(wort, `a:${a}`)), new Option('Material', 'a:material'), new Option('Klassifikation', 'a:klassifikation')]),
      ...[...new Set(angaben.map(a => a.satz))].map(s => gruppe(s, angaben.filter(a => a.satz === s).map(a => new Option(deutsch(a.name) ? `${deutsch(a.name)} (${a.name})` : a.name, `p:${s}|${a.name}`)))),
      gruppe('Nicht im Modell', [new Option('andere Eigenschaft …', 'p:')]));
    was.value = b.was ? `a:${b.was}` : da ? schluessel : 'p:';
    was.onchange = () => {
      const [art, rest] = [was.value[0], was.value.slice(2)], a = angaben.find(x => `${x.satz}|${x.name}` === rest);
      Object.assign(b, { ...leer(), wie: b.wie }, art === 'a' ? { was: rest } : a ? { satz: a.satz, name: a.name, typ: a.typ } : {});
      if (['min', 'max'].includes(b.wie) && (b.was || !istZahl(b.typ))) {
        b.wie = 'gleich';
      }
      neu();
    };
    const feld = (wort: string, k: 'satz' | 'name', hilfe: string) => {
      const f = el('input');
      Object.assign(f, { value: b[k], required: true, placeholder: hilfe, maxLength: 200 });
      f.oninput = () => ((b[k] = f.value.trim()), geaendert());
      r.push(el('label', '', wort, f));
    };
    if (b.was === 'klassifikation') {
      feld('System', 'satz', 'DIN 276');
    } else if (!b.was && !da) {
      const typ = el('select');
      typ.append(...TYPEN.map(([t, wort]) => new Option(wort, t)), ...(TYPEN.some(t => t[0] === b.typ) ? [] : [new Option(b.typ, b.typ)]));
      typ.value = b.typ;
      typ.onchange = () => ((b.typ = typ.value), (b.wert = ''), neu());
      feld('Gruppe (Property Set)', 'satz', 'Pset_WallCommon');
      feld('Name der Eigenschaft', 'name', 'FireRating');
      r.push(el('label', '', 'Art des Werts', typ));
    }
    const z = !b.was && istZahl(b.typ);
    wie.append(new Option('ist angegeben', 'da'), new Option(b.was === 'klassifikation' ? 'hat die Nummer' : 'ist genau', 'gleich'), ...(!b.was && jaNein(b.typ) ? [] : [new Option('ist eines von', 'eine')]), ...(z ? [new Option('ist mindestens', 'min'), new Option('ist höchstens', 'max')] : []));
    wie.value = b.wie;
    wie.onchange = () => ((b.wie = wie.value as Wie), neu());
    r.push(el('label', '', 'Bedingung', wie));
    if (b.wie !== 'da' && !b.was && jaNein(b.typ)) {
      const w = el('select');
      w.append(new Option('Ja', 'true'), new Option('Nein', 'false'));
      b.wert = b.wert === 'false' ? 'false' : 'true';
      w.value = b.wert;
      w.onchange = () => ((b.wert = w.value), geaendert());
      r.push(el('label', '', 'Wert', w));
    } else if (b.wie !== 'da') {
      const w = el('input');
      Object.assign(w, { value: b.wert, required: true, maxLength: 1000, ...(z ? { inputMode: 'decimal', pattern: b.wie === 'eine' ? '[-0-9,.; ]+' : '-?[0-9]+([,.][0-9]+)?' } : {}) });
      w.oninput = () => ((b.wert = w.value), geaendert());
      const beispiele = [...(da && !b.was ? da.werte : [])].slice(0, 4);
      r.push(el('label', '', b.wie === 'eine' ? 'Werte, mit Semikolon getrennt' : z ? 'Wert in Grundeinheiten wie m, m², m³' : 'Wert', w, ...(beispiele.length ? [el('small', '', `Im Modell steht zum Beispiel: ${beispiele.join('; ')}`)] : [])));
    }
    return r;
  }
}
