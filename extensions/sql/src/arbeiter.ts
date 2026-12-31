/** Führt SQLite in einem eigenen Prozess aus, damit eine lange Abfrage die Seite nicht anhält. */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

import type { ITabelle, Wert } from './texte.ts';

export interface IErgebnis {
  sql: string;
  von: number;
  /** null, wenn die Anweisung nichts zurückgibt */
  spalten: string[] | null;
  zeilen: Wert[][];
  /** Es gäbe noch mehr Zeilen, als hier stehen. */
  mehr: boolean;
  geaendert: number;
}

export interface ILauf {
  ergebnisse: IErgebnis[];
  fehler?: { text: string; sql: string; von: number; stelle: number | null };
  /** Neuer Inhalt der Datei, falls sich etwas geändert hat */
  bytes?: Uint8Array<ArrayBuffer>;
  transaktion: boolean;
  schema: ITabelle[];
}

export type Auftrag =
  | { art: 'oeffnen'; bytes: Uint8Array | null; skript?: string; nurLesen?: boolean }
  | { art: 'lauf'; anweisungen: { sql: string; von: number }[]; grenze: number; zusammen?: boolean };

const post = self.postMessage.bind(self) as (daten: unknown, transfer?: Transferable[]) => void;
const start = (sqlite3InitModule as any)({ print: () => undefined, printErr: console.debug });
let sqlite: any;
let db: any;
let ungespeichert = false;

const meldung = (fehler: any): string => String(fehler?.message ?? fehler);
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const abfrage = (sql: string): any[] => db.selectObjects(sql);

function oeffnen(bytes: Uint8Array | null): void {
  const { capi, wasm } = sqlite;
  db?.close();
  db = new sqlite.oo1.DB(':memory:');
  ungespeichert = false;
  if (bytes?.length) {
    const kopie = bytes.slice();
    // Datenbanken im WAL-Modus brauchen eine zweite Datei. Hier reicht der gewöhnliche Modus.
    if (kopie[18] === 2) {
      kopie[18] = kopie[19] = 1;
    }
    const p = wasm.allocFromTypedArray(kopie);
    db.checkRc(
      capi.sqlite3_deserialize(db.pointer, 'main', p, kopie.length, kopie.length, capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE)
    );
  }
  // Wie in Python: Texte in doppelten Anführungszeichen gehen auch, Fremdschlüssel prüft SQLite erst nach PRAGMA foreign_keys = ON.
  capi.sqlite3_db_config(db.pointer, capi.SQLITE_DBCONFIG_DQS_DML, 1, 0);
  capi.sqlite3_db_config(db.pointer, capi.SQLITE_DBCONFIG_DQS_DDL, 1, 0);
  db.exec('PRAGMA foreign_keys = OFF');
  abfrage('SELECT count(*) FROM sqlite_schema');
}

function schema(): ITabelle[] {
  const { capi } = sqlite;
  return abfrage(
    "SELECT name, type, sql FROM sqlite_schema WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY type, rowid"
  ).map(({ name, type, sql }) => {
    const tabelle: ITabelle = { name, ansicht: type === 'view', rowid: false, sql, zeilen: null, spalten: [], verweise: [] };
    try {
      tabelle.spalten = abfrage(`PRAGMA table_xinfo(${quote(name)})`)
        .filter(s => s.hidden !== 1)
        .map(s => ({ name: s.name, typ: s.type, schluessel: s.pk, pflicht: !!s.notnull, standard: s.dflt_value, berechnet: s.hidden > 1 }));
      tabelle.zeilen = Number(db.selectValue(`SELECT count(*) FROM ${quote(name)}`));
      if (!tabelle.ansicht) {
        tabelle.verweise = abfrage(`PRAGMA foreign_key_list(${quote(name)})`).map(v => ({ von: v.from, tabelle: v.table, nach: v.to }));
        const stmt = capi.sqlite3_table_column_metadata(db.pointer, 'main', name, 'rowid', 0, 0, 0, 0, 0);
        tabelle.rowid = stmt === 0;
      }
    } catch (fehler) {
      // Eine Ansicht auf eine gelöschte Tabelle soll nicht die ganze Liste verhindern.
      console.debug(name, fehler);
    }
    return tabelle;
  });
}

function ausfuehren(sql: string, von: number, grenze: number): IErgebnis {
  const { capi } = sqlite;
  if (/^(ATTACH|DETACH)\b/i.test(sql) || /^VACUUM\s.*\bINTO\b/is.test(sql)) {
    throw new Error('Hier ist immer nur eine Datenbank geöffnet. ATTACH, DETACH und VACUUM INTO gehen nicht.');
  }
  if (/^PRAGMA\s+(\w+\.)?journal_mode\s*(=|\()/i.test(sql)) {
    throw new Error('Der Journal-Modus lässt sich hier nicht umstellen.');
  }
  const vorher = capi.sqlite3_total_changes(db.pointer);
  const stmt = db.prepare(sql);
  try {
    const liest = !!capi.sqlite3_stmt_readonly(stmt.pointer);
    const spalten: string[] | null = stmt.columnCount ? stmt.getColumnNames([]) : null;
    const zeilen: Wert[][] = [];
    let mehr = false;
    if (!liest) {
      ungespeichert = true;
    }
    while (stmt.step()) {
      if (zeilen.length < grenze) {
        zeilen.push(stmt.get([]));
      } else {
        mehr = true;
        if (liest) {
          break;
        }
      }
    }
    return { sql, von, spalten, zeilen, mehr, geaendert: Number(capi.sqlite3_total_changes(db.pointer)) - Number(vorher) };
  } finally {
    stmt.finalize();
  }
}

function lauf({ anweisungen, grenze, zusammen }: Extract<Auftrag, { art: 'lauf' }>): ILauf {
  const { capi } = sqlite;
  const ergebnisse: IErgebnis[] = [];
  let fehler: ILauf['fehler'];
  const imAutocommit = () => !!capi.sqlite3_get_autocommit(db.pointer);
  const klammer = zusammen && imAutocommit();
  if (klammer) {
    db.exec('BEGIN');
  }
  for (const { sql, von } of anweisungen) {
    try {
      ergebnisse.push(ausfuehren(sql, von, grenze));
    } catch (e) {
      const byte = capi.sqlite3_error_offset(db.pointer);
      const stelle = byte >= 0 ? new TextDecoder().decode(new TextEncoder().encode(sql).subarray(0, byte)).length : null;
      fehler = { text: meldung(e), sql, von, stelle };
      break;
    }
  }
  if (klammer && !imAutocommit()) {
    db.exec(fehler ? 'ROLLBACK' : 'COMMIT');
  }
  const antwort: ILauf = { ergebnisse, fehler, transaktion: !imAutocommit(), schema: schema() };
  if (ungespeichert && !antwort.transaktion) {
    antwort.bytes = capi.sqlite3_js_db_export(db.pointer);
    ungespeichert = false;
  }
  return antwort;
}

self.onmessage = async ({ data: { id, auftrag } }: MessageEvent<{ id: number; auftrag: Auftrag }>) => {
  try {
    sqlite ??= await start;
    if (auftrag.art === 'oeffnen') {
      oeffnen(auftrag.bytes);
      if (auftrag.skript) {
        db.exec(auftrag.skript);
      }
      if (auftrag.nurLesen) {
        db.exec('PRAGMA query_only = ON');
      }
      post({ id, wert: schema() });
    } else {
      const wert = lauf(auftrag);
      post({ id, wert }, wert.bytes ? [wert.bytes.buffer] : []);
    }
  } catch (fehler) {
    post({ id, fehler: meldung(fehler) });
  }
};
