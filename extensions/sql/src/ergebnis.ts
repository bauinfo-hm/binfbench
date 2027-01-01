/** Ergebnisse und Meldungen, gleich im SQL-Dokument und in Lektionen */
import type { IErgebnis } from './arbeiter.ts';
import { el } from './bau.ts';
import { erklaeren, type ITabelle, zahl } from './texte.ts';

export const mehrzahl = (n: number, einzahl: string, viele: string) => `${zahl(n)} ${n === 1 ? einzahl : viele}`;

/** Was eine Anweisung ohne Ergebniszeilen bewirkt hat, in einem Satz */
export function meldung({ sql, geaendert: n }: Pick<IErgebnis, 'sql' | 'geaendert'>): string {
  const worte = sql.replace(/--.*|\/\*[\s\S]*?\*\//g, ' ').trim().split(/\s+/);
  const art = worte[0].toUpperCase();
  const ohneWhere = !/\bWHERE\b/i.test(sql) && n > 1 ? ' Ohne WHERE gilt das für alle Zeilen.' : '';
  switch (art) {
    case 'INSERT':
    case 'REPLACE':
      return `${mehrzahl(n, 'Zeile', 'Zeilen')} eingefügt.`;
    case 'UPDATE':
      return n ? `${mehrzahl(n, 'Zeile', 'Zeilen')} geändert.${ohneWhere}` : 'Nichts geändert, denn keine Zeile passt zur Bedingung.';
    case 'DELETE':
      return n ? `${mehrzahl(n, 'Zeile', 'Zeilen')} gelöscht.${ohneWhere}` : 'Nichts gelöscht, denn keine Zeile passt zur Bedingung.';
    case 'BEGIN':
      return 'Transaktion begonnen. Gespeichert wird erst mit COMMIT, ROLLBACK verwirft alles seit hier.';
    case 'COMMIT':
    case 'END':
      return 'Transaktion abgeschlossen und gespeichert.';
    case 'ROLLBACK':
      return 'Alle Änderungen der Transaktion sind verworfen.';
    case 'CREATE':
    case 'DROP':
    case 'ALTER': {
      const was = /\b(TABLE|VIEW|INDEX|TRIGGER)\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?("[^"]+"|[^\s(;]+)/i.exec(sql);
      const arten: Record<string, string> = { TABLE: 'Tabelle', VIEW: 'Ansicht', INDEX: 'Index', TRIGGER: 'Trigger' };
      return was ? `${arten[was[1].toUpperCase()]} ${was[2].replaceAll('"', '')} ${art === 'CREATE' ? 'angelegt' : art === 'DROP' ? 'gelöscht' : 'geändert'}.` : 'Ausgeführt.';
    }
    default:
      return 'Ausgeführt.';
  }
}

export function fehlerZeigen(text: string, schema: ITabelle[], sql: string | null, davor: number): HTMLElement {
  const block = el('div', 'binf-sql-block binf-sql-fehler');
  block.setAttribute('role', 'alert');
  if (sql) {
    block.append(el('code', 'binf-sql-zitat', sql));
  }
  const erklaert = erklaeren(text, schema);
  block.append(el('p', '', erklaert));
  const roh = text.replace(/^(SQLITE_\w+: )?(sqlite3 result code \d+: )?/, '');
  if (roh !== erklaert) {
    block.append(el('small', '', `Meldung von SQLite: ${roh}`));
  }
  if (davor) {
    block.append(el('p', '', davor === 1 ? 'Die Anweisung davor wurde ausgeführt.' : `Die ${davor} Anweisungen davor wurden ausgeführt.`));
  }
  return block;
}
