/** Alles, was jemand in der Werkstatt eingestellt hat. Kommt auch aus fremden Dateien, deshalb wird jedes Feld geprüft. */
import { klemme } from './helfer.ts';
import { ARTEN, GROESSEN, JAHRESZEITEN, PLAETZE, type Bauart, type IEreignis, type Jahreszeit } from './welt.ts';

export interface ISensor { id: number; platz: string; groesse: string; funk?: INetz['funk']; intervall?: number; /** Schwingung als Rohdaten schicken statt im Sensor auswerten */ roh?: boolean }
export interface INetz { funk: 'kabel' | 'wlan' | 'lora' | 'mobil'; sf: 7 | 9 | 12; /** km bis zum Gateway, nur LoRaWAN */ abstand: number; intervall: number; format: 'json' | 'kompakt'; qos: 0 | 1 | 2; puffer: boolean; sicher: boolean }
export interface IDeutung { art: 'fest' | 'zwilling'; lernen: number; grenze: number; folge: number; quer: boolean; stumm: boolean; /** bei Temperaturen, die er nie erlebt hat, erst bei dreifacher Abweichung melden */ vorsicht: boolean }
export interface IStand { bauwerk: Bauart; jahreszeit: Jahreszeit; tage: number; saat: number; sensoren: ISensor[]; netz: INetz; deutung: IDeutung; ereignisse: IEreignis[]; abo: string }

export const START: IStand = {
  bauwerk: 'bruecke', jahreszeit: 'fruehling', tage: 60, saat: 1, sensoren: [], ereignisse: [], abo: '#',
  netz: { funk: 'lora', sf: 9, abstand: 1, intervall: 60, format: 'kompakt', qos: 1, puffer: false, sicher: true },
  deutung: { art: 'zwilling', lernen: 14, grenze: 4, folge: 3, quer: true, stumm: true, vorsicht: false }
};
type Roh = Record<string, unknown>;
const ding = (w: unknown): Roh => w && typeof w === 'object' && !Array.isArray(w) ? w as Roh : {};
const zahl = (w: unknown, von: number, bis: number, sonst: number): number => typeof w === 'number' && Number.isFinite(w) ? klemme(w, von, bis) : sonst;
const eines = <T>(w: unknown, aus: readonly T[], sonst: T): T => aus.includes(w as T) ? w as T : sonst;
const ja = (w: unknown, sonst: boolean): boolean => typeof w === 'boolean' ? w : sonst;
export const INTERVALL = [10, 60, 360, 1440], FUNKARTEN = ['kabel', 'wlan', 'lora', 'mobil'] as const;
export const SENSOREN_HOECHSTENS = 16;

export function standLesen(fremd: unknown): IStand {
  const f = ding(fremd), n = ding(f.netz), d = ding(f.deutung), S = START, tage = Math.round(zahl(f.tage, 20, 120, S.tage));
  const bauwerk = eines(f.bauwerk, ['bruecke', 'haus'] as const, S.bauwerk), ids = new Set<number>();
  const sensoren = (Array.isArray(f.sensoren) ? f.sensoren : []).slice(0, SENSOREN_HOECHSTENS).flatMap((x): ISensor[] => {
    const s = ding(x), ort = PLAETZE[bauwerk].find(p => p.id === s.platz), id = Math.round(zahl(s.id, 1, 99, 0));
    if (!ort || !ort.groessen.includes(s.groesse as string) || !id || ids.has(id)) return [];
    ids.add(id);
    return [{ id, platz: ort.id, groesse: s.groesse as string, ...(FUNKARTEN.includes(s.funk as never) ? { funk: s.funk as INetz['funk'] } : {}), ...(INTERVALL.includes(s.intervall as number) ? { intervall: s.intervall as number } : {}), ...(s.roh === true ? { roh: true } : {}) }];
  });
  const ereignisse = (Array.isArray(f.ereignisse) ? f.ereignisse : []).slice(0, 12).flatMap((x): IEreignis[] => {
    const e = ding(x), art = typeof e.art === 'string' && Object.hasOwn(ARTEN, e.art) ? ARTEN[e.art] : null;
    if (!art || art.bauwerk && art.bauwerk !== bauwerk) return [];
    const neu: IEreignis = { art: e.art as string, tag: zahl(e.tag, 0, tage - 1, 30), dauer: zahl(e.dauer, 0, tage, art.dauer), staerke: zahl(e.staerke, 0.2, 2, 1) };
    if (art.plaetze) neu.platz = eines(e.platz, art.plaetze, art.plaetze[0]);
    if (art.gruppe === 'sensor' || e.art === 'fremd') neu.sensor = Math.round(zahl(e.sensor, 1, 99, sensoren[0]?.id ?? 1));
    return [neu];
  });
  return {
    bauwerk, jahreszeit: eines(f.jahreszeit, Object.keys(JAHRESZEITEN) as Jahreszeit[], S.jahreszeit), tage, saat: Math.round(zahl(f.saat, 0, 1e6, S.saat)), sensoren, ereignisse, abo: typeof f.abo === 'string' ? f.abo.slice(0, 80) : S.abo,
    netz: { funk: eines(n.funk, FUNKARTEN, S.netz.funk), sf: eines(n.sf, [7, 9, 12] as const, S.netz.sf), abstand: zahl(n.abstand, 0.1, 10, S.netz.abstand), intervall: eines(n.intervall, INTERVALL, S.netz.intervall), format: eines(n.format, ['json', 'kompakt'] as const, S.netz.format), qos: eines(n.qos, [0, 1, 2] as const, S.netz.qos), puffer: ja(n.puffer, S.netz.puffer), sicher: ja(n.sicher, S.netz.sicher) },
    deutung: { art: eines(d.art, ['fest', 'zwilling'] as const, S.deutung.art), lernen: Math.round(zahl(d.lernen, 3, 30, S.deutung.lernen)), grenze: zahl(d.grenze, 1.5, 8, S.deutung.grenze), folge: Math.round(zahl(d.folge, 1, 12, S.deutung.folge)), quer: ja(d.quer, S.deutung.quer), stumm: ja(d.stumm, S.deutung.stumm), vorsicht: ja(d.vorsicht, S.deutung.vorsicht) }
  };
}
export const kennung = (s: ISensor, b: Bauart): string => `${GROESSEN[s.groesse].name}, ${PLAETZE[b].find(p => p.id === s.platz)!.name}`;
/** Eindeutig auch bei zwei gleichen Sensoren am selben Ort */
export function rufname(st: IStand, s: ISensor): string {
  const gleich = st.sensoren.filter(x => x.platz === s.platz && x.groesse === s.groesse);
  return kennung(s, st.bauwerk) + (gleich.length > 1 ? ` (${gleich.indexOf(s) + 1})` : '');
}
