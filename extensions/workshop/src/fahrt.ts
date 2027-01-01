/** Eine aufgezeichnete Fahrt, wie pakete/raspbot sie liefert. Längen in Millimetern, Winkel in Tausendstel rad. */
export const MIME = 'application/vnd.binfbench.fahrt+json';
export const ZIEL = 'binfbench-parcours';

type Punkt = [number, number];
export interface IWelt {
  band: Punkt[];
  ziel: Punkt[];
  hindernisse: Punkt[][];
  rover: Punkt;
  laenge: number;
  /** Sekunden zwischen zwei Bildern */
  takt: number;
}
const SPALTEN = ['x', 'y', 'w', 'ir', 'us', 'ton', 'weit', 'stoss'] as const;
export type Bilder = Record<(typeof SPALTEN)[number], (number | null)[]>;
export interface IFahrt {
  name: string;
  welt: IWelt;
  bilder: Bilder;
  /** Bild, bei dem die Zeile ausgegeben wurde, und ihr Text */
  ausgaben: [number, string][];
  ende: string;
  punkte?: [text: string, erfuellt: boolean | null][];
  bestanden?: boolean;
  sekunden?: number;
  weit?: number;
}
export interface IErgebnis {
  art: 'fahrt' | 'test' | 'strecke' | 'abgabe';
  fahrten: IFahrt[];
  text?: string;
  datei?: string;
  code?: string;
}

export const leereBilder = (): Bilder => Object.fromEntries(SPALTEN.map(s => [s, []])) as unknown as Bilder;
export const anhaengen = (an: Bilder, neu: Bilder): void => SPALTEN.forEach(s => an[s].push(...neu[s]));

const zahlen = (feld: unknown): boolean => Array.isArray(feld) && feld.every(z => z === null || Number.isFinite(z));
const punkte = (feld: unknown, mindestens = 2): boolean => Array.isArray(feld) && feld.length >= mindestens && feld.every(p => zahlen(p) && p.length === 2);

/** Ausgaben stehen im Notebook und können von anderen stammen. Was nicht passt, wird nicht gezeichnet. */
export function istErgebnis(wert: unknown): wert is IErgebnis {
  const e = wert as IErgebnis;
  return !!e && Array.isArray(e.fahrten) && e.fahrten.length > 0 && e.fahrten.every(f =>
    f?.welt && punkte(f.welt.band) && punkte(f.welt.ziel) && Array.isArray(f.welt.hindernisse) && f.welt.hindernisse.every(h => punkte(h)) && zahlen(f.welt.rover) && f.welt.takt > 0
    && f.bilder && SPALTEN.every(s => zahlen(f.bilder[s]) && f.bilder[s].length === f.bilder.x.length) && f.bilder.x.length > 0
    && Array.isArray(f.ausgaben));
}

export const deutsch = (zahl: number, stellen = 1): string => zahl.toFixed(stellen).replace('.', ',');

/** Stand zwischen zwei Bildern. Der Winkel läuft in der Simulation über 360 Grad hinaus, deshalb reicht einfaches Mitteln. */
export function standBei(b: Bilder, stelle: number): { x: number; y: number; w: number; ir: number; us: number | null; ton: boolean; weit: number } {
  const i = Math.max(0, Math.min(b.x.length - 1, Math.floor(stelle)));
  const j = Math.min(b.x.length - 1, i + 1);
  const teil = Math.max(0, Math.min(1, stelle - i));
  const mitte = (s: 'x' | 'y' | 'w') => b[s][i]! + (b[s][j]! - b[s][i]!) * teil;
  return { x: mitte('x'), y: mitte('y'), w: mitte('w'), ir: b.ir[i]!, us: b.us[i], ton: !!b.ton[i], weit: Math.max(0, Math.min(100, Math.round(b.weit[i]! / 10))) };
}
