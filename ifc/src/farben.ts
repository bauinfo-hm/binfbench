/** Bauteile nach einer Eigenschaft einfärben. Die Farben sind auch bei Farbsehschwäche zu unterscheiden. */
import { mehrzahl } from './begriffe.ts';
import type { Modell } from './lesen.ts';
import type { Farbe, ITeil } from './szene.ts';

export type Farbmodus = '' | 'art' | 'geschoss' | 'material' | 'LoadBearing' | 'IsExternal' | 'FireRating' | 'modell';
export const MODI: [Farbmodus, string][] = [
  ['', 'Farben der Datei'], ['art', 'Bauteilart'], ['geschoss', 'Geschoss'], ['material', 'Material'], ['LoadBearing', 'tragend oder nicht'],
  ['IsExternal', 'außen oder innen'], ['FireRating', 'Feuerwiderstand'], ['modell', 'Modell']
];
export const FARBEN = ['#0072b2', '#e69f00', '#009e73', '#cc79a7', '#56b4e9', '#d55e00', '#f0e442', '#8d6ab8', '#8a5a2b', '#9bbf30', '#4d4dcc'];
const LEER = '#a3a3ab';
/** Was von einer Prüfung nicht betroffen ist */
export const GRAU = '#c4c4cb';
const OHNE = 'keine Angabe';
export const farbe = (hex: string): Farbe => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).concat(1) as Farbe;

const gemerkt = new WeakMap<Modell, Map<string, string>>();
function gruppe(t: ITeil, modus: Farbmodus): string {
  switch (modus) {
    case 'art': return mehrzahl(t.klasse);
    case 'modell': return t.modell.name;
    case 'geschoss': return t.modell.geschoss(t.id) || 'ohne Geschoss';
  }
  const m = gemerkt.get(t.modell) ?? new Map<string, string>(), s = `${modus} ${t.id}`;
  gemerkt.set(t.modell, m);
  let g = m.get(s);
  if (g === undefined) {
    const w = modus === 'material' ? t.modell.material(t.id) : t.modell.wert(t.id, modus);
    m.set(s, (g = w === true ? 'Ja' : w === false ? 'Nein' : w === undefined || w === null || w === '' ? OHNE : String(w)));
  }
  return g;
}

export interface ILegende {
  name: string;
  farbe: string;
  teile: ITeil[];
}
export function legende(teile: ITeil[], modus: Farbmodus): ILegende[] {
  const je = new Map<string, ITeil[]>();
  for (const t of teile) {
    const g = gruppe(t, modus);
    je.get(g)?.push(t) ?? je.set(g, [t]);
  }
  const ohne = je.get(OHNE);
  je.delete(OHNE);
  const fest: Record<string, string> = { Ja: FARBEN[0], Nein: FARBEN[1] };
  const folge = [...je].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
  const rest = folge.splice(FARBEN.length).flatMap(([, t]) => t);
  return [
    ...folge.map(([name, t], i) => ({ name, farbe: fest[name] ?? FARBEN[i], teile: t })),
    ...(rest.length ? [{ name: 'Übrige', farbe: '#6b6b73', teile: rest }] : []), ...(ohne ? [{ name: OHNE, farbe: LEER, teile: ohne }] : [])
  ];
}

export const geprueft = (gut: ITeil[], schlecht: ITeil[]): ILegende[] => [{ name: 'erfüllt', farbe: '#0072b2', teile: gut }, { name: 'nicht erfüllt', farbe: '#d55e00', teile: schlecht }];
