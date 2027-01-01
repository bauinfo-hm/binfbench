/**
 * Lücken im Code, die man gemeinsam füllt. Auf dem Beamer und im Skript der Studierenden steht an derselben Stelle
 * derselbe Kommentar „# Lücke 2: …“, in SQL „-- Lücke 2: …“. So findet jeder die Stelle, ohne dass die Geräte verbunden sind.
 */
export interface ILuecke {
  /** Erste und letzte Zeile, von 1 an */
  von: number;
  bis: number;
  /** Was hier hineinkommt, in Worten. Das sehen alle. */
  text?: string;
  /** Was die Lehrperson dazu erklären will. Nur in der Referentenansicht. */
  notiz?: string;
  /** Anfang der ersten Zeile, damit die Lücke nach Änderungen am Code noch sitzt */
  beginnt?: string;
}
/** So steht eine Lücke im Arbeits-Notebook. Im Skript für Studierende fehlt der Code. */
export interface IOffen {
  text?: string;
  notiz?: string;
  code?: string;
  /** Die Zeile nach dem Platzhalter. Steht dort etwas anderes, hat schon jemand geschrieben. Am Ende der Zelle fehlt sie. */
  danach?: string;
}

const PLATZ = '...';
const marke = (nr: number, text?: string, sql = false) => `${sql ? '--' : '#'} Lücke ${nr}${text ? `: ${text}` : ''}`;

/** Zellen wie „%%sql“ laufen nur, wenn das ganz oben steht. */
const ZELLMAGIE = /^\s*%%/;
const SQL = /^\s*(--|\/\*|(select|with|insert|update|delete|replace|create|drop|alter|pragma|explain|begin)\b)/i;

/**
 * Welche Zeilen sind SQL? Das ist die ganze Zelle nach „%%sql“ und in Python jeder Text in dreifachen Anführungszeichen,
 * der wie eine Abfrage anfängt. Dort ist „#“ kein Kommentar, und die Abfrage bräche ab.
 */
export function sqlZeilen(code: string): boolean[] {
  const zeilen = code.split('\n');
  if (/^\s*%%sql\b/.test(code)) {
    return zeilen.map(() => true);
  }
  const sql = zeilen.map(() => false);
  // Dreifach zuerst, dann einfache Texte und Kommentare, damit Zeichen darin nicht zählen
  for (const m of code.matchAll(/('''|""")([^]*?)(?:\1|$)|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|#.*/g)) {
    if (m[2] && SQL.test(m[2])) {
      const von = code.slice(0, m.index).split('\n').length;
      // Die Zeile mit den öffnenden Zeichen ist noch Python.
      sql.fill(true, von, von + m[0].split('\n').length - 1);
    }
  }
  return sql;
}

/** Sitzt die Lücke nicht mehr, rückt sie zur nächsten Zeile mit demselben Anfang. */
function setzen(zeilen: string[], luecken: ILuecke[]): ILuecke[] {
  return luecken.map(l => {
    if (!l.beginnt || zeilen[l.von - 1]?.trim() === l.beginnt) {
      return l;
    }
    const wo = zeilen.flatMap((z, i) => (z.trim() === l.beginnt ? [i + 1] : [])).sort((a, b) => Math.abs(a - l.von) - Math.abs(b - l.von))[0];
    return wo ? { ...l, von: wo, bis: wo + l.bis - l.von } : l;
  }).filter(l => l.von >= 1 && l.bis >= l.von && l.von <= zeilen.length).sort((a, b) => a.von - b.von);
}

export function leeren(code: string, luecken: ILuecke[], ganzSql = false): { leer: string; offen: IOffen[] } {
  const zeilen = code.split('\n');
  const neu: string[] = [];
  const plaetze: number[] = [];
  const offen: IOffen[] = [];
  const sql = ganzSql ? zeilen.map(() => true) : sqlZeilen(code);
  let naechste = ZELLMAGIE.test(code) ? zeilen.findIndex(z => z.trim()) + 2 : 1;
  neu.push(...zeilen.slice(0, naechste - 1));
  for (const l of setzen(zeilen, luecken)) {
    const von = Math.max(l.von, naechste);
    const teil = zeilen.slice(von - 1, l.bis);
    if (!teil.length) {
      continue;
    }
    const einzug = teil.find(z => z.trim())?.match(/^\s*/)![0] ?? '';
    neu.push(...zeilen.slice(naechste - 1, von - 1), `${einzug}${marke(offen.length + 1, l.text, sql[von - 1])}`, `${einzug}${PLATZ}`);
    plaetze.push(neu.length);
    offen.push({ ...(l.text ? { text: l.text } : {}), ...(l.notiz ? { notiz: l.notiz } : {}), code: teil.join('\n') });
    naechste = l.bis + 1;
  }
  neu.push(...zeilen.slice(naechste - 1));
  offen.forEach((o, i) => plaetze[i] < neu.length && (o.danach = neu[plaetze[i]]));
  return { leer: neu.join('\n'), offen };
}

/** Zeile mit dem Kommentar der Lücke, von 1 an. 0 heißt: Jemand hat ihn gelöscht. */
export function lueckeFinden(code: string, nr: number): number {
  return code.split('\n').findIndex(z => new RegExp(`^\\s*(#|--) Lücke ${nr}(:|\\s*$)`).test(z)) + 1;
}

export function istLeer(code: string, nr: number, luecke: IOffen): boolean {
  const zeilen = code.split('\n');
  const wo = lueckeFinden(code, nr);
  return !!wo && zeilen[wo]?.trim() === PLATZ && (zeilen[wo + 1] ?? '').trim() === (luecke.danach ?? '').trim();
}

/** Setzt den vorbereiteten Code ein. Was jemand schon selbst geschrieben hat, bleibt. */
export function fuellen(code: string, nr: number, luecke: IOffen): string {
  if (!luecke.code || !istLeer(code, nr, luecke)) {
    return code;
  }
  const zeilen = code.split('\n');
  zeilen.splice(lueckeFinden(code, nr), 1, ...luecke.code.split('\n'));
  return zeilen.join('\n');
}

/** Setzt die Musterlösung ein, auch wenn schon etwas in der Lücke steht. */
export function ersetzen(code: string, nr: number, luecke: IOffen): string {
  const zeilen = code.split('\n');
  const wo = lueckeFinden(code, nr);
  if (!luecke.code || !wo) {
    return code;
  }
  const { danach } = luecke;
  // Ist die Zeile danach nicht mehr zu finden, bleibt alles stehen, und die Lösung kommt davor.
  const ende = danach === undefined ? zeilen.length : Math.max(wo, zeilen.findIndex((z, i) => i >= wo && z.trim() === danach.trim()));
  zeilen.splice(wo, ende - wo, ...luecke.code.split('\n'));
  return zeilen.join('\n');
}

/** Was in der Lücke steht. null heißt: Ihr Anfang oder ihr Ende ist nicht mehr zu finden. */
export function inhalt(code: string, nr: number, luecke: IOffen): string | null {
  const zeilen = code.split('\n');
  const wo = lueckeFinden(code, nr);
  const { danach } = luecke;
  const ende = danach === undefined ? zeilen.length : zeilen.findIndex((z, i) => i >= wo && z.trim() === danach.trim());
  return wo && ende >= wo ? zeilen.slice(wo, ende).join('\n') : null;
}

// ---- Auswählen im Formular ------------------------------------------------------------------

/** Ein Klick auf eine Zeile macht sie zur Lücke oder nimmt sie wieder heraus. Nachbarzeilen gehören zusammen. */
export function umschalten(luecken: ILuecke[], zeile: number): ILuecke[] {
  const da = luecken.find(l => zeile >= l.von && zeile <= l.bis);
  const rest = luecken.filter(l => l !== da);
  if (da) {
    return [...rest, ...(zeile > da.von ? [{ ...da, bis: zeile - 1 }] : []), ...(zeile < da.bis ? [{ ...da, von: zeile + 1, ...(zeile > da.von ? { text: '', notiz: '' } : {}) }] : [])].sort((a, b) => a.von - b.von);
  }
  const davor = luecken.find(l => l.bis === zeile - 1);
  const danach = luecken.find(l => l.von === zeile + 1);
  const neu = { text: '', ...danach, ...davor, von: davor?.von ?? zeile, bis: davor || !danach ? zeile : danach.bis };
  return [...luecken.filter(l => l !== davor && (davor || l !== danach)), neu].sort((a, b) => a.von - b.von);
}

/** Ab dieser Zeile beginnt eine eigene Lücke. */
export function teilen(luecken: ILuecke[], zeile: number): ILuecke[] {
  return luecken.flatMap(l => (zeile > l.von && zeile <= l.bis ? [{ ...l, bis: zeile - 1 }, { von: zeile, bis: l.bis, text: '' }] : [l]));
}
