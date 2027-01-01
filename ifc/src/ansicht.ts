/**
 * Eine Ansicht, die in Dateien von Lehrenden stehen kann, etwa in einer .lektion. Anders als „stand.ts“ hängt sie nicht an genau dieser Datei:
 * Bauteile stehen mit ihrer GlobalId darin und finden sich nach einem neuen Export wieder. Beschrieben in docs/entwickeln.md.
 */
import { ANFANGS_AUS } from './begriffe.ts';
import { type Farbmodus, MODI } from './farben.ts';
import type { Punkt } from './lesen.ts';
import { anwenden, bits, GRUPPEN, type IStand, standLesen } from './stand.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

export interface IAnsicht {
  /** Fassung dieses Formats */
  ifcAnsicht: 1;
  /** In Metern, in den Koordinaten der IFC-Datei. Ohne Kamera ist das ganze Modell zu sehen. */
  kamera?: { ort: Punkt; ziel: Punkt; /** Breite durch Höhe */ format?: number };
  schnitt?: { achse: 'hoehe' | 'laengs' | 'quer'; lage: number; umgekehrt?: boolean };
  /** Einfärben nach Angaben im Modell */
  farben?: Farbmodus;
  /** Oder mit eigenen Gruppen */
  gruppen?: { titel?: string; liste: { name: string; farbe: string; bauteile: string[] }[] };
  auswahl?: string[];
  /** Nur diese Bauteile sind zu sehen */
  nur?: string[];
  /** Diese Bauteile sind nicht zu sehen. Gilt nur ohne „nur“. */
  verborgen?: string[];
  /** Räume und Öffnungen, die zu sehen sind. Sonst sind sie ausgeblendet. */
  eingeblendet?: string[];
  /** Alles außer der Auswahl durchsichtig */
  durchsicht?: boolean;
  /** Ein Maß zwischen zwei Punkten */
  mass?: [Punkt, Punkt];
}

const kennung = (t: ITeil) => t.modell.guid(t.id);
const kennungen = (teile: Iterable<ITeil>) => [...new Set([...teile].map(kennung))].filter(Boolean);

/** Was gerade zu sehen ist. Was dem Üblichen entspricht, bleibt weg, damit die Datei lesbar bleibt. */
export function ansichtVon(u: Umgebung): IAnsicht {
  const { szene, teile, ergebnis } = u, k = szene.blick, feste = teile.filter(t => !ANFANGS_AUS.has(t.klasse));
  const weg = feste.filter(t => szene.verborgen.has(t)), da = feste.filter(t => !szene.verborgen.has(t)), ein = teile.filter(t => ANFANGS_AUS.has(t.klasse) && !szene.verborgen.has(t));
  return {
    ifcAnsicht: 1, kamera: { ort: k.slice(0, 3) as Punkt, ziel: k.slice(3) as Punkt, format: Math.round(szene.seitenverhaeltnis * 100) / 100 },
    ...(szene.schnitt ? { schnitt: { ...szene.schnitt } } : {}), ...(u.farbmodus ? { farben: u.farbmodus } : {}),
    ...(ergebnis ? { gruppen: { titel: ergebnis.titel, liste: ergebnis.gruppen.slice(0, GRUPPEN).map(g => ({ name: g.name, farbe: g.farbe, bauteile: kennungen(g.teile) })) } } : {}),
    ...(u.auswahl.length ? { auswahl: kennungen(u.auswahl) } : {}), ...(!weg.length ? {} : da.length < weg.length ? { nur: kennungen(da) } : { verborgen: kennungen(weg) }), ...(ein.length ? { eingeblendet: kennungen(ein) } : {}),
    ...(szene.durchsicht ? { durchsicht: true } : {}), ...(szene.messung ? { mass: szene.messung } : {})
  };
}

/**
 * Stellt die Ansicht her. Gibt zurück, wie viele Kennungen es in den Modellen nicht mehr gibt: Nach einem neuen Export sieht die Lehrperson so, ob sie nachbessern muss.
 * Wirft einen Fehler mit deutschem Text, wenn die Angaben nicht stimmen.
 */
export function ansichtZeigen(u: Umgebung, a: IAnsicht, weich = true): { fehlen: number } {
  if (a?.ifcAnsicht !== 1) {
    throw new Error(Number(a?.ifcAnsicht) > 1 ? 'Diese Ansicht stammt aus einer neueren Fassung der IFC-Modell-Umgebung. Lade die Seite neu.' : 'Das ist keine gespeicherte Ansicht.');
  }
  const { teile, szene } = u, je = new Map<string, ITeil[]>(), fehlen = new Set<string>();
  teile.forEach(t => je.get(kennung(t))?.push(t) ?? je.set(kennung(t), [t]));
  const finde = (ids: unknown, feld: string): Set<ITeil> => {
    if (ids !== undefined && (!Array.isArray(ids) || ids.some(x => typeof x !== 'string'))) {
      throw new Error(`In der Ansicht ist „${feld}“ keine Liste von GlobalIds.`);
    }
    return new Set((ids as string[] ?? []).flatMap(g => je.get(g) ?? (fehlen.add(g), [])));
  };
  const nur = a.nur && finde(a.nur, 'nur'), aus = finde(nur ? undefined : a.verborgen, 'verborgen'), ein = finde(a.eingeblendet, 'eingeblendet'), auswahl = finde(a.auswahl, 'auswahl');
  const gruppen = (Array.isArray(a.gruppen?.liste) ? a.gruppen!.liste : []).map(g => ({ name: String(g?.name ?? ''), farbe: String(g?.farbe).toLowerCase(), teile: finde(g?.bauteile, 'bauteile') }));
  const versteckt = (t: ITeil) => (ANFANGS_AUS.has(t.klasse) ? !ein.has(t) && !nur?.has(t) : nur ? !nur.has(t) : aus.has(t));
  if (a.farben && !MODI.some(([m]) => m === a.farben)) {
    throw new Error(`Einfärben nach „${a.farben}“ gibt es nicht.`);
  }
  const s: IStand | null = standLesen(JSON.stringify({
    ifc: 1, m: u.modelle.map(m => {
      const t = szene.von(m);
      return { n: m.name, s: m.summe, g: m.datei.size, o: m.an ? 1 : 0, t: t.length, v: bits(t, versteckt), ...(gruppen.length ? { p: gruppen.map(g => bits(t, x => g.teile.has(x))) } : {}) };
    }),
    k: a.kamera ? [...(a.kamera.ort ?? []), ...(a.kamera.ziel ?? [])] : szene.blick, b: a.kamera?.format ?? szene.seitenverhaeltnis, w: [...auswahl].map(t => [u.modelle.indexOf(t.modell), t.id]),
    s: a.schnitt ? { achse: a.schnitt.achse, lage: a.schnitt.lage, umgekehrt: !!a.schnitt.umgekehrt } : null, f: gruppen.length ? '' : a.farben ?? '', ...(gruppen.length ? { e: String(a.gruppen!.titel ?? ''), g: gruppen.map(g => [g.name, g.farbe]) } : {}),
    z: a.mass ?? null, d: a.durchsicht ? 1 : 0
  }));
  if (!s) {
    throw new Error(`Die Ansicht ist unvollständig. Kamera, Schnitt und Maß brauchen Zahlen in Metern, Farben die Form #0072b2, und mehr als ${GRUPPEN} Gruppen gehen nicht.`);
  }
  anwenden(u, s, weich);
  a.kamera || szene.ganz(weich);
  return { fehlen: fehlen.size };
}
