/**
 * „Auf Stand bringen“: Was vorn im Code anders ist als im verteilten Notebook, und wie es zu dem kommt, was Studierende
 * schon selbst geschrieben haben. Lücken, die vorn noch offen sind, gehen als offene Lücken mit, nie mit ihrer Lösung.
 */
import type { INotebookContent } from '@jupyterlab/nbformat';

import { type IArbeit, MERKMAL, quelltext } from './format.ts';
import { ersetzen, inhalt, type IOffen, istLeer } from './luecken.ts';

/** Zelle eines Schritts: Rolle und laufende Nummer unter den Zellen mit dieser Rolle. „vorn“ hat die Lehrperson eingefügt. */
export type IVorn = [schritt: number, rolle: string, nr: number, code: string];
export interface IStand {
  /** Fassung der Lektion, damit der Code im richtigen Notebook landet */
  fassung: string;
  /** Schritt, der vorn zu sehen ist, von 0 an */
  schritt: number;
  /** Erster Schritt, den der Stand abdeckt. Davor ist der Code weggefallen, weil er zu lang war. */
  ab?: number;
  zellen: IVorn[];
}
/** Wo vorn der Cursor steht: Schritt, Rolle, Nummer der Zelle und Zeile von 1 an */
export type IOrt = [schritt: number, rolle: string, nr: number, zeile: number];
/** So viele Zeichen nimmt der Dienst höchstens an */
const PLATZ = 60_000;

export interface ICode {
  schritt: number;
  rolle?: string;
  code: string;
}
export const nummerieren = (zellen: ICode[]): IVorn[] => {
  const zahl = new Map<string, number>();
  return zellen.map(({ schritt, rolle = 'vorn', code }) => {
    const nr = zahl.get(`${schritt} ${rolle}`) ?? 0;
    zahl.set(`${schritt} ${rolle}`, nr + 1);
    return [schritt, rolle, nr, code];
  });
};

/** Code des verteilten Notebooks, nach Zelle */
export type Basis = Map<string, string>;
export const schluessel = ([schritt, rolle, nr]: IVorn | [number, string, number]): string => `${schritt} ${rolle} ${nr}`;
const codeAus = (skript: INotebookContent): IVorn[] =>
  nummerieren(skript.cells.flatMap(z => (z.cell_type === 'code' ? [{ ...(z.metadata as any)?.[MERKMAL], code: quelltext(z as any) }] : [])));
export const basisVon = (skript: INotebookContent): Basis => new Map(codeAus(skript).map(v => [schluessel(v), v[3]]));

/** Nur Schritte, die in dieser Runde schon zu sehen waren, und darin nur, was vom verteilten Notebook abweicht */
export function standVon(zellen: ICode[], skript: INotebookContent, schritt: number, gezeigt: Set<number>): IStand {
  const basis = basisVon(skript);
  return {
    fassung: (skript.metadata as any as { [MERKMAL]: IArbeit })[MERKMAL].fassung,
    schritt,
    zellen: nummerieren(zellen).filter(v => gezeigt.has(v[0]) && v[3].trim() && v[3] !== basis.get(schluessel(v)))
  };
}

/** Jede Zelle bis zur Stelle, die vorn dran ist, so wie sie dort steht. Auch die, an denen vorn niemand etwas geändert hat. */
export function vollstaendig(stand: IStand, skript: INotebookContent): IVorn[] {
  const neu = new Set(stand.zellen.map(schluessel));
  const schritte = new Set(stand.zellen.map(([s]) => s));
  return [...codeAus(skript).filter(v => v[0] >= (stand.ab ?? 0) && (v[0] <= stand.schritt || schritte.has(v[0])) && !neu.has(schluessel(v))), ...stand.zellen];
}

/** Passt der Stand nicht durch die Leitung, fällt das Älteste weg. */
export function verpacken(stand: IStand): { text: string; gekuerzt: boolean } {
  const zellen = [...stand.zellen].sort(([a], [b]) => a - b);
  let text = JSON.stringify({ ...stand, zellen });
  const gekuerzt = text.length > PLATZ;
  while (text.length > PLATZ && zellen.length) {
    const [[ab]] = zellen;
    while (zellen[0]?.[0] === ab) {
      zellen.shift();
    }
    text = JSON.stringify({ ...stand, ab: ab + 1, zellen });
  }
  return { text, gekuerzt };
}

export function standLesen(text: unknown): IStand | null {
  try {
    const s = JSON.parse(String(text || 'null'));
    const gut = typeof s?.fassung === 'string' && Number.isInteger(s.schritt) && Array.isArray(s.zellen)
      && s.zellen.every((z: any) => Array.isArray(z) && Number.isInteger(z[0]) && typeof z[1] === 'string' && Number.isInteger(z[2]) && typeof z[3] === 'string');
    return gut ? s : null;
  } catch {
    return null;
  }
}

/** Läuft die Runde in der IFC-Modell-Umgebung? Deren Stand trägt `ifc`, ein Notebook gibt es dann nicht. */
export function istIfc(text: unknown): boolean {
  try {
    return JSON.parse(String(text || 'null'))?.ifc === 1;
  } catch {
    return false;
  }
}

/** Der Code von vorn. In Lücken, die dort noch offen sind, bleibt stehen, was man selbst schon hineingeschrieben hat. */
export function mischen(vorn: string, eigen: string, luecken: IOffen[]): string {
  return luecken.reduce((code, l, i) => {
    const selbst = istLeer(vorn, i + 1, l) && !istLeer(eigen, i + 1, l) ? inhalt(eigen, i + 1, l) : null;
    return selbst ? ersetzen(code, i + 1, { ...l, code: selbst }) : code;
  }, vorn);
}

/** Ginge eigener Code verloren, wenn `neu` an die Stelle von `alt` tritt? Leere Lücken zählen nicht. */
export function ginge(alt: string, neu: string, luecken: IOffen[]): boolean {
  const teile = (code: string) => luecken.map((l, i) => (istLeer(code, i + 1, l) ? '' : inhalt(code, i + 1, l)));
  const [vorher, nachher] = [teile(alt), teile(neu)];
  const rest = (code: string) => luecken.reduce((c, l, i) => ersetzen(c, i + 1, { ...l, code: '…' }), code);
  return vorher.includes(null) || rest(alt) !== rest(neu) || vorher.some((t, i) => t && t !== nachher[i]);
}

/** Lücken, die vorn gefüllt sind, mit ihrem Code */
export function gefuellte(vorn: string, luecken: IOffen[]): [nr: number, code: string][] {
  return luecken.flatMap((l, i): [number, string][] => {
    const code = istLeer(vorn, i + 1, l) ? null : inhalt(vorn, i + 1, l);
    return code ? [[i, code]] : [];
  });
}

export type IZeile = ['gleich' | 'weg' | 'neu', string];
/** Zeile für Zeile: was nur im eigenen Code steht (weg) und was nur vorn (neu). Leerzeichen am Ende zählen nicht. */
export function unterschied(eigen: string, vorn: string): IZeile[] {
  const [a, b] = [eigen, vorn].map(t => t.trimEnd().split('\n').map(z => z.trimEnd()));
  // Länge der längsten gemeinsamen Folge ab Zeile i und j
  const l = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      l[i][j] = a[i] === b[j] ? l[i + 1][j + 1] + 1 : Math.max(l[i + 1][j], l[i][j + 1]);
    }
  }
  const zeilen: IZeile[] = [];
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      zeilen.push(['gleich', a[i++]]);
      j++;
    } else if (i < a.length && (j >= b.length || l[i + 1][j] >= l[i][j + 1])) {
      zeilen.push(['weg', a[i++]]);
    } else {
      zeilen.push(['neu', b[j++]]);
    }
  }
  return zeilen;
}

const KOPF = '# Mein Code als Kopie, läuft nicht mit';
const KOPF_ALT = '# Mein Code, als Kopie auskommentiert';
/** Eigener Code als Kopie, die nicht mitläuft */
export const auskommentieren = (code: string, sql = false): string => {
  const c = sql ? '--' : '#';
  return [KOPF.replace('#', c), ...code.split('\n').map(z => (z ? `${c} ${z}` : c))].join('\n');
};
export const einkommentieren = (code: string): string => code.split('\n').filter((z, i) => i || ![KOPF, KOPF_ALT].includes(z.replace(/^--/, '#'))).map(z => z.replace(/^(#|--) ?/, '')).join('\n');
