/**
 * Was gerade zu sehen ist, als kleiner Text: für „Folgen“ in der Live-Runde, für das Beamerfenster und für „Weiterarbeiten“.
 * Die Modelle selbst sind nicht dabei, nur ihre Prüfsummen.
 */
import { deflateSync, inflateSync } from 'fflate';

import type { Farbmodus } from './farben.ts';
import type { Modell, Punkt } from './lesen.ts';
import type { Blick, ISchnitt, ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

interface IModellstand {
  n: string;
  s: string;
  g: number;
  /** Adresse, wenn das Modell aus dem Netz kam. Mit Fragezeichen könnte ein Zugang darin stehen, dann bleibt sie hier. */
  u?: string;
  /** eingeschaltet */
  o: 0 | 1;
  /** Anzahl der Bauteile, dann gilt v */
  t: number;
  /** Was verborgen ist, ein Bit je Bauteil */
  v: string;
  /** Ergebnis einer Prüfung: je Gruppe aus g, welche Bauteile dazugehören */
  p?: string[];
}
export interface IStand {
  ifc: 1;
  m: IModellstand[];
  k: Blick;
  /** Seitenverhältnis der Ansicht */
  b: number;
  w: [modell: number, id: number][];
  s: ISchnitt | null;
  f: Farbmodus;
  /** Titel und Gruppen eines eingefärbten Ergebnisses */
  e?: string;
  g?: [name: string, farbe: string][];
  z: [Punkt, Punkt] | null;
  /** Alles außer der Auswahl durchsichtig */
  d: 0 | 1;
  /** Anmerkung, die vorn gerade gezeigt wird */
  a?: { titel: string; text: string };
}

export const GRUPPEN = 14;
export const bits = (teile: ITeil[], ja: (t: ITeil) => boolean): string => {
  const b = new Uint8Array(Math.ceil(teile.length / 8));
  teile.forEach((t, i) => ja(t) && (b[i >> 3] |= 1 << (i & 7)));
  return b.some(Boolean) ? btoa(String.fromCharCode(...deflateSync(b))) : '';
};
/** Der Text kommt in der Live-Runde von außen. Mehr als diese Größe packt ihn niemand aus. */
const ausBits = (text: string, teile: ITeil[]): ITeil[] => {
  if (!text) {
    return [];
  }
  const b = inflateSync(Uint8Array.from(atob(text), c => c.charCodeAt(0)), { out: new Uint8Array(Math.ceil(teile.length / 8)) });
  return teile.filter((_, i) => b[i >> 3] & (1 << (i & 7)));
};

export function standVon(u: Umgebung, anmerkung?: IStand['a']): IStand {
  const { szene, modelle, ergebnis } = u;
  const gruppen = ergebnis?.gruppen.slice(0, GRUPPEN).map(g => ({ ...g, teile: new Set(g.teile) }));
  return {
    ifc: 1,
    m: modelle.map(m => {
      const teile = szene.von(m);
      return {
        n: m.name.slice(0, 120), s: m.summe, g: m.datei.size, ...(m.quelle && !m.quelle.includes('?') ? { u: m.quelle } : {}), o: m.an ? 1 : 0, t: teile.length, v: bits(teile, t => szene.verborgen.has(t)),
        ...(ergebnis ? { p: gruppen!.map(g => bits(teile, t => g.teile.has(t))) } : {})
      };
    }),
    k: szene.blick, b: Math.round(szene.seitenverhaeltnis * 100) / 100, w: szene.auswahl.slice(0, 200).map(t => [modelle.indexOf(t.modell), t.id]), s: szene.schnitt, f: u.farbmodus, ...(ergebnis ? { e: ergebnis.titel.slice(0, 200), g: gruppen!.map(g => [g.name.slice(0, 80), g.farbe] as [string, string]) } : {}), z: szene.messung, d: szene.durchsicht ? 1 : 0, ...(anmerkung ? { a: anmerkung } : {})
  };
}

/** Nur gesicherte Adressen und diese Seite selbst, etwa das Beispielhaus */
const erlaubt = (a: unknown): boolean => typeof a === 'string' && (a.startsWith('https://') || a.startsWith(`${location.origin}/`));
const zahlen = (x: unknown, n: number): boolean => Array.isArray(x) && x.length === n && x.every(Number.isFinite);
/** Prüft einen Stand, der von außen kommt. null heißt: nicht von hier, etwa Code aus der Programmierumgebung. */
export function standLesen(text: unknown): IStand | null {
  let s: IStand;
  try {
    s = typeof text === 'string' ? JSON.parse(text) : text;
  } catch {
    return null;
  }
  const art = (x: unknown, a: string) => typeof x === a;
  const gut = s?.ifc === 1 && Array.isArray(s.m) && s.m.every(m => art(m?.n, 'string') && /^[0-9a-f]{16}$/.test(m.s) && art(m.g, 'number') && Number.isInteger(m.t) && art(m.v, 'string') && (m.u === undefined || erlaubt(m.u))
    && (m.p === undefined || (Array.isArray(m.p) && m.p.length <= GRUPPEN && m.p.every(x => art(x, 'string'))))) && zahlen(s.k, 6) && s.b > 0
    && Array.isArray(s.w) && s.w.every(w => zahlen(w, 2)) && (s.s === null || (['hoehe', 'laengs', 'quer'].includes(s.s?.achse) && Number.isFinite(s.s.lage)))
    && (s.e === undefined || (art(s.e, 'string') && Array.isArray(s.g) && s.g.length <= GRUPPEN && s.g.every(g => art(g?.[0], 'string') && /^#[0-9a-f]{6}$/.test(g[1]))))
    && art(s.f, 'string') && (s.z === null || (Array.isArray(s.z) && s.z.length === 2 && s.z.every(p => zahlen(p, 3)))) && (s.a === undefined || (art(s.a?.titel, 'string') && art(s.a.text, 'string')));
  return gut ? s : null;
}

/** Welche Modelle fehlen hier noch? */
export const fehlende = (u: Umgebung, s: IStand): IModellstand[] => s.m.filter(m => m.o && !u.modelle.some(x => x.summe === m.s));

/** Stellt die Ansicht her. Modelle, die nur hier offen sind, treten zurück. Was fehlt, bleibt einfach weg. */
export function anwenden(u: Umgebung, s: IStand, weich: boolean | number = true, alt?: IStand): void {
  const { szene } = u;
  // Ein schmaleres Fenster geht etwas zurück, damit links und rechts nichts fehlt.
  const zurueck = Math.min(3, Math.max(1, s.b / szene.seitenverhaeltnis)), k = s.k.map((x, i) => (i < 3 ? s.k[i + 3] + (x - s.k[i + 3]) * zurueck : x)) as Blick;
  const blicken = () => (szene.unterwegs || szene.blick.some((x, i) => Math.abs(x - k[i]) > 0.002)) && szene.blicken(k, weich, true);
  // Meist bewegt sich vorn nur die Kamera. Dann bleibt alles andere, wie es ist.
  if (alt && JSON.stringify({ ...alt, k: 0 }) === JSON.stringify({ ...s, k: 0 })) {
    return void blicken();
  }
  const hier: (Modell | undefined)[] = s.m.map(m => u.modelle.find(x => x.summe === m.s));
  const vorher = u.modelle.map(m => m.an).join();
  u.modelle.forEach(m => (m.an = !!s.m[hier.indexOf(m)]?.o));
  szene.verborgen.clear();
  const gruppen = (s.g ?? []).map(([name, farbe]) => ({ name, farbe, teile: [] as ITeil[] }));
  hier.forEach((m, i) => {
    const teile = m ? szene.von(m) : [], { v, t, p } = s.m[i];
    // Andere Anzahl: Dort läuft eine andere Fassung dieser Seite, dann passen die Bits nicht.
    if (m && teile.length === t) {
      ausBits(v, teile).forEach(x => szene.verborgen.add(x));
      p?.forEach((x, j) => gruppen[j] && (gruppen[j].teile = gruppen[j].teile.concat(ausBits(x, teile))));
    }
  });
  szene.sichtbarkeit();
  if (s.e !== undefined) {
    u.ergebnisFaerben({ titel: s.e, gruppen });
  } else if (u.farbmodus !== s.f || u.ergebnis || vorher !== u.modelle.map(m => m.an).join()) {
    u.einfaerben(s.f);
  }
  u.objekt = null;
  szene.waehlen(s.w.map(([i, id]) => hier[i] && szene.teil(hier[i], id)).filter(t => !!t));
  szene.schneiden(s.s);
  szene.messen(s.z);
  szene.durchsehen(!!s.d);
  blicken();
  u.melde('sicht', 'auswahl', ...(vorher !== u.modelle.map(m => m.an).join() ? ['modelle' as const] : []));
}
