/** Die Inhaltsdatei: welche Anwendungsfälle es gibt, womit sie beginnen, was gefragt und geprüft wird. Die Werkstatt selbst kennt keinen Fall. */
import type { IAufgabe, IVermuten, IZiel } from '../../geometrie/src/satz.ts';
import { WERTE } from './deutung.ts';
import { standLesen, type IStand } from './stand.ts';
export { erfuellt, type IAufgabe, type IVermuten, type IZiel, type Vergleich } from '../../geometrie/src/satz.ts';

export const FORMAT = 'binf-zwilling';
export const REITER = { messen: 'Messen', uebertragen: 'Übertragen', verstehen: 'Verstehen', erproben: 'Erproben' } as const;
export type Reiter = keyof typeof REITER;
export interface IBlatt {
  titel: string; kurz?: string; text?: string;
  stand: IStand;
  /** Welche Bereiche zu sehen sind. Der erste ist offen. */
  reiter: Reiter[];
  ansicht: 'bauwerk' | 'netz';
  /** Was passiert, bleibt geheim, bis die Diagnose steht. */
  verdeckt: boolean;
  /** Jedes Mal ein anderer, ausgewürfelter Fall */
  zufall: boolean;
  vermuten?: IVermuten; aufgaben: IAufgabe[]; diagnose?: IVermuten; mitnehmen?: string; begriffe: { wort: string; heisst: string }[];
}
export interface IKapitel { titel: string; text?: string; blaetter: IBlatt[] }
export interface ISatz { format: typeof FORMAT; version: 1; titel: string; ueberschrift?: string; text?: string; kapitel: IKapitel[] }

const fehler = (t: string): never => { throw new Error(t); };
type Roh = Record<string, unknown>;
const ding = (w: unknown, wo: string): Roh => w && typeof w === 'object' && !Array.isArray(w) ? w as Roh : fehler(`${wo}: Hier fehlen Angaben.`);
const liste = (w: unknown, wo: string, bis: number): unknown[] => w === undefined ? [] : Array.isArray(w) && w.length <= bis ? w : fehler(`${wo}: Hier gehört eine Liste mit höchstens ${bis} Einträgen hin.`);
const text = (w: unknown, wo: string, bis = 700): string => typeof w === 'string' && w.trim() && w.length <= bis ? w : fehler(`${wo}: Hier gehört ein Text mit höchstens ${bis} Zeichen hin.`);
const frei = (w: unknown, wo: string, bis = 700): string | undefined => w === undefined || w === '' ? undefined : text(w, wo, bis);
function frage(w: unknown, wo: string): IVermuten | undefined {
  if (w === undefined) return undefined;
  const v = ding(w, wo), a = liste(v.antworten, `${wo}, antworten`, 6).map(x => text(x, `${wo}, antworten`, 140));
  if (a.length < 2 || !Number.isInteger(v.richtig) || !a[v.richtig as number]) fehler(`${wo}: Es braucht zwei bis sechs Antworten, und „richtig“ muss eine davon nennen (0 ist die erste).`);
  return { frage: text(v.frage, `${wo}, frage`, 300), antworten: a, richtig: v.richtig as number, danach: frei(v.danach, `${wo}, danach`) };
}

export function lesen(quelle: string): ISatz {
  let s: Roh;
  try { s = JSON.parse(quelle) as Roh; } catch { return fehler('Das ist keine Datei für die Zwillings-Werkstatt.'); }
  if (s?.format !== FORMAT) fehler('Das ist keine Datei für die Zwillings-Werkstatt.');
  if (s.version !== 1) fehler('Diese Datei braucht eine neuere Fassung der Zwillings-Werkstatt. Lade die Seite neu.');
  const kapitel = liste(s.kapitel, 'kapitel', 20).map((k0, i): IKapitel => {
    const wk = `Kapitel ${i + 1}`, k = ding(k0, wk);
    return { titel: text(k.titel, `${wk}, titel`, 80), text: frei(k.text, `${wk}, text`), blaetter: liste(k.blaetter, `${wk}, blaetter`, 40).map((b0, j): IBlatt => {
      const wo = `${wk}, Fall ${j + 1}`, b = ding(b0, wo), reiter = liste(b.reiter, `${wo}, reiter`, 4).map(r => Object.hasOwn(REITER, r as string) ? r as Reiter : fehler(`${wo}: Den Bereich „${String(r)}“ gibt es nicht.`));
      return {
        titel: text(b.titel, `${wo}, titel`, 80), kurz: frei(b.kurz, `${wo}, kurz`, 200), text: frei(b.text, `${wo}, text`, 1200), stand: standLesen(b.stand), reiter: reiter.length ? [...new Set(reiter)] : Object.keys(REITER) as Reiter[],
        ansicht: b.ansicht === 'netz' ? 'netz' : 'bauwerk', verdeckt: b.verdeckt === true, zufall: b.zufall === true, vermuten: frage(b.vermuten, `${wo}, vermuten`), diagnose: frage(b.diagnose, `${wo}, diagnose`),
        aufgaben: liste(b.aufgaben, `${wo}, aufgaben`, 12).map((x, n): IAufgabe => {
          const wa = `${wo}, Aufgabe ${n + 1}`, a = ding(x, wa);
          return { text: text(a.text, `${wa}, text`, 500), tipp: frei(a.tipp, `${wa}, tipp`), danach: frei(a.danach, `${wa}, danach`), ziele: liste(a.ziele, `${wa}, ziele`, 6).map((y): IZiel => {
            const q = ding(y, `${wa}, ziele`), wert = text(q.wert, `${wa}, wert`, 40);
            if (!Object.hasOwn(WERTE, wert)) fehler(`${wa}: „${wert}“ kann die Werkstatt nicht prüfen.`);
            if (!['hoechstens', 'mindestens', 'genau'].includes(q.ist as string) || typeof q.zahl !== 'number' || !Number.isFinite(q.zahl)) fehler(`${wa}: Ein Ziel braucht „ist“ (hoechstens, mindestens oder genau) und „zahl“.`);
            return { wert, ist: q.ist as IZiel['ist'], zahl: q.zahl as number, toleranz: typeof q.toleranz === 'number' ? Math.abs(q.toleranz) : undefined };
          }) };
        }),
        mitnehmen: frei(b.mitnehmen, `${wo}, mitnehmen`), begriffe: liste(b.begriffe, `${wo}, begriffe`, 20).map(x => { const q = ding(x, `${wo}, begriffe`); return { wort: text(q.wort, `${wo}, begriffe`, 80), heisst: text(q.heisst, `${wo}, begriffe`) }; })
      };
    }) };
  }).filter(k => k.blaetter.length);
  if (!kapitel.length) fehler('In dieser Datei steht kein Fall.');
  return { format: FORMAT, version: 1, titel: text(s.titel, 'titel', 80), ueberschrift: frei(s.ueberschrift, 'ueberschrift', 120), text: frei(s.text, 'text'), kapitel };
}
/** Leeres bleibt weg, damit die Datei lesbar ist. */
export const schreiben = (s: ISatz): string => JSON.stringify(s, (_, w) => w === '' || Array.isArray(w) && !w.length ? undefined : w, 2);
