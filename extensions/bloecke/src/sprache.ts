/** Gemeinsames für beide Richtungen: das Format der Bausteine und der Python-Parser. */
import { parser } from '@lezer/python';

/** Ein Block in dem Format, in dem Blockly ihn speichert und lädt */
export interface IBaustein {
  type: string;
  id?: string;
  fields?: Record<string, string>;
  inputs?: Record<string, { block?: IBaustein; shadow?: IBaustein }>;
  next?: { block?: IBaustein };
  extraState?: any;
  /** JSON von IHerkunft */
  data?: string;
}

/** Wie eine Zeile im Python-Text stand. So bleiben Kommentare und Schreibweise erhalten, bis jemand den Block ändert. */
export interface IKopf {
  /** Text aus der Zelle samt Kommentar am Zeilenende */
  q: string;
  /** So würde der Block ohne diese Erinnerung geschrieben. Weicht das ab, wurde er geändert. */
  n: string;
  /** Kommentar am Zeilenende */
  k: string;
  /** Leerzeilen davor */
  l: number;
}
export interface IHerkunft {
  koepfe: IKopf[];
}

export type Knoten = ReturnType<typeof parser.parse>['topNode'];

export const baum = (quelle: string): Knoten => parser.parse(quelle).topNode;

export function kinder(knoten: Knoten): Knoten[] {
  const liste: Knoten[] = [];
  for (let k = knoten.firstChild; k; k = k.nextSibling) {
    liste.push(k);
  }
  return liste;
}

/** Stelle des ersten Schreibfehlers oder -1 */
export function fehlerstelle(knoten: Knoten): number {
  let stelle = -1;
  knoten.cursor().iterate(k => {
    if (k.type.isError && stelle < 0) {
      stelle = k.from;
    }
    return stelle < 0;
  });
  return stelle;
}

/** Zeilen (ab 0), die mitten in einem mehrzeiligen Text beginnen. Ihre Einrückung gehört zum Inhalt. */
function imText(quelle: string): Set<number> {
  const zeilen = new Set<number>();
  if (/'''|"""|\\\n/.test(quelle)) {
    baum(quelle).cursor().iterate(k => {
      if (k.name === 'String' || k.name === 'FormatString') {
        const erste = quelle.slice(0, k.from).split('\n').length - 1;
        const anzahl = quelle.slice(k.from, k.to).split('\n').length - 1;
        for (let i = 1; i <= anzahl; i++) {
          zeilen.add(erste + i);
        }
      }
    });
  }
  return zeilen;
}

/** Nimmt den Folgezeilen die Einrückung der ersten Zeile. */
export function ausruecken(quelle: string, spalte: number): string {
  const fest = imText(quelle);
  return quelle
    .split('\n')
    .map((z, i) => (i === 0 || fest.has(i) ? z : z.slice(Math.min(spalte, z.length - z.trimStart().length))))
    .join('\n');
}

export function einruecken(quelle: string, einzug: string): string[] {
  const zeilen = quelle.split('\n');
  const fest = zeilen.length > 1 ? imText(quelle) : new Set<number>();
  return zeilen.map((z, i) => (fest.has(i) || !z.trim() ? z : einzug + z));
}
