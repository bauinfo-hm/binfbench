/** Zeigt eine TinyDB-Datei als Tabellen, damit man Dokumente und Tabellen vergleichen kann. */
import { literal, name, type Wert } from './texte.ts';

type Dokument = Record<string, unknown>;

const istObjekt = (x: unknown): x is Dokument => typeof x === 'object' && x !== null && !Array.isArray(x);

export function istTinyDB(daten: unknown): daten is Record<string, Record<string, Dokument>> {
  return istObjekt(daten) && Object.values(daten).every(t => istObjekt(t) && Object.entries(t).every(([id, d]) => /^\d+$/.test(id) && istObjekt(d)));
}

const wert = (x: unknown): Wert =>
  x === null || x === undefined ? null : typeof x === 'boolean' ? Number(x) : typeof x === 'number' || typeof x === 'string' ? x : JSON.stringify(x);

export function alsSQL(text: string): string {
  let daten: unknown;
  try {
    daten = text.trim() ? JSON.parse(text) : {};
  } catch {
    throw new Error('Die Datei enthält kein gültiges JSON.');
  }
  if (!istTinyDB(daten)) {
    throw new Error('Das ist keine TinyDB-Datei. TinyDB speichert Tabellen mit nummerierten Dokumenten.');
  }
  const zeilen: string[] = [];
  for (const [tabelle, dokumente] of Object.entries(daten)) {
    const liste = Object.entries(dokumente);
    if (tabelle === '_default' && !liste.length) {
      continue;
    }
    // SQLite unterscheidet bei Spaltennamen nicht zwischen Groß- und Kleinschreibung.
    const spalten = new Map<string, { name: string; feld: string; werte: Wert[] }>();
    const vergeben = new Set(['doc_id']);
    for (const [, dokument] of liste) {
      for (const [feld, x] of Object.entries(dokument)) {
        let s = spalten.get(feld);
        if (!s) {
          let frei = feld || 'feld';
          while (vergeben.has(frei.toLowerCase())) {
            frei += '_';
          }
          vergeben.add(frei.toLowerCase());
          spalten.set(feld, (s = { name: frei, feld, werte: [] }));
        }
        s.werte.push(wert(x));
      }
    }
    const typ = (werte: Wert[]) => {
      const da = werte.filter(w => w !== null);
      return da.length && da.every(w => typeof w === 'number') ? (da.every(w => Number.isInteger(w)) ? 'INTEGER' : 'REAL') : 'TEXT';
    };
    const alle = [...spalten.values()];
    zeilen.push(`CREATE TABLE ${name(tabelle)} (doc_id INTEGER PRIMARY KEY${alle.map(s => `, ${name(s.name)} ${typ(s.werte)}`).join('')});`);
    for (let i = 0; i < liste.length; i += 200) {
      zeilen.push(`INSERT INTO ${name(tabelle)} VALUES ${liste.slice(i, i + 200)
        .map(([id, d]) => `(${[id, ...alle.map(s => literal(wert(d[s.feld])))].join(', ')})`).join(', ')};`);
    }
  }
  return zeilen.join('\n');
}
