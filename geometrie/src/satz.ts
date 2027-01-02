/**
 * Die Inhaltsdatei: welche Themen es gibt, in welcher Reihenfolge, mit welchen Startwerten, Fragen und Aufgaben.
 * Alles Inhaltliche steht dort. Die Stationen sind nur die Werkzeuge dazu.
 */
export const FORMAT = 'binf-geometrie';
export type Vergleich = 'hoechstens' | 'mindestens' | 'genau';
export interface IZiel { wert: string; ist: Vergleich; zahl: number; toleranz?: number }
export interface IAufgabe { text: string; ziele: IZiel[]; tipp?: string; danach?: string }
export interface IVermuten { frage: string; antworten: string[]; richtig: number; danach?: string }
export interface IBlatt {
  station: string;
  titel?: string;
  kurz?: string;
  text?: string;
  zustand?: Record<string, unknown>;
  varianten?: { name: string; zustand: Record<string, unknown> }[];
  vermuten?: IVermuten;
  aufgaben?: IAufgabe[];
  mitnehmen?: string;
  begriffe?: { wort: string; heisst: string }[];
}
export interface IKapitel { titel: string; text?: string; blaetter: IBlatt[] }
export interface ISatz { format: typeof FORMAT; version: 1; titel: string; ueberschrift?: string; text?: string; kapitel: IKapitel[] }

const fehler = (t: string): never => { throw new Error(t); };
type Roh = Record<string, unknown>;
const ding = (w: unknown, wo: string): Roh => (w && typeof w === 'object' && !Array.isArray(w) ? w as Roh : fehler(`${wo}: Hier fehlen Angaben.`));
const liste = (w: unknown, wo: string, bis: number): unknown[] => w === undefined ? [] : Array.isArray(w) && w.length <= bis ? w : fehler(`${wo}: Hier gehört eine Liste mit höchstens ${bis} Einträgen hin.`);
const text = (w: unknown, wo: string, bis = 600): string => typeof w === 'string' && w.trim() && w.length <= bis ? w : fehler(`${wo}: Hier gehört ein Text mit höchstens ${bis} Zeichen hin.`);
const frei = (w: unknown, wo: string, bis = 600): string | undefined => w === undefined || w === '' ? undefined : text(w, wo, bis);

/** namen: die Stationen mit ihren prüfbaren Werten. Fehlt es, bleibt ungeprüft, ob es sie gibt. */
export function lesen(quelle: string, namen?: Map<string, string[]>): ISatz {
  let s: Roh;
  try { s = JSON.parse(quelle) as Roh; } catch { return fehler('Das ist keine Datei für das Geometrie-Labor.'); }
  if (s?.format !== FORMAT) fehler('Das ist keine Datei für das Geometrie-Labor.');
  if (s.version !== 1) fehler('Diese Datei braucht eine neuere Fassung des Geometrie-Labors. Lade die Seite neu.');
  const kapitel = liste(s.kapitel, 'kapitel', 20).map((k0, i): IKapitel => {
    const k = ding(k0, `Kapitel ${i + 1}`), wk = `Kapitel ${i + 1}`;
    return { titel: text(k.titel, `${wk}, titel`, 80), text: frei(k.text, `${wk}, text`), blaetter: liste(k.blaetter, `${wk}, blaetter`, 40).map((b0, j): IBlatt => {
      const wo = `${wk}, Thema ${j + 1}`, b = ding(b0, wo), station = text(b.station, `${wo}, station`, 40);
      if (namen && !namen.has(station)) fehler(`${wo}: Die Station „${station}“ gibt es nicht.`);
      const v = b.vermuten === undefined ? undefined : ding(b.vermuten, `${wo}, vermuten`);
      return {
        station, titel: frei(b.titel, `${wo}, titel`, 80), kurz: frei(b.kurz, `${wo}, kurz`, 200), text: frei(b.text, `${wo}, text`, 1200), zustand: b.zustand === undefined ? undefined : ding(b.zustand, `${wo}, zustand`),
        varianten: liste(b.varianten, `${wo}, varianten`, 12).map((x, n) => { const q = ding(x, `${wo}, Variante ${n + 1}`); return { name: text(q.name, `${wo}, Variante ${n + 1}, name`, 40), zustand: ding(q.zustand, `${wo}, Variante ${n + 1}, zustand`) }; }),
        vermuten: v && ((): IVermuten => {
          const a = liste(v.antworten, `${wo}, antworten`, 6).map(x => text(x, `${wo}, antworten`, 120));
          if (a.length < 2 || !Number.isInteger(v.richtig) || !a[v.richtig as number]) fehler(`${wo}, vermuten: Es braucht zwei bis sechs Antworten, und „richtig“ muss eine davon nennen (0 ist die erste).`);
          return { frage: text(v.frage, `${wo}, frage`, 300), antworten: a, richtig: v.richtig as number, danach: frei(v.danach, `${wo}, danach`) };
        })(),
        aufgaben: liste(b.aufgaben, `${wo}, aufgaben`, 12).map((x, n): IAufgabe => {
          const wa = `${wo}, Aufgabe ${n + 1}`, a = ding(x, wa);
          return { text: text(a.text, `${wa}, text`, 400), tipp: frei(a.tipp, `${wa}, tipp`), danach: frei(a.danach, `${wa}, danach`), ziele: liste(a.ziele, `${wa}, ziele`, 6).map(y => {
            const q = ding(y, `${wa}, ziele`), wert = text(q.wert, `${wa}, wert`, 40);
            if (namen && !namen.get(station)!.includes(wert)) fehler(`${wa}: „${wert}“ kann diese Station nicht prüfen.`);
            if (!['hoechstens', 'mindestens', 'genau'].includes(q.ist as string) || typeof q.zahl !== 'number' || !Number.isFinite(q.zahl)) fehler(`${wa}: Ein Ziel braucht „ist“ (hoechstens, mindestens oder genau) und „zahl“.`);
            return { wert, ist: q.ist as Vergleich, zahl: q.zahl as number, toleranz: typeof q.toleranz === 'number' ? Math.abs(q.toleranz) : undefined };
          }) };
        }),
        mitnehmen: frei(b.mitnehmen, `${wo}, mitnehmen`), begriffe: liste(b.begriffe, `${wo}, begriffe`, 20).map(x => { const q = ding(x, `${wo}, begriffe`); return { wort: text(q.wort, `${wo}, begriffe`, 80), heisst: text(q.heisst, `${wo}, begriffe`) }; })
      };
    }) };
  }).filter(k => k.blaetter.length);
  if (!kapitel.length) fehler('In dieser Datei steht kein Thema.');
  return { format: FORMAT, version: 1, titel: text(s.titel, 'titel', 80), ueberschrift: frei(s.ueberschrift, 'ueberschrift', 120), text: frei(s.text, 'text'), kapitel };
}
/** Leeres bleibt weg, damit die Datei lesbar ist. */
export const schreiben = (s: ISatz): string => JSON.stringify(s, (_, w) => w === '' || (Array.isArray(w) && !w.length) ? undefined : w, 2);
export const erfuellt = (z: IZiel, w: number | null | undefined, stellen = 0): boolean => w !== null && w !== undefined && (z.ist === 'hoechstens' ? w <= z.zahl + 1e-6 : z.ist === 'mindestens' ? w >= z.zahl - 1e-6 : Math.abs(w - z.zahl) <= (z.toleranz ?? 0.5 * 10 ** -stellen) + 1e-9);
