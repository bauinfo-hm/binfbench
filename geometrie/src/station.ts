/** Was eine Station ist, und der Halter, der ihr Zustand, Bühne und Bedienfeld gibt. Eine Station kennt keine Aufgaben und keine Kurse: Die stehen in der Inhaltsdatei. */
import type { Buehne } from './buehne.ts';
import { de, el, klemme, kurz, wenigBewegung, zeichen } from './helfer.ts';

export type Feld =
  | { art: 'regler'; name: string; einheit?: string; von: number; bis: number; schritt: number }
  | { art: 'wahl'; name: string; werte: Record<string, string>; zeichen?: Record<string, string> }
  | { art: 'schalter'; name: string };
/** Zwischen Zahl und Einheit steht ein Leerzeichen, nur beim Winkel nicht. */
const einheit = (e?: string): string => !e ? '' : e === '°' ? e : ` ${e}`;
export interface IWert { name: string; einheit?: string; stellen?: number; art?: 'rot' }
export type Werte = Record<string, number | null>;
export type Zustand = Record<string, unknown>;
export interface ILaufend<Z> { zeigen(z: Z, neu: boolean): Werte; zu?(): void }
export interface IStation<Z = Zustand> {
  id: string;
  titel: string;
  /** Ein Satz für die Auswahl beim Zusammenstellen */
  kurz: string;
  /** Ohne 3D-Ansicht */
  flach?: boolean;
  /** Ohne Aufgaben merkt sich der Browser, was hier entsteht. */
  merkt?: boolean;
  start: Z;
  /** Wie ein Eintrag aussieht, wenn eine Liste am Anfang leer ist */
  muster?: Partial<Z>;
  felder: Partial<Record<keyof Z, Feld>>;
  /** Alles, was sich in Aufgaben prüfen lässt */
  werte: Record<string, IWert>;
  /** Bringt einen Zustand aus einer fremden Datei in Ordnung, soweit das der Abgleich mit start nicht schon tut */
  saeubern?(z: Z): Z;
  auf(h: Halter<Z>): ILaufend<Z>;
}

/** Übernimmt aus einer fremden Datei nur, was zur Vorlage passt: gleiche Art, endliche Zahlen, begrenzte Längen. */
export function passend<T>(vorlage: T, fremd: unknown, feld?: Feld): T {
  if (feld?.art === 'regler') return (typeof fremd === 'number' && Number.isFinite(fremd) ? klemme(fremd, feld.von, feld.bis) : vorlage) as T;
  if (feld?.art === 'wahl') return (typeof fremd === 'string' && Object.hasOwn(feld.werte, fremd) ? fremd : vorlage) as T;
  if (typeof vorlage === 'number') return (typeof fremd === 'number' && Number.isFinite(fremd) && Math.abs(fremd) < 1e5 ? fremd : vorlage) as T;
  if (typeof vorlage === 'string') return (typeof fremd === 'string' && fremd.length <= 20000 ? fremd : vorlage) as T;
  if (typeof vorlage === 'boolean') return (typeof fremd === 'boolean' ? fremd : vorlage) as T;
  if (Array.isArray(vorlage)) {
    if (!Array.isArray(fremd) || fremd.length > 400 || !vorlage.length) return vorlage;
    if (typeof vorlage[0] === 'number' && fremd.length !== vorlage.length) return vorlage;
    return fremd.map(f => passend(vorlage[0], f)) as T;
  }
  if (vorlage && typeof vorlage === 'object') {
    const f = (fremd && typeof fremd === 'object' ? fremd : {}) as Zustand;
    return Object.fromEntries(Object.entries(vorlage).map(([k, v]) => [k, passend(v, f[k])])) as T;
  }
  return vorlage;
}
export function zustandLesen(s: IStation, fremd: unknown): Zustand {
  const f = (fremd && typeof fremd === 'object' ? fremd : {}) as Zustand;
  const z = Object.fromEntries(Object.entries(s.start).map(([k, v]) => {
    const m = s.muster?.[k];
    return [k, f[k] === undefined ? structuredClone(v) : m !== undefined && Array.isArray(f[k]) ? passend(m, f[k]) : passend(structuredClone(v), f[k], s.felder[k])];
  }));
  return s.saeubern ? s.saeubern(z) : z;
}

const SPIEL = 'M7 4l13 8-13 8z', HALT = 'M8 5v14M16 5v14';
let nr = 0;

export class Halter<Z = Zustand> {
  z!: Z;
  /** Wird nach jeder Änderung aufgerufen */
  private nach: ((z: Z, w: Werte) => void)[] = [];
  private lauf = 0;
  constructor(readonly station: IStation<Z>, readonly buehne: Buehne, readonly platz: HTMLElement, readonly seite: HTMLElement, private melden: (patch: Partial<Z>, neu: boolean, spielend: boolean) => void) {}
  aendern(patch: Partial<Z>, neu = false): void { this.melden(patch, neu, false); }
  nachher(ruf: (z: Z, w: Werte) => void): void { this.nach.push(ruf); }
  aktualisieren(w: Werte): void { this.nach.forEach(r => r(this.z, w)); }
  anhalten(): void { cancelAnimationFrame(this.lauf); this.lauf = 0; }

  eigenes<E extends HTMLElement>(e: E, wo: HTMLElement = this.seite): E { wo.append(e); return e; }
  block(titel: string, ...kinder: (Node | string)[]): HTMLElement { return this.eigenes(el('section.block', null, titel ? el('h2', null, titel) : null, ...kinder)); }

  regler(k: keyof Z, wo: HTMLElement = this.seite): HTMLElement {
    const f = this.station.felder[k] as Extract<Feld, { art: 'regler' }>, id = `f${++nr}`;
    return this.reglerFrei(f, z => z[k] as number, v => this.aendern({ [k]: v } as Partial<Z>), wo, id);
  }
  /** Ein Regler für einen Wert, der tiefer im Zustand steckt */
  reglerFrei(f: Omit<Extract<Feld, { art: 'regler' }>, 'art'>, lesen: (z: Z) => number, schreiben: (v: number) => void, wo: HTMLElement = this.seite, id = `f${++nr}`): HTMLElement {
    const stellen = (String(f.schritt).split('.')[1] ?? '').length;
    const e = el('input', { type: 'range', id, min: String(f.von), max: String(f.bis), step: String(f.schritt) }), a = el('output', { htmlFor: id });
    e.oninput = () => { this.anhalten(); schreiben(+e.value); };
    this.nachher(z => { const v = lesen(z); if (+e.value !== v) e.value = String(v); a.textContent = `${de(v, stellen)}${einheit(f.einheit)}`; e.setAttribute('aria-valuetext', a.textContent); });
    return this.eigenes(el('div.regler', null, el('label', { htmlFor: id }, f.name), a, e), wo);
  }
  wahl(k: keyof Z, wo: HTMLElement = this.seite): HTMLElement {
    return this.wahlFrei(this.station.felder[k] as Extract<Feld, { art: 'wahl' }>, z => z[k] as string, w => this.aendern({ [k]: w } as Partial<Z>, true), wo);
  }
  /** Eine Auswahl für einen Wert, der tiefer im Zustand steckt */
  wahlFrei(f: Omit<Extract<Feld, { art: 'wahl' }>, 'art'>, lesen: (z: Z) => string, schreiben: (w: string) => void, wo: HTMLElement = this.seite): HTMLElement {
    const name = `f${++nr}`, teile = Object.entries(f.werte).map(([w, t]) => {
      const e = el('input', { type: 'radio', name, value: w, onchange: () => { this.anhalten(); schreiben(w); } });
      this.nachher(z => { e.checked = lesen(z) === w; });
      return el('label', null, e, f.zeichen?.[w] ? zeichen(f.zeichen[w]) : null, el('span', null, t));
    });
    return this.eigenes(el('fieldset.wahl', null, el('legend', null, f.name), el('div', null, ...teile)), wo);
  }
  schalter(k: keyof Z, wo: HTMLElement = this.seite): HTMLElement {
    const f = this.station.felder[k] as Extract<Feld, { art: 'schalter' }>;
    const e = el('input', { type: 'checkbox', onchange: () => this.aendern({ [k]: e.checked } as Partial<Z>) });
    this.nachher(z => { e.checked = !!z[k]; });
    return this.eigenes(el('label.schalter', null, e, f.name), wo);
  }
  knopf(text: string, tun: () => void, pfad = '', wo: HTMLElement = this.seite): HTMLButtonElement {
    return this.eigenes(el('button.knopf.zweit', { type: 'button', onclick: tun }, pfad ? zeichen(pfad) : null, text), wo);
  }
  /** Lässt einen Regler von selbst laufen */
  abspielen(k: keyof Z, text: string, sekunden: number, wo: HTMLElement = this.seite): void {
    const f = this.station.felder[k] as Extract<Feld, { art: 'regler' }>;
    const b = el('button.knopf.zweit', { type: 'button' });
    const malen = () => b.replaceChildren(zeichen(this.lauf ? HALT : SPIEL), this.lauf ? 'Anhalten' : text);
    b.onclick = () => {
      if (this.lauf) { this.anhalten(); malen(); return; }
      const anfang = performance.now(), dauer = wenigBewegung() ? 1 : sekunden * 1000;
      const schritt = (jetzt: number) => {
        const t = Math.min(1, Math.max(0, jetzt - anfang) / dauer);
        this.lauf = t < 1 ? requestAnimationFrame(schritt) : 0;
        this.melden({ [k]: f.von + (f.bis - f.von) * t } as Partial<Z>, false, t < 1);
        if (t >= 1) malen();
      };
      this.lauf = requestAnimationFrame(schritt);
      malen();
    };
    this.nachher(() => malen());
    wo.append(b);
  }
  /** Kennzahlen. Was null ist, gibt es gerade nicht. */
  zahlen(...namen: string[]): HTMLElement {
    const liste = el('dl.zahlen');
    for (const n of namen) {
      const w = this.station.werte[n], a = el('dd');
            liste.append(el('div', null, el('dt', null, w.name), a));
      this.nachher((_, alle) => { const v = alle[n]; a.textContent = v === null || v === undefined ? 'gibt es nicht' : `${de(v, w.stellen ?? 0)}${einheit(w.einheit)}`; a.classList.toggle('leer', v === null || v === undefined); if (w.art) a.classList.toggle(w.art, !!v && +v.toFixed(w.stellen ?? 0) !== 0); });
    }
    return this.eigenes(liste);
  }
  /** Ein Satz, der sich mit dem Zustand ändert */
  satz(text: (z: Z, w: Werte) => string, art = ''): HTMLElement {
    const p = el('p.satz');
    if (art) p.classList.add(art);
    this.nachher((z, w) => { const t = text(z, w); p.textContent = t; p.hidden = !t; });
    return this.eigenes(p);
  }
  /** Aufklappbar: So steht es in der Datei */
  datei(titel: string, text: (z: Z, w: Werte) => string, offen = false): HTMLElement {
    const c = el('pre'), d = el('details', { open: offen }, el('summary', null, titel), c);
    this.nachher((z, w) => { c.textContent = text(z, w); });
    return this.eigenes(d);
  }
  haken(ok: boolean | null): SVGElement { return zeichen(ok === null ? 'M6 12h12' : ok ? 'M5 13l4 4L19 7' : 'M6 6l12 12M18 6L6 18'); }
  /** Regeln oder Prüfungen mit Häkchen */
  pruefungen(liste: (z: Z, w: Werte) => [ok: boolean | null, name: string, text: string][]): HTMLElement {
    const u = el('ul.pruefungen');
    this.nachher((z, w) => u.replaceChildren(...liste(z, w).map(([ok, name, text]) => {
      const art = ok === null ? 'offen' : ok ? 'gut' : 'schlecht';
      return el('li', { className: art }, this.haken(ok), el('span', null, el('b', null, name, el('span.nurton', null, ok === null ? ' (offen)' : ok ? ' (in Ordnung)' : ' (Fehler)')), ` ${text}`));
    })));
    return this.eigenes(u);
  }
}
export { de, kurz };
