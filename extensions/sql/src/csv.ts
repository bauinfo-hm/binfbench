/** CSV lesen und schreiben, auch mit Semikolon und Dezimalkomma aus einem deutschen Excel. */
import { literal, name, type Wert } from './texte.ts';

export function dekodieren(daten: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(daten);
  } catch {
    return new TextDecoder('windows-1252').decode(daten);
  }
}

function zeilenLesen(text: string, trenner: string): string[][] {
  const zeilen: string[][] = [];
  let zeile: string[] = [];
  let feld = '';
  let innen = false;
  let war = false; // das Feld stand in Anführungszeichen
  const feldFertig = () => {
    zeile.push(war ? feld : feld.trim());
    feld = '';
    war = false;
  };
  const zeileFertig = () => {
    feldFertig();
    if (zeile.length > 1 || zeile[0] !== '') {
      zeilen.push(zeile);
    }
    zeile = [];
  };
  for (let i = 0; i < text.length; i++) {
    const z = text[i];
    if (innen) {
      if (z !== '"') {
        feld += z;
      } else if (text[i + 1] === '"') {
        feld += z;
        i++;
      } else {
        innen = false;
      }
    } else if (z === '"' && !feld.trim()) {
      innen = war = true;
      feld = '';
    } else if (z === trenner) {
      feldFertig();
    } else if (z === '\n') {
      zeileFertig();
    } else if (z !== '\r') {
      feld += z;
    }
  }
  if (feld || zeile.length) {
    zeileFertig();
  }
  return zeilen;
}

export interface ICsv {
  spalten: string[];
  typen: string[];
  zeilen: Wert[][];
}

export function csvLesen(roh: string): ICsv {
  const text = roh.replace(/^\uFEFF/, '');
  // Der Trenner ist der, der in der Kopfzeile am häufigsten steht.
  const kopf = text.slice(0, text.search(/\n|$/)).replace(/"[^"]*"/g, '');
  const trenner = [';', '\t', ','].sort((a, b) => kopf.split(b).length - kopf.split(a).length)[0];
  const [erste, ...rest] = zeilenLesen(text, trenner);
  if (!erste) {
    throw new Error('Die Datei ist leer.');
  }
  const breite = Math.max(erste.length, ...rest.slice(0, 1000).map(z => z.length));
  const vergeben = new Set<string>();
  const spalten = Array.from({ length: breite }, (_, i) => {
    const basis = erste[i]?.trim() || `spalte_${i + 1}`;
    let frei = basis;
    for (let n = 2; vergeben.has(frei.toLowerCase()); n++) {
      frei = `${basis}_${n}`;
    }
    vergeben.add(frei.toLowerCase());
    return frei;
  });
  const komma = trenner !== ',';
  const alsZahl = (w: string): number | null => {
    const n = komma ? w.replace(/^([+-]?)(\d{1,3}(?:\.\d{3})+|\d+),(\d+)$/, (_, v, g, k) => `${v}${g.replaceAll('.', '')}.${k}`) : w;
    // Führende Nullen gehören zu Postleitzahlen und Nummern, nicht zu Zahlen.
    return /^[+-]?(0|[1-9]\d{0,14})(\.\d+)?(e[+-]?\d+)?$/i.test(n) ? Number(n) : null;
  };
  const typen = spalten.map((_, i) => {
    let typ = '';
    for (const zeile of rest) {
      const w = zeile[i];
      if (w === undefined || w === '') {
        continue;
      }
      const n = alsZahl(w);
      if (n === null) {
        return 'TEXT';
      }
      typ = typ === 'REAL' || !Number.isInteger(n) || /[.,e]/i.test(w) ? 'REAL' : 'INTEGER';
    }
    return typ || 'TEXT';
  });
  const zeilen = rest.map(zeile =>
    spalten.map((_, i) => {
      const w = zeile[i];
      return w === undefined || w === '' ? null : typen[i] === 'TEXT' ? w : alsZahl(w);
    })
  );
  return { spalten, typen, zeilen };
}

/** Anweisungen, die eine Tabelle anlegen und füllen */
export function csvAlsSQL(tabelle: string, { spalten, typen, zeilen }: ICsv): string[] {
  const sql = [`CREATE TABLE ${name(tabelle)} (\n${spalten.map((s, i) => `    ${name(s)} ${typen[i]}`).join(',\n')}\n);`];
  for (let i = 0; i < zeilen.length; i += 200) {
    sql.push(`INSERT INTO ${name(tabelle)} VALUES\n${zeilen.slice(i, i + 200).map(z => `(${z.map(literal).join(', ')})`).join(',\n')};`);
  }
  return sql;
}

/** Semikolon und Dezimalkomma, damit Excel auf einem deutschen Rechner die Spalten erkennt */
export function csvSchreiben(spalten: string[], zeilen: Wert[][]): string {
  const feld = (w: Wert) => {
    const text = w === null ? '' : w instanceof Uint8Array ? literal(w) : typeof w === 'number' ? String(w).replace('.', ',') : String(w);
    return /[";\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return '\uFEFF' + [spalten, ...zeilen].map(z => z.map(feld).join(';')).join('\r\n') + '\r\n';
}
