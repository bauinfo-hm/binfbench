/**
 * Lektionen in SQL: Grundlage ist eine gewöhnliche SQL-Datei, gerechnet wird in der Datenbank, ohne Python. Hier stehen
 * das Lesen und Schreiben der SQL-Datei, der Vergleich mit der Lösung und die Verbindung zur Datenbank (extensions/sql).
 */
import { PathExt } from '@jupyterlab/coreutils';
import type { ICell, INotebookContent } from '@jupyterlab/nbformat';
import type { Contents } from '@jupyterlab/services';
import type { Cell } from '@jupyterlab/cells';

import { type IArbeit, type ILektion, MERKMAL, notebookAus, quelltext, textAus } from './format.ts';

export const DATENBANK = 'binf_sql';
export const istSql = (name: string): boolean => name.toLowerCase().endsWith('.sql');
/** So groß darf die Datenbank sein, mit der eine Lektion beginnt. Sie steckt in jedem Notebook, das man weitergibt. */
const GRENZE = 3_000_000;

const KOPF = /^[ \t]*--[ \t]*Datenbank[ \t]*:[ \t]*(.+?)[ \t]*$/im;
const ohneKommentare = (sql: string) => sql.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|--.*|\/\*[^]*?(?:\*\/|$)/g, t => (/^['"]/.test(t) ? '0' : ' '));

/** Ändert dieser Code etwas an der Datenbank? */
export const aendert = (sql: string): boolean => /\b(create|insert|update|delete|drop|alter|pragma|begin|commit|rollback|savepoint|release|reindex|vacuum)\b|\breplace\b(?!\s*\()/i.test(ohneKommentare(sql));
/** Woran man Code wiedererkennt. Kommentare und Leerraum am Rand zählen nicht. */
export function kennung(sql: string): string {
  let h = 5381;
  for (const z of sql.split('\n').filter(z => !/^\s*(--.*)?$/.test(z)).join('\n').trim()) {
    h = ((h * 33) ^ z.codePointAt(0)!) >>> 0;
  }
  return h.toString(36);
}

// ---- Datei ------------------------------------------------------------------------------------

/**
 * Zerlegt eine SQL-Datei in Zellen: Eine Leerzeile nach einem Semikolon trennt sie, ein Kommentar für sich allein wird
 * zu Text. Was ohne Leerzeile zusammensteht, bleibt zusammen.
 */
export function zellenAus(sql: string): { art: 'code' | 'markdown'; text: string }[] {
  const text = sql.replace(/\r\n?/g, '\n').replace(KOPF, '');
  const zellen: { art: 'code' | 'markdown'; text: string }[] = [];
  let teil: string[] = [];
  const fertig = () => {
    const t = teil.join('\n').replace(/^\n+|\s+$/g, '');
    teil = [];
    if (!t) {
      return;
    }
    if (ohneKommentare(t).trim()) {
      zellen.push({ art: 'code', text: t });
    } else {
      // Nur Kommentar: Was darin steht, ist Text für die Studierenden.
      zellen.push({ art: 'markdown', text: t.replace(/\/\*+[ \t]*\n?|\n?[ \t]*\*+\//g, '').split('\n').map(z => z.replace(/^\s*-- ?/, '')).join('\n').trim() });
    }
  };
  for (const zeile of text.split('\n')) {
    if (!zeile.trim() && teil.length) {
      const bisher = teil.join('\n');
      const offen = bisher.lastIndexOf('/*') > bisher.lastIndexOf('*/');
      const code = ohneKommentare(bisher).trim();
      // Ein Text, der noch offen ist, darf Semikolon und Leerzeilen enthalten.
      if (!offen && !code.includes("'") && (!code || code.endsWith(';'))) {
        fertig();
        continue;
      }
    }
    teil.push(zeile);
  }
  fertig();
  return zellen;
}

export function notebookAusSql(sql: string, name: string, vorlage?: string): INotebookContent {
  const datenbank = PathExt.basename(KOPF.exec(sql)?.[1] ?? name.replace(/\.sql$/i, '.db'));
  return {
    cells: zellenAus(sql).map(({ art, text }, i): any => ({
      cell_type: art, id: `sql-${i + 1}`, metadata: {}, source: text, ...(art === 'code' ? { execution_count: null, outputs: [] } : {})
    })),
    metadata: { language_info: { name: 'sql', mimetype: 'text/x-sql', file_extension: '.sql' }, [DATENBANK]: { datenbank, ...(vorlage ? { vorlage } : {}) } as any },
    nbformat: 4, nbformat_minor: 5
  };
}

/** Eine gewöhnliche SQL-Datei aus einem Notebook in SQL. Text wird zu Kommentaren. */
export function sqlAus(notebook: INotebookContent): string {
  const arbeit = (notebook.metadata as any)[MERKMAL] as IArbeit | undefined;
  const { datenbank } = (notebook.metadata as any)[DATENBANK] as { datenbank: string };
  const teile = [`-- Datenbank: ${datenbank}`];
  const kommentar = (text: string) => `/*\n${text.trim().replaceAll('*/', '* /')}\n*/`;
  if (arbeit) {
    teile.push(kommentar(`${arbeit.titel}${arbeit.ziele.length ? `\n\nDas kannst du danach:\n${arbeit.ziele.map(z => `- ${z}`).join('\n')}` : ''}`));
  }
  let schritt = -1;
  for (const z of notebook.cells) {
    const nr = (z.metadata as any)?.[MERKMAL]?.schritt ?? schritt;
    const s = arbeit?.schritte[nr];
    if (s && nr !== schritt) {
      schritt = nr;
      const frage = [s.frage, ...(s.antworten ?? []).map((a, i) => `${'ABCDEFGHIJ'[i]}) ${a}`)].filter(Boolean).join('\n');
      teile.push(kommentar(`---- Schritt ${nr + 1}: ${s.titel} ----${frage ? `\n${frage}` : ''}`));
    }
    const text = quelltext(z as ICell).trim();
    if (text && !(s && text === `## ${s.titel}`)) {
      teile.push(z.cell_type === 'code' ? text : kommentar(text));
    }
  }
  return `${teile.join('\n\n')}\n`;
}

/** Eine SQL-Datei, die ihre Tabellen selbst anlegt, beginnt mit einer leeren Datenbank, außer die Lektion sagt es anders. */
export function beginntLeer(lektion: ILektion, sql: string): boolean {
  return lektion.beginnt ? lektion.beginnt === 'leer' : /\bcreate\s+(temp(orary)?\s+)?table\b/i.test(ohneKommentare(sql));
}
/** Womit die Lektion arbeitet: das Notebook oder die SQL-Datei, samt der Datenbank, mit der sie beginnt */
export async function quelleZu(contents: Contents.IManager, ordner: string, lektion: ILektion): Promise<INotebookContent> {
  const pfad = PathExt.join(ordner, lektion.notebook);
  if (!istSql(lektion.notebook)) {
    return notebookAus(await contents.get(pfad, { content: true, type: 'notebook' }));
  }
  const sql = textAus(await contents.get(pfad, { content: true, type: 'file', format: 'text' }));
  const ohne = notebookAusSql(sql, lektion.notebook);
  if (beginntLeer(lektion, sql)) {
    return ohne;
  }
  const { datenbank } = ohne.metadata[DATENBANK] as any as { datenbank: string };
  const db = await contents.get(PathExt.join(ordner, datenbank), { content: true, type: 'file', format: 'base64' }).catch(() => null);
  if (!db) {
    if (lektion.beginnt === 'datenbank') {
      throw new Error(`Die Datenbank „${datenbank}“ fehlt. Sie gehört in denselben Ordner wie die Lektion.`);
    }
    return ohne;
  }
  const vorlage = (db.format === 'base64' ? String(db.content) : btoa(String.fromCharCode(...new TextEncoder().encode(String(db.content))))).replace(/\s/g, '');
  if (vorlage.length > GRENZE * 4 / 3) {
    throw new Error(`Die Datenbank „${datenbank}“ ist zu groß für eine Lektion, höchstens 3 MB gehen. Nimm eine kleinere mit weniger Zeilen.`);
  }
  return notebookAusSql(sql, lektion.notebook, vorlage);
}

// ---- Datenbank --------------------------------------------------------------------------------

export type Feld = string | number | null;
export interface ITafel {
  spalten: string[];
  zeilen: Feld[][];
}
/** Ergebnis eines Laufs, den niemand sieht */
export interface IProbe {
  fehler: string | null;
  /** Ergebnis der letzten Abfrage */
  letztes: ITafel | null;
  tabellen: Record<string, ITafel>;
  fragen: (ITafel | string)[];
}
/** Die Seite der Datenbank, siehe extensions/sql/src/lektion.ts */
export interface ISqlSeite {
  bereit: Promise<boolean>;
  lauf(code: string): Promise<unknown>;
  zuruecksetzen(): Promise<void>;
  probe(codes: string[], fragen?: string[]): Promise<IProbe>;
  /** Läuft vor jeder Zelle und bringt die Datenbank auf den passenden Stand. true heißt: Sie wurde dafür zurückgesetzt. */
  vorher: ((zelle: Cell) => Promise<boolean>) | null;
  bild: { readonly node: HTMLElement; sicht: string; zeigen(sicht: string): void; vergessen(): void; malen(): Promise<void>; zurueck: (() => unknown) | null; geschaltet: (() => void) | null };
}

const gleich = (a: Feld, b: Feld): boolean => a === b || (a !== null && b !== null && a !== '' && b !== '' && Math.abs(Number(a) - Number(b)) < 1e-6);
const zeige = (zeile: Feld[]): string => zeile.map(w => w ?? 'NULL').join(' | ');
const viele = (n: number, eins: string, mehr: string) => `${n} ${n === 1 ? eins : mehr}`;

/** Was am eigenen Ergebnis noch nicht stimmt, in einem Satz. null heißt: Es passt. */
export function abweichung(eigen: ITafel | null | undefined, soll: ITafel, reihenfolge: boolean): string | null {
  if (!eigen) {
    return 'Es kommt noch kein Ergebnis heraus. Schreib eine Abfrage mit SELECT.';
  }
  if (eigen.spalten.length !== soll.spalten.length) {
    return `Dein Ergebnis hat ${viele(eigen.spalten.length, 'Spalte', 'Spalten')}, erwartet: ${soll.spalten.length}. Prüf, was hinter SELECT steht.`;
  }
  if (eigen.zeilen.length !== soll.zeilen.length) {
    return `Dein Ergebnis hat ${viele(eigen.zeilen.length, 'Zeile', 'Zeilen')}, erwartet: ${soll.zeilen.length}. ${eigen.zeilen.length > soll.zeilen.length ? 'Ist die Bedingung zu weit?' : 'Ist die Bedingung zu streng?'}`;
  }
  const offen = [...soll.zeilen];
  const fremd = eigen.zeilen.find(z => {
    const i = offen.findIndex(s => s.every((w, k) => gleich(w, z[k])));
    return i < 0 || !offen.splice(i, 1);
  });
  if (fremd) {
    return `Die Zeile „${zeige(fremd)}“ gehört nicht dazu oder die Spalten stehen in anderer Reihenfolge.`;
  }
  return reihenfolge && !eigen.zeilen.every((z, i) => z.every((w, k) => gleich(w, soll.zeilen[i][k]))) ? 'Die Zeilen stimmen, aber die Reihenfolge noch nicht. Denk an ORDER BY.' : null;
}

/** Dasselbe für Code, der Tabellen anlegt oder ändert: Verglichen wird, was danach in der Datenbank steht. */
export function tabellenAbweichung(eigen: Record<string, ITafel>, soll: Record<string, ITafel>): string | null {
  const finde = (name: string) => Object.entries(eigen).find(([n]) => n.toLowerCase() === name.toLowerCase())?.[1];
  for (const [name, s] of Object.entries(soll)) {
    const e = finde(name);
    if (!e) {
      return `Die Tabelle „${name}“ fehlt noch.`;
    }
    const fehlt = s.spalten.find(x => !e.spalten.some(y => y.toLowerCase() === x.toLowerCase()));
    if (fehlt) {
      return `In der Tabelle „${name}“ fehlt die Spalte „${fehlt}“.`;
    }
    const wo = s.spalten.map(x => e.spalten.findIndex(y => y.toLowerCase() === x.toLowerCase()));
    if (e.zeilen.length !== s.zeilen.length) {
      return `In der Tabelle „${name}“ stehen ${viele(e.zeilen.length, 'Zeile', 'Zeilen')}, erwartet: ${s.zeilen.length}.`;
    }
    const offen = [...s.zeilen];
    const fremd = e.zeilen.find(z => {
      const i = offen.findIndex(x => x.every((w, k) => gleich(w, z[wo[k]])));
      return i < 0 || !offen.splice(i, 1);
    });
    if (fremd) {
      return `In der Tabelle „${name}“ stimmt die Zeile „${zeige(fremd)}“ noch nicht.`;
    }
  }
  const zuviel = Object.keys(eigen).find(n => !Object.keys(soll).some(s => s.toLowerCase() === n.toLowerCase()));
  return zuviel ? `Die Tabelle „${zuviel}“ gehört nicht dazu.` : null;
}

export const sortiert = (sql: string): boolean => /\border\s+by\b(?![^]*\))/i.test(ohneKommentare(sql));
