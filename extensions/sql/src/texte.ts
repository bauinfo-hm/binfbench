/** Schreibweisen für SQL und Erklärungen zu Fehlern. */

export type Wert = string | number | bigint | null | Uint8Array;

export interface ISpalte {
  name: string;
  typ: string;
  /** Position im Primärschlüssel, 0 für keine */
  schluessel: number;
  pflicht: boolean;
  standard: string | null;
  /** Von der Datenbank berechnet */
  berechnet: boolean;
}

export interface ITabelle {
  name: string;
  ansicht: boolean;
  rowid: boolean;
  sql: string;
  zeilen: number | null;
  spalten: ISpalte[];
  verweise: { von: string; tabelle: string; nach: string | null }[];
}

const RESERVIERT = new Set(
  ('ADD ALL ALTER AND AS AUTOINCREMENT BETWEEN CASE CHECK COLLATE COMMIT CONSTRAINT CREATE CROSS DEFAULT DEFERRABLE DELETE DISTINCT ' +
    'DROP ELSE ESCAPE EXISTS FOREIGN FROM FULL GROUP HAVING IN INDEX INNER INSERT INTERSECT INTO IS ISNULL JOIN LEFT LIMIT NATURAL NOT ' +
    'NOTHING NOTNULL NULL ON OR ORDER OUTER PRIMARY REFERENCES RETURNING RIGHT SELECT SET TABLE THEN TO TRANSACTION UNION UNIQUE UPDATE ' +
    'USING VALUES WHEN WHERE').split(' ')
);

export function name(text: string): string {
  return /^[\p{L}_][\p{L}\p{N}_]*$/u.test(text) && !RESERVIERT.has(text.toUpperCase()) ? text : `"${text.replaceAll('"', '""')}"`;
}

export function literal(wert: Wert): string {
  if (wert === null) {
    return 'NULL';
  }
  if (typeof wert === 'string') {
    return `'${wert.replaceAll("'", "''")}'`;
  }
  if (wert instanceof Uint8Array) {
    return `X'${[...wert].map(b => b.toString(16).padStart(2, '0')).join('')}'`;
  }
  return String(wert);
}

export const istZahlTyp = (typ: string): boolean => /INT|REAL|FLOA|DOUB|NUMERIC|DECIMAL/i.test(typ);

/** Macht aus einer Eingabe im Tabellenfeld einen Wert, der zum Typ der Spalte passt. */
export function ausEingabe(eingabe: string, spalte: ISpalte): Wert {
  if (eingabe === '') {
    return spalte.pflicht && !istZahlTyp(spalte.typ) ? '' : null;
  }
  if (istZahlTyp(spalte.typ)) {
    const zahl = eingabe.trim().replace(/^([+-]?\d+),(\d+)$/, '$1.$2');
    if (/^[+-]?\d+$/.test(zahl)) {
      return BigInt(zahl);
    }
    if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(zahl)) {
      return Number(zahl);
    }
  }
  return eingabe;
}

export const zahl = (n: number): string => n.toLocaleString('de-DE');

const aehnlich = (gesucht: string, namen: string[]): string | undefined => {
  const abstand = (a: string, b: string): number => {
    let zeile = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      const neu = [i];
      for (let j = 1; j <= b.length; j++) {
        neu[j] = Math.min(zeile[j] + 1, neu[j - 1] + 1, zeile[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      zeile = neu;
    }
    return zeile[b.length];
  };
  const klein = gesucht.toLowerCase();
  return namen
    .map(n => ({ n, d: abstand(klein, n.toLowerCase()) }))
    .filter(({ d }) => d <= Math.max(1, Math.floor(klein.length / 3)))
    .sort((a, b) => a.d - b.d)[0]?.n;
};

/** Sagt auf Deutsch, was schiefging und was hilft. */
export function erklaeren(meldung: string, schema: ITabelle[]): string {
  const text = meldung.replace(/^(SQLITE_\w+: )?(sqlite3 result code \d+: )?/, '');
  const tabellen = schema.map(t => t.name);
  let t: RegExpMatchArray | null;
  if ((t = text.match(/no such table: (?:main\.)?(.+)/))) {
    const vorschlag = aehnlich(t[1], tabellen);
    return `Die Tabelle „${t[1]}“ gibt es nicht. ${
      vorschlag ? `Meinst du „${vorschlag}“?` : tabellen.length ? `Vorhanden: ${tabellen.join(', ')}.` : 'Die Datenbank ist noch leer. Lege sie zuerst mit CREATE TABLE an.'
    }`;
  }
  if ((t = text.match(/no such column: "?([^"]+?)"?( - should this be.*)?$/)) || (t = text.match(/has no column named (.+)/))) {
    const spalte = t[1].split('.').pop()!;
    const vorschlag = aehnlich(spalte, [...new Set(schema.flatMap(x => x.spalten.map(s => s.name)))].filter(n => n !== spalte));
    return `Die Spalte „${t[1]}“ gibt es hier nicht. ${vorschlag ? `Meinst du „${vorschlag}“? ` : ''}Texte stehen in SQL in einfachen Anführungszeichen, zum Beispiel 'München'.`;
  }
  if ((t = text.match(/table (.+) already exists/))) {
    return `Die Tabelle „${t[1].replaceAll('"', '')}“ gibt es schon. Zum Neuanlegen löschst du sie vorher mit DROP TABLE ${t[1]}; oder du schreibst CREATE TABLE IF NOT EXISTS.`;
  }
  if ((t = text.match(/near "(.*)": syntax error/s))) {
    return `SQL versteht die Anweisung bei „${t[1]}“ nicht. Oft fehlt kurz davor ein Komma, eine Klammer oder das Semikolon der vorigen Anweisung.`;
  }
  if (/incomplete input/.test(text)) {
    return 'Die Anweisung ist nicht vollständig. Prüfe, ob eine Klammer offen ist oder am Ende etwas fehlt.';
  }
  if ((t = text.match(/unrecognized token: "(.*)"/s))) {
    return /^['"]/.test(t[1]) ? 'Ein Anführungszeichen wird geöffnet, aber nicht geschlossen.' : `Das Zeichen „${t[1]}“ gehört hier nicht hin.`;
  }
  if ((t = text.match(/UNIQUE constraint failed: (.+)/))) {
    return `In „${t[1]}“ darf jeder Wert nur einmal vorkommen, und diesen gibt es schon.`;
  }
  if ((t = text.match(/NOT NULL constraint failed: (.+)/))) {
    return `„${t[1]}“ braucht einen Wert, denn die Spalte ist mit NOT NULL angelegt.`;
  }
  if (/FOREIGN KEY constraint failed/.test(text)) {
    return 'Der Fremdschlüssel passt nicht: Entweder zeigt der neue Wert auf eine Zeile, die es nicht gibt, oder andere Zeilen verweisen noch auf diese.';
  }
  if ((t = text.match(/CHECK constraint failed: (.+)/))) {
    return `Der Wert verletzt die Bedingung CHECK (${t[1]}).`;
  }
  if ((t = text.match(/ambiguous column name: (.+)/))) {
    return `„${t[1]}“ kommt in mehreren Tabellen vor. Schreib die Tabelle davor, zum Beispiel tabelle.${t[1]}.`;
  }
  if ((t = text.match(/table (.+) has (\d+) columns but (\d+) values were supplied/))) {
    return `Die Tabelle „${t[1]}“ hat ${t[2]} Spalten, angegeben sind ${t[3]} Werte. Nenne die Spalten: INSERT INTO ${t[1]} (spalte1, spalte2) VALUES (…).`;
  }
  if ((t = text.match(/(\d+) values for (\d+) columns/))) {
    return `Angegeben sind ${t[1]} Werte für ${t[2]} Spalten.`;
  }
  if ((t = text.match(/no such function: (.+)/))) {
    return `Die Funktion ${t[1]} kennt SQLite nicht.`;
  }
  if (/misuse of aggregate/.test(text)) {
    return 'Funktionen wie SUM oder COUNT gehören nicht in WHERE. Bedingungen auf Gruppen stehen hinter GROUP BY in HAVING.';
  }
  if (/readonly database/.test(text)) {
    return 'Hier kannst du TinyDB-Dateien ansehen und mit SELECT abfragen. Ändern geht in Python mit TinyDB.';
  }
  if (/file is not a database|malformed/.test(text)) {
    return 'Die Datei ist keine lesbare SQLite-Datenbank.';
  }
  return text;
}

/** Bei unbekannten Tabellen nennt SQLite nur den Namen, nicht die Stelle. */
export function fehlerstelle(meldung: string, sql: string): number {
  const gesucht = /no such table: (?:main\.)?(.+)/.exec(meldung)?.[1];
  return gesucht ? Math.max(0, sql.toLowerCase().indexOf(gesucht.toLowerCase())) : 0;
}

/** Vorlagen mit den Namen aus der geöffneten Datenbank */
export function vorlagen(schema: ITabelle[]): { titel: string; hilfe: string; sql: string }[] {
  const t = schema.find(x => !x.ansicht && x.spalten.length > 1);
  const tab = name(t?.name ?? 'personen');
  const spalten = t?.spalten.filter(s => !s.berechnet) ?? [];
  const frei = spalten.filter(s => !(s.schluessel && /^INTEGER$/i.test(s.typ)));
  const s1 = name((frei[0] ?? spalten[0])?.name ?? 'name');
  const schluessel = name(spalten.find(s => s.schluessel)?.name ?? 'id');
  const platz = (s: ISpalte) => (istZahlTyp(s.typ) ? '0' : /DATE/i.test(s.typ) ? "'2025-01-31'" : "'Text'");
  const mit = schema.find(x => x.verweise.length);
  const v = mit?.verweise[0];
  const ziel = v && schema.find(x => x.name.toLowerCase() === v.tabelle.toLowerCase());
  const nach = v?.nach ?? ziel?.spalten.find(s => s.schluessel)?.name ?? 'id';
  const [a, b] = mit && v ? [name(mit.name), name(v.tabelle)] : ['bestellungen', 'personen'];
  return [
    { titel: 'Daten abfragen', hilfe: 'SELECT', sql: `SELECT *\nFROM ${tab};` },
    { titel: 'Filtern und sortieren', hilfe: 'WHERE, ORDER BY', sql: `SELECT *\nFROM ${tab}\nWHERE ${s1} = ${frei[0] ? platz(frei[0]) : "'Text'"}\nORDER BY ${s1};` },
    { titel: 'Zusammenfassen', hilfe: 'GROUP BY', sql: `SELECT ${s1}, COUNT(*) AS anzahl\nFROM ${tab}\nGROUP BY ${s1};` },
    {
      titel: 'Tabellen verknüpfen', hilfe: 'JOIN',
      sql: `SELECT *\nFROM ${a}\nJOIN ${b} ON ${a}.${name(v?.von ?? 'person_id')} = ${b}.${name(nach)};`
    },
    {
      titel: 'Zeile einfügen', hilfe: 'INSERT',
      sql: `INSERT INTO ${tab} (${frei.map(s => name(s.name)).join(', ') || 'name'})\nVALUES (${frei.map(platz).join(', ') || "'Text'"});`
    },
    { titel: 'Zeile ändern', hilfe: 'UPDATE', sql: `UPDATE ${tab}\nSET ${s1} = ${frei[0] ? platz(frei[0]) : "'Text'"}\nWHERE ${schluessel} = 1;` },
    { titel: 'Zeile löschen', hilfe: 'DELETE', sql: `DELETE FROM ${tab}\nWHERE ${schluessel} = 1;` },
    {
      titel: 'Tabelle anlegen', hilfe: 'CREATE TABLE',
      sql: 'CREATE TABLE neue_tabelle (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    name TEXT NOT NULL,\n    datum DATE\n);'
    },
    { titel: 'Spalte ergänzen', hilfe: 'ALTER TABLE', sql: `ALTER TABLE ${tab}\nADD bemerkung TEXT;` },
    { titel: 'Tabelle löschen', hilfe: 'DROP TABLE', sql: `DROP TABLE ${tab};` }
  ];
}

// ---- Verbindung zwischen SQL-Dokument und Datenbank --------------------------------------
const KOPF = /^[ \t]*--[ \t]*Datenbank[ \t]*:[ \t]*(.+?)[ \t]*$/im;

export function datenbankAus(sql: string): string | null {
  return KOPF.exec(sql)?.[1] ?? null;
}

/** Bereich und neuer Text für die Zeile „-- Datenbank: …“ */
export function kopfzeile(sql: string, pfad: string): { from: number; to: number; insert: string } {
  const fund = KOPF.exec(sql);
  const zeile = `-- Datenbank: ${pfad}`;
  return fund ? { from: fund.index, to: fund.index + fund[0].length, insert: zeile } : { from: 0, to: 0, insert: `${zeile}\n\n` };
}
