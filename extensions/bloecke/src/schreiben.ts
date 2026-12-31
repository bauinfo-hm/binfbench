/** Blöcke zu Python. Arbeitet auf dem gespeicherten Format, damit es ohne Browser prüfbar ist. */
import { baum, einruecken, fehlerstelle, kinder } from './sprache.ts';
import type { IBaustein, IHerkunft, IKopf } from './sprache.ts';

/** Steht im Code, wo ein Block noch eine Lücke hat. Gültiges Python, das beim Zurücklesen wieder eine Lücke ergibt. */
export const LUECKE = '...';

export interface IZeilen {
  id: string;
  von: number;
  bis: number;
}

// Wie stark ein Ausdruck bindet. Schwächere bekommen Klammern, wenn sie in einem stärkeren stecken.
const RANG: Record<string, number> = {
  or: 2, and: 3, '|': 6, '^': 7, '&': 8, '<<': 9, '>>': 9, '+': 10, '-': 10, '*': 11, '/': 11, '//': 11, '%': 11, '@': 11
};
const NICHT = 4;
const VERGLEICH = 5;
const VORZEICHEN = 12;
const HOCH = 13;
const FEST = 20;

const kind = (b: IBaustein, name: string): IBaustein | undefined => b.inputs?.[name]?.block ?? b.inputs?.[name]?.shadow;
const feld = (b: IBaustein, name: string): string => b.fields?.[name] ?? '';

function rangVon(text: string): number {
  const wurzel = baum(text);
  const [satz, mehr] = kinder(wurzel);
  if (fehlerstelle(wurzel) >= 0 || mehr || satz?.name !== 'ExpressionStatement') {
    return 0;
  }
  const [k, zweiter] = kinder(satz);
  if (zweiter) {
    return 0;
  }
  return k.name === 'NamedExpression' ? 0 : /^(Lambda|Conditional|Binary|Unary|Await)|^Number$/.test(k.name) ? 1 : FEST;
}

/** Setzt den Text in Anführungszeichen, die zum Inhalt passen. */
function zitat(inhalt: string, wunsch: string, f: string): string {
  // Ein einzelner Rückstrich am Ende würde das Anführungszeichen verschlucken.
  if (/(^|[^\\])(\\\\)*\\$/.test(inhalt)) {
    inhalt += '\\';
  }
  const stoert = (q: string) => new RegExp(`(^|[^\\\\])(\\\\\\\\)*${q}`).test(inhalt);
  const q = [wunsch, '"', "'"].find(z => !stoert(z));
  if (q) {
    return f + q + inhalt + q;
  }
  return f ? `f"""${inhalt}${inhalt.endsWith('"') ? ' ' : ''}"""` : `"${inhalt.replace(/\\.|"/g, t => (t === '"' ? '\\"' : t))}"`;
}

function mitRang(b: IBaustein): [string, number] {
  const w = (name: string, mindestens = 1) => wert(kind(b, name), mindestens);
  const op = feld(b, 'OP');
  const reihe = () => Array.from({ length: b.extraState?.z ?? 0 }, (_, i) => w(`W${i}`));
  switch (b.type) {
    case 'name':
      return [feld(b, 'NAME') || LUECKE, FEST];
    case 'zahl':
      return [feld(b, 'ZAHL'), feld(b, 'ZAHL').startsWith('-') ? VORZEICHEN : FEST - 1];
    case 'text':
      return [zitat(feld(b, 'TEXT'), b.extraState?.q ?? '"', b.extraState?.f ? 'f' : ''), FEST];
    case 'wahr':
      return [feld(b, 'WERT'), FEST];
    case 'rechne':
      return op === '**'
        ? [`${w('A', HOCH + 1)} ** ${w('B', VORZEICHEN)}`, HOCH]
        : [`${w('A', RANG[op])} ${op} ${w('B', RANG[op] + 1)}`, RANG[op]];
    case 'verbinde':
      return [`${w('A', RANG[op])} ${op} ${w('B', RANG[op] + 1)}`, RANG[op]];
    case 'vergleiche':
      return [`${w('A', VERGLEICH + 1)} ${op} ${w('B', VERGLEICH + 1)}`, VERGLEICH];
    case 'nicht':
      return [`not ${w('A', NICHT)}`, NICHT];
    case 'minus':
      return [`-${w('A', VORZEICHEN)}`, VORZEICHEN];
    case 'aufruf':
      return [aufruf(b), FEST];
    case 'liste':
      return [`[${reihe().join(', ')}]`, FEST];
    case 'tupel': {
      const teile = reihe();
      return [`(${teile.join(', ')}${teile.length === 1 ? ',' : ''})`, FEST];
    }
    case 'woerterbuch':
      return [`{${Array.from({ length: b.extraState?.z ?? 0 }, (_, i) => `${w(`S${i}`)}: ${w(`W${i}`)}`).join(', ')}}`, FEST];
    case 'element':
      return [`${w('VON', FEST)}[${w('STELLE')}]`, FEST];
    case 'ausschnitt':
      return [`${w('VON', FEST)}[${feld(b, 'TEIL') || ':'}]`, FEST];
    case 'eigenschaft':
      return [`${w('VON', FEST)}.${feld(b, 'NAME')}`, FEST];
    case 'roh_wert':
      return [feld(b, 'CODE').trim() || LUECKE, rangVon(feld(b, 'CODE').trim())];
  }
  throw new Error(`Unbekannter Block: ${b.type}`);
}

function wert(b: IBaustein | undefined, mindestens = 1): string {
  if (!b) {
    return LUECKE;
  }
  const [text, rang] = mitRang(b);
  return rang < mindestens ? `(${text})` : text;
}

function aufruf(b: IBaustein): string {
  const { a = [], n = '', m = false } = b.extraState ?? {};
  const name = feld(b, 'NAME') || n;
  const teile = (a as string[]).map((vor, i) => vor + wert(kind(b, `W${i}`)));
  return `${m ? `${wert(kind(b, 'VON'), FEST)}.` : ''}${name}(${teile.join(', ')})`;
}

/** Die Zeilen eines Blocks, die einen eingerückten Teil einleiten, oder seine einzige Zeile */
export function koepfe(b: IBaustein): string[] {
  const s = b.extraState ?? {};
  switch (b.type) {
    case 'setze':
      return [`${feld(b, 'ZIEL')} = ${wert(kind(b, 'WERT'))}`];
    case 'aendere':
      return [`${feld(b, 'ZIEL')} ${feld(b, 'OP')} ${wert(kind(b, 'WERT'))}`];
    case 'aufruf_tun':
      return [aufruf(b)];
    case 'werte':
      return [wert(kind(b, 'WERT'))];
    case 'falls':
      return [
        ...Array.from({ length: 1 + (s.s ?? 0) }, (_, i) => `${i ? 'elif' : 'if'} ${wert(kind(b, `WENN${i}`))}:`),
        ...(s.e ? ['else:'] : [])
      ];
    case 'solange':
      return [`while ${wert(kind(b, 'WENN0'))}:`];
    case 'fuer':
      return [`for ${feld(b, 'ZIEL')} in ${wert(kind(b, 'WERT'))}:`];
    case 'funktion':
      return [`def ${feld(b, 'NAME')}(${feld(b, 'PARAM')})${s.r ? ` -> ${feld(b, 'ERGEBNIS')}` : ''}:`];
    case 'klasse':
      return [`class ${feld(b, 'NAME')}${feld(b, 'BASIS').trim() ? `(${feld(b, 'BASIS')})` : ''}:`];
    case 'gib_zurueck':
      return [s.leer ? 'return' : `return ${wert(kind(b, 'WERT'))}`];
    case 'springe':
      return [feld(b, 'WAS')];
    case 'importiere':
      return [`import ${feld(b, 'MODUL')}${s.als ? ` as ${feld(b, 'ALS')}` : ''}`];
    case 'importiere_aus':
      return [`from ${feld(b, 'MODUL')} import ${feld(b, 'NAMEN')}`];
    case 'gliederung':
      return (s.k as string[]).map((wort, i) => `${[wort, feld(b, `KOPF${i}`).trim()].filter(Boolean).join(' ')}:`);
    case 'kommentar':
      return [`# ${feld(b, 'TEXT')}`.trimEnd()];
    case 'roh':
      return [feld(b, 'CODE').trimEnd() || 'pass'];
  }
  throw new Error(`Unbekannter Block: ${b.type}`);
}

export const herkunft = (b: IBaustein): IKopf[] => {
  try {
    return (JSON.parse(b.data ?? '') as IHerkunft).koepfe ?? [];
  } catch {
    return [];
  }
};

/** Sucht zu jeder Zeile die Fassung aus dem Python-Text. Geänderte Zeilen behalten nur Kommentar und Leerzeilen. */
function schreibweise(b: IBaustein): { text: string; leer: number }[] {
  const alt = herkunft(b);
  const neu = koepfe(b);
  const frei = new Set(alt.keys());
  const gleich = neu.map((n, i) => {
    const wo = alt[i]?.n === n ? i : alt.findIndex((a, j) => frei.has(j) && a.n === n);
    return frei.delete(wo) ? wo : -1;
  });
  return neu.map((n, i) => {
    if (gleich[i] >= 0) {
      const { q, l } = alt[gleich[i]];
      return { text: q, leer: l };
    }
    const rest = frei.delete(i) ? alt[i] : undefined;
    return { text: n + (rest?.k ? `  ${rest.k}` : ''), leer: rest?.l ?? 0 };
  });
}

/** Schreibt eine Kette von Blöcken als Python und merkt sich, welche Zeilen zu welchem Block gehören. */
export function schreiben(erster: IBaustein | undefined, einheit = '    '): { quelle: string; zeilen: IZeilen[] } {
  const aus: string[] = [];
  const orte: IZeilen[] = [];
  const kette = (start: IBaustein | undefined, einzug: string, imRumpf: boolean) => {
    let tut = false;
    for (let b = start; b; b = b.next?.block) {
      tut ||= b.type !== 'kommentar';
      schreibweise(b).forEach(({ text, leer }, i) => {
        aus.push(...Array<string>(leer).fill(''));
        const von = aus.length + 1;
        aus.push(...einruecken(text, einzug));
        orte.push({ id: b.id ?? '', von, bis: aus.length });
        if (RUMPF.has(b.type)) {
          kette(kind(b, rumpf(b, i)), einzug + einheit, true);
        }
      });
    }
    if (imRumpf && !tut) {
      aus.push(`${einzug}pass`);
    }
  };
  kette(erster, '', false);
  return { quelle: aus.join('\n'), zeilen: orte };
}

/** Name des Eingangs mit dem eingerückten Teil. `sonst` heißt eigens, damit es beim Einfügen von `sonst wenn` an seinem Platz bleibt. */
export const rumpf = (b: IBaustein, i: number): string =>
  b.type === 'falls' && i > (b.extraState?.s ?? 0) ? 'SONST' : `TUN${i}`;

const RUMPF = new Set(['falls', 'solange', 'fuer', 'funktion', 'klasse', 'gliederung']);
