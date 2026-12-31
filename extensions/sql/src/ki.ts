/** Was die Seitenleiste „KI fragen“ (extensions/ki-fragen) über ein SQL-Dokument oder eine Datenbank erfährt. */
import type { IErgebnis } from './arbeiter.ts';
import { teilen } from './teilen.ts';
import { zahl } from './texte.ts';
import type { ITabelle, Wert } from './texte.ts';

/** Dieselbe Schnittstelle steht in extensions/ki-fragen/src/sql.ts. */
export interface IFuerKI {
  /** false, wenn die Datenbankdatei selbst geöffnet ist */
  readonly schreibbar: boolean;
  /** Nur Aufbau, SQL und Meldungen. Zeilen aus den Tabellen stehen hier nie. */
  abschrift(): string;
  sqlOeffnen(): Promise<void>;
  anweisung(nummer: number): string;
  /** Liefert die Nummer der neuen Anweisung. */
  einfuegen(sql: string, nach?: number): number;
  aendern(nummer: number, alt: string, neu: string): void;
  /** Führt aus wie der Knopf „Ausführen“ und beschreibt das Ergebnis ohne seine Zeilen. */
  ausfuehren(nummer: number, alt: string): Promise<string>;
  /** Die ersten Zeilen des letzten Ergebnisses. Nur nach ausdrücklicher Zustimmung weitergeben. */
  ergebnisZeilen(): string;
}

const MAX_TEXT = 16_000;
const MAX_SCHEMA = 12_000;
const MAX_ZEILEN = 20;
const kuerzen = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}\n[… gekürzt]` : text);

/** Lässt die Wertelisten von INSERT weg. Darin stehen Zeilen, und die KI braucht sie nicht. */
export function ohneWerte(sql: string, behalten = 0): string {
  if (!/^\s*(INSERT|REPLACE|WITH)\b/i.test(sql)) {
    return sql;
  }
  let tiefe = 0;
  let ab = -1;
  let n = 0;
  let schnitt = -1;
  let ende = -1;
  // Zeichenketten, Namen und Kommentare am Stück, damit Klammern darin nicht zählen
  for (const { 0: teil, index } of sql.matchAll(/'(?:[^']|'')*'|"(?:[^"]|"")*"|\[[^\]]*\]|`[^`]*`|--.*|\/\*[\s\S]*?\*\/|[\p{L}_][\p{L}\p{N}_$]*|\S/gu)) {
    if (ab < 0) {
      if (tiefe === 0 && /^values$/i.test(teil)) {
        ab = index + teil.length;
        schnitt = ab;
      }
    } else if (tiefe === 0 && teil !== '(' && teil !== ',' && !/^(--|\/\*)/.test(teil)) {
      break; // ON CONFLICT, RETURNING oder das Ende
    }
    if (teil === '(') {
      tiefe++;
    } else if (teil === ')') {
      tiefe--;
      if (ab >= 0 && tiefe === 0) {
        n++;
        ende = index + 1;
        if (n === behalten) {
          schnitt = ende;
        }
      }
    }
  }
  if (ab < 0 || n <= behalten) {
    return sql;
  }
  return `${sql.slice(0, schnitt)} /* ${zahl(n - behalten)} ${behalten ? 'weitere ' : ''}Zeile(n) weggelassen */${sql.slice(ende)}`;
}

/** Das Dokument mit nummerierten Anweisungen. Kommentare bleiben stehen, denn dort steht oft die Aufgabe. */
export function dokumentText(text: string, amCursor: number): string {
  let ab = 0;
  let aus = '';
  teilen(text).forEach((a, i) => {
    const gewaehlt = a.von <= amCursor && amCursor < a.bis;
    aus += `${text.slice(ab, a.von).trimEnd()}\n\n### Anweisung ${i + 1}${gewaehlt ? ' (ausgewählt)' : ''}\n${ohneWerte(a.sql, gewaehlt ? 3 : 0)}`;
    ab = a.bis;
  });
  return kuerzen((aus + text.slice(ab)).trim(), MAX_TEXT) || '(noch leer)';
}

export function schemaText(schema: ITabelle[]): string {
  return kuerzen(schema.map(t => `${t.sql.trim().replace(/;?$/, ';')} -- ${t.ansicht ? 'Ansicht' : `${zahl(t.zeilen ?? 0)} Zeilen`}`).join('\n\n'), MAX_SCHEMA) || 'Es gibt noch keine Tabellen.';
}

export const ergebnisText = (e: IErgebnis): string =>
  `${e.mehr ? 'Mehr als ' : ''}${zahl(e.zeilen.length)} Zeilen mit den Spalten ${e.spalten!.join(', ')}. Die Zeilen selbst siehst du nicht.`;

export function zeilenText({ spalten, zeilen, mehr }: IErgebnis): string {
  const wert = (w: Wert) => (w === null ? 'NULL' : w instanceof Uint8Array ? '[Binärdaten]' : kuerzen(String(w), 200).replace(/\s+/g, ' '));
  const text = [spalten!.join(' | '), ...zeilen.slice(0, MAX_ZEILEN).map(z => z.map(wert).join(' | '))].join('\n');
  return zeilen.length > MAX_ZEILEN || mehr ? `${text}\n[weitere Zeilen weggelassen]` : text;
}
