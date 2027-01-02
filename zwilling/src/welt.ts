/**
 * Die nachgebaute Wirklichkeit: Wetter, Brücke, Haus und was darin passiert. Rechnet nur, kennt weder Sensoren noch Oberfläche.
 * Alles ist stark vereinfacht. Die Größenordnungen sind plausibel, für eine Bemessung taugt es nicht.
 */
export const JE_TAG = 144; // ein Wert alle zehn Minuten
export type Bauart = 'bruecke' | 'haus';
export type Jahreszeit = 'winter' | 'fruehling' | 'sommer' | 'herbst';
export const JAHRESZEITEN: Record<Jahreszeit, { name: string; tag: number }> = { winter: { name: 'Winter', tag: 10 }, fruehling: { name: 'Frühling', tag: 90 }, sommer: { name: 'Sommer', tag: 180 }, herbst: { name: 'Herbst', tag: 275 } };
export interface IEreignis { art: string; tag: number; dauer: number; platz?: string; sensor?: number; staerke: number }

export interface IGroesse {
  name: string; einheit: string; stellen: number;
  /** Streuung einer einzelnen Messung */
  rauschen: number;
  preis: number;
  /** Was der Sensor dafür tut, ein Satz */
  misst: string;
  pfad: string;
  /** Wovon der Zwilling lernen darf, dass es den Wert verändert */
  gefuehl: 'temperatur' | 'frost' | 'stunde' | 'gewohnheit' | 'umgebung';
  /** Größen, die sich mitbewegen müssten, wenn am Bauwerk wirklich etwas ist */
  partner: string[];
  /** Kleinste Spanne der Achse, damit Rauschen nicht wie ein Ausschlag aussieht */
  spanne: number;
  /** Schaltet nur zwischen zwei Zuständen */
  schalter?: boolean;
}
const g = (name: string, einheit: string, stellen: number, rauschen: number, preis: number, misst: string, pfad: string, gefuehl: IGroesse['gefuehl'], partner: string[], spanne: number, schalter = false): IGroesse => ({ name, einheit, stellen, rauschen, preis, misst, pfad, gefuehl, partner, spanne, schalter });
export const GROESSEN: Record<string, IGroesse> = {
  temperatur: g('Temperatur', '°C', 1, 0.15, 60, 'Wie warm es dort ist. Fast alles am Bauwerk hängt davon ab.', 'M12 4a2 2 0 0 1 2 2v8a4 4 0 1 1-4 0V6a2 2 0 0 1 2-2zM12 9v8', 'umgebung', ['temperatur', 'heizung', 'fenster'], 10),
  weg: g('Lagerweg', 'mm', 1, 0.25, 350, 'Wie weit sich das Ende der Brücke auf dem Lager verschiebt.', 'M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3M12 5v14', 'temperatur', ['dehnung', 'neigung'], 10),
  dehnung: g('Dehnung', 'µm/m', 0, 3, 280, 'Wie stark der Beton gezogen oder gedrückt wird.', 'M3 12h4l2-5 3 10 3-10 2 5h4', 'temperatur', ['riss', 'frequenz', 'weg'], 40),
  riss: g('Rissbreite', 'mm', 3, 0.004, 320, 'Wie weit ein vorhandener Riss offen ist.', 'M13 3l-4 6 4 3-5 9M17 7v10M15 9l2-2 2 2M15 15l2 2 2-2', 'temperatur', ['dehnung', 'frequenz'], 0.08),
  frequenz: g('Eigenfrequenz', 'Hz', 3, 0.008, 900, 'Wie schnell die Brücke von selbst schwingt. Wird sie weicher, schwingt sie langsamer.', 'M3 12c2-8 4-8 6 0s4 8 6 0 4-8 6 0', 'frost', ['riss', 'dehnung', 'neigung'], 0.2),
  neigung: g('Neigung', 'mm/m', 2, 0.03, 240, 'Ob ein Pfeiler oder Widerlager schief wird.', 'M4 20h16M6 20L16 5M6 12a8 8 0 0 1 5 1.500', 'temperatur', ['neigung', 'frequenz', 'weg', 'dehnung'], 0.6),
  pegel: g('Wasserstand', 'm', 2, 0.02, 420, 'Wie hoch der Fluss am Pfeiler steht.', 'M3 9c3-3 6 3 9 0s6 3 9 0M3 16c3-3 6 3 9 0s6 3 9 0', 'umgebung', [], 2),
  feuchte: g('Luftfeuchte', '%', 0, 0.8, 50, 'Wie feucht die Luft im Raum ist.', 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z', 'stunde', ['wand', 'fenster', 'temperatur'], 30),
  co2: g('CO₂', 'ppm', 0, 15, 90, 'Wie verbraucht die Luft ist. Steigt, wenn Menschen im Raum sind.', 'M5 15a4 4 0 0 1 1-7.900A6 6 0 0 1 17.500 9 3.500 3.500 0 0 1 17 16H6M9 20h6', 'gewohnheit', ['fenster'], 800),
  fenster: g('Fensterkontakt', '', 0, 0, 35, 'Ob das Fenster offen (1) oder zu (0) ist.', 'M5 4h14v16H5zM12 4v16M5 12h14', 'gewohnheit', ['temperatur', 'co2', 'heizung'], 1, true),
  wasser: g('Wasserverbrauch', 'l/h', 0, 0.6, 180, 'Wie viel Wasser gerade durch die Hauptleitung fließt.', 'M5 8h9a4 4 0 0 1 4 4v1M8 8V5M5 5h6M18 16c1 1.500 1.500 2.200 1.500 3a1.500 1.500 0 0 1-3 0c0-.8.5-1.500 1.500-3z', 'gewohnheit', ['wand'], 60),
  heizung: g('Heizleistung', 'kW', 1, 0.08, 220, 'Wie viel Wärme die Heizung gerade liefert.', 'M6 7v11M10 7v11M14 7v11M18 7v11M4 9h16M4 16h16', 'stunde', ['temperatur', 'fenster'], 3),
  wand: g('Wandfeuchte', '%', 1, 0.06, 130, 'Wie viel Wasser in der Kellerwand steckt.', 'M4 5h16v14H4zM4 10h16M4 14.500h16M10 5v5M15 10v4.500M8 14.500V19', 'temperatur', ['feuchte', 'wasser'], 1.5)
};

export interface IPlatz { id: string; name: string; groessen: string[]; ort: [number, number, number]; /** Meter Kabel bis zum Schaltschrank */ meter: number; /** zusätzliche Dämpfung auf dem Funkweg in dB, etwa durch Kellerwände */ daempfung: number }
const p = (id: string, name: string, groessen: string[], ort: [number, number, number], meter: number, daempfung = 0): IPlatz => ({ id, name, groessen, ort, meter, daempfung });
export const PLAETZE: Record<Bauart, IPlatz[]> = {
  bruecke: [
    p('west', 'Widerlager West', ['neigung'], [-50, -4.6, 8.2], 8),
    p('feld1', 'Feld 1', ['temperatur', 'dehnung', 'riss', 'frequenz'], [-35, -3.2, 9.3], 24),
    p('pfeiler1', 'Pfeiler 1', ['neigung', 'pegel'], [-20, -3.8, 5], 42),
    p('feld2', 'Feld 2', ['temperatur', 'dehnung', 'riss', 'frequenz'], [0, -3.2, 9.3], 62),
    p('pfeiler2', 'Pfeiler 2', ['neigung', 'pegel'], [20, -3.8, 5], 84),
    p('feld3', 'Feld 3', ['temperatur', 'dehnung', 'riss', 'frequenz'], [35, -3.2, 9.3], 94),
    p('ost', 'Lager Ost', ['weg', 'neigung'], [49.5, -4.6, 8.6], 108)
  ],
  haus: [
    p('aussen', 'Außenwand', ['temperatur', 'feuchte'], [-5.3, -2.5, 4], 12, 0),
    p('wohnen', 'Wohnzimmer', ['temperatur', 'feuchte', 'co2', 'fenster'], [-2.4, -1, 1.4], 8, 5),
    p('bad', 'Bad', ['temperatur', 'feuchte', 'fenster'], [2.6, -1, 1.4], 10, 5),
    p('schlafen', 'Schlafzimmer', ['temperatur', 'feuchte', 'co2', 'fenster'], [0, -1, 4.3], 14, 5),
    p('keller', 'Keller', ['temperatur', 'feuchte', 'wand'], [-2.4, -1, -1.5], 6, 16),
    p('technik', 'Technikraum', ['wasser', 'heizung'], [2.6, -1, -1.5], 2, 16)
  ]
};
export const platz = (b: Bauart, id: string): IPlatz => PLAETZE[b].find(x => x.id === id) ?? PLAETZE[b][0];

export type Gruppe = 'wetter' | 'schaden' | 'sensor' | 'netz';
export interface IArt { name: string; bauwerk?: Bauart; gruppe: Gruppe; dauer: number; plaetze?: string[]; /** Tage bis zur vollen Wirkung */ anlauf: number; /** Was man sieht, wenn man zum richtigen Zeitpunkt am Ort steht */ vorort?: string }
const a = (name: string, gruppe: Gruppe, dauer: number, anlauf = 0, rest: Partial<IArt> = {}): IArt => ({ name, gruppe, dauer, anlauf, ...rest });
const FELDER = ['feld1', 'feld2', 'feld3'], RAEUME = ['wohnen', 'bad', 'schlafen'];
export const ARTEN: Record<string, IArt> = {
  hitze: a('Hitzewelle', 'wetter', 9, 1.5),
  frost: a('Kälteeinbruch', 'wetter', 9, 1.5),
  hochwasser: a('Hochwasser', 'wetter', 5, 1, { bauwerk: 'bruecke' }),
  schwerlast: a('Schwertransport', 'wetter', 0.02, 0, { bauwerk: 'bruecke' }),
  party: a('Volles Haus', 'wetter', 0.3, 0, { bauwerk: 'haus' }),
  risswaechst: a('Ein Riss wächst', 'schaden', 0, 5, { bauwerk: 'bruecke', plaetze: FELDER, vorort: 'Der Riss ist deutlich länger als auf dem letzten Foto. An seinem Ende ist der Beton frisch gebrochen.' }),
  setzung: a('Der Pfeiler setzt sich', 'schaden', 0, 3, { bauwerk: 'bruecke', plaetze: ['pfeiler1', 'pfeiler2'], vorort: 'Der Fluss hat den Boden am Fundament weggespült. Der Pfeiler steht nicht mehr im Lot.' }),
  lager: a('Das Lager klemmt', 'schaden', 0, 0, { bauwerk: 'bruecke', plaetze: ['ost'], vorort: 'Das Lager ist verrostet und festgefahren. Die Gleitspur ist staubig, hier bewegt sich nichts mehr.' }),
  fenster: a('Fenster bleibt offen', 'schaden', 4, 0, { bauwerk: 'haus', plaetze: RAEUME, vorort: 'Das Fenster steht offen, der Heizkörper darunter ist heiß.' }),
  leck: a('Ein Rohr leckt', 'schaden', 0, 1, { bauwerk: 'haus', plaetze: ['technik'], vorort: 'Alle Hähne sind zu, trotzdem dreht sich die Wasseruhr. Unter dem Rohr steht eine Pfütze.' }),
  wandnass: a('Die Kellerwand wird nass', 'schaden', 0, 8, { bauwerk: 'haus', plaetze: ['keller'], vorort: 'Unten an der Außenwand ist ein dunkler Streifen, der Putz löst sich. Die Abdichtung ist undicht.' }),
  heizungaus: a('Die Heizung fällt aus', 'schaden', 5, 0, { bauwerk: 'haus', plaetze: ['technik'], vorort: 'Die Heizung ist kalt und zeigt eine Störung.' }),
  haengt: a('Der Sensor hängt fest', 'sensor', 0, 0, { vorort: 'Am Bauwerk ist nichts. Der Sensor zeigt aber immer dieselbe Zahl, auch wenn man ihn bewegt.' }),
  drift: a('Der Sensor driftet', 'sensor', 0, 0, { vorort: 'Am Bauwerk ist nichts. Das Messgerät aus dem Koffer zeigt hier einen anderen Wert als der Sensor.' }),
  wackelt: a('Wackelkontakt', 'sensor', 0, 0, { vorort: 'Am Bauwerk ist nichts. Der Stecker am Sensor ist lose.' }),
  leer: a('Die Batterie ist leer', 'sensor', 0, 0, { vorort: 'Am Bauwerk ist nichts. Die Anzeige des Sensors ist dunkel.' }),
  gateway: a('Das Gateway fällt aus', 'netz', 4, 0, { vorort: 'Am Bauwerk ist nichts.' }),
  fremd: a('Jemand schickt falsche Werte', 'netz', 6, 0, { vorort: 'Am Bauwerk ist nichts. Auch der Sensor zeigt richtige Werte.' })
};
export const artenFuer = (b: Bauart, ...gruppen: Gruppe[]): string[] => Object.keys(ARTEN).filter(k => (!ARTEN[k].bauwerk || ARTEN[k].bauwerk === b) && gruppen.includes(ARTEN[k].gruppe));

/** Zufall, der bei gleicher Saat immer gleich ausfällt */
export function wuerfel(saat: number, wofuer = ''): () => number {
  let s = saat * 2654435761 >>> 0;
  for (let i = 0; i < wofuer.length; i++) s = Math.imul(s ^ wofuer.charCodeAt(i), 16777619) >>> 0;
  return () => { s = s + 0x6d2b79f5 >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const glocke = (w: () => number): number => Math.sqrt(-2 * Math.log(1 - w())) * Math.cos(2 * Math.PI * w());

/** Wie weit ein Ereignis zum Zeitpunkt i ausgeprägt ist, 0 bis staerke */
export function wirkung(e: IEreignis, i: number): number {
  const t = i / JE_TAG - e.tag, art = ARTEN[e.art];
  if (t < 0 || e.dauer && t >= e.dauer) return 0;
  const hin = art.anlauf ? Math.min(1, (t + 0.007) / art.anlauf) : 1, weg = e.dauer && art.gruppe === 'wetter' && art.anlauf ? Math.min(1, (e.dauer - t) / art.anlauf) : 1;
  return Math.min(hin, weg) * e.staerke;
}

export class Welt {
  readonly n: number;
  readonly luft: Float32Array;
  readonly sonne: Float32Array;
  private beton: Float32Array;
  private schief: Float32Array;
  private reihen = new Map<string, Float32Array>();
  readonly bauwerk: Bauart; readonly saat: number; readonly ereignisse: IEreignis[];
  constructor(bauwerk: Bauart, jahreszeit: Jahreszeit, tage: number, saat: number, ereignisse: IEreignis[]) {
    this.bauwerk = bauwerk; this.saat = saat; this.ereignisse = ereignisse;
    const n = this.n = tage * JE_TAG, w = wuerfel(saat, 'wetter'), start = JAHRESZEITEN[jahreszeit].tag;
    this.luft = new Float32Array(n); this.sonne = new Float32Array(n); this.beton = new Float32Array(n); this.schief = new Float32Array(n);
    let laune = glocke(w) * 2, ziel = laune, klar = w(), beton = 0, schief = 0;
    for (let i = 0; i < n; i++) {
      const h = i % JE_TAG / 6, tag = start + i / JE_TAG;
      if (i % JE_TAG === 0) { ziel = ziel * 0.72 + glocke(w) * 2.2; klar = Math.min(1, Math.max(0, klar * 0.5 + w() * 0.7)); }
      laune += (ziel - laune) / 60;
      const sommer = 0.5 - 0.5 * Math.cos(2 * Math.PI * (tag - 15) / 365), hoch = 0.4 + 0.6 * sommer;
      const s = Math.max(0, Math.sin((h - 6.5 + 1.5 * sommer) / (11 + 3 * sommer) * Math.PI)) * klar * hoch * +(h > 5 && h < 21);
      const t = -0.5 + 19 * sommer + laune + (1.5 + 4.5 * klar * hoch) * Math.cos(2 * Math.PI * (h - 15) / 24) + this.summe('hitze', i) * 11 - this.summe('frost', i) * 15;
      this.luft[i] = t; this.sonne[i] = s;
      if (!i) beton = t;
      beton += (t + 9 * s - beton) / 72; schief += (s * 9 - schief) / 18;
      this.beton[i] = beton; this.schief[i] = schief;
    }
  }
  private summe(art: string, i: number, wo?: string): number { let s = 0; for (const e of this.ereignisse) if (e.art === art && (!wo || e.platz === wo)) s += wirkung(e, i); return s; }
  hat(art: string): boolean { return this.ereignisse.some(e => e.art === art); }

  /** Der wahre Verlauf einer Größe an einem Ort. Ein Sensor sieht davon nur Stichproben. */
  reihe(ort: string, was: string): Float32Array {
    const k = `${ort}/${was}`;
    let r = this.reihen.get(k);
    if (!r) this.reihen.set(k, r = this.bauwerk === 'bruecke' ? this.bruecke(ort, was) : this.haus(ort, was));
    return r;
  }

  private bruecke(ort: string, was: string): Float32Array {
    const r = new Float32Array(this.n), { beton: B, schief: S } = this, w = wuerfel(this.saat, `${ort}/${was}`);
    const fest = this.ereignisse.find(e => e.art === 'lager'), i0 = fest ? Math.round(fest.tag * JE_TAG) : Infinity, t0 = fest ? B[Math.min(i0, this.n - 1)] : 0;
    const feld = FELDER.indexOf(ort), nachbar = FELDER.filter((_, i) => Math.abs(i - feld) === 1), zahl = ort === 'pfeiler1' ? 1 : ort === 'pfeiler2' ? 2 : 0;
    let wetter = 0;
    for (let i = 0; i < this.n; i++) {
      const T = B[i], tag = i % JE_TAG > 36 && i % JE_TAG < 132 ? 1 : 0.2;
      const zwang = i >= i0 ? T - t0 : 0; // so viel Verschiebung möchte die Brücke, kann aber nicht
      const setz = this.summe('setzung', i), riss = this.summe('risswaechst', i, ort), nah = nachbar.reduce((s, f) => s + this.summe('risswaechst', i, f), 0), last = this.summe('schwerlast', i);
      if (i % 24 === 0) wetter = wetter * 0.92 + glocke(w) * 0.05;
      switch (was) {
        case 'temperatur': r[i] = T + 0.3 * (feld - 1) + 0.25 * S[i]; break;
        case 'weg': r[i] = (i >= i0 ? t0 : T) - 10; break;
        case 'dehnung': r[i] = 20 + 0.5 * (T - 10) + 2 * S[i] + tag * 4 * w() + 42 * riss + 9 * nah + 16 * setz - 7 * zwang + 70 * last; break;
        case 'riss': r[i] = 0.14 - 0.0012 * (T - 10) + 0.002 * S[i] + 0.075 * riss + 0.01 * setz - 0.001 * zwang + 0.03 * last; break;
        case 'frequenz': r[i] = 3.24 - 0.0045 * Math.max(0, T) - 0.03 * Math.min(0, T) - 0.11 * (this.summe('risswaechst', i)) - 0.055 * setz + 0.002 * zwang; break;
        case 'neigung': r[i] = (zahl === 1 || ort === 'west' ? -1 : 1) * 0.015 * (T - 10) + 0.75 * this.summe('setzung', i, ort) + 0.16 * (zahl ? setz - this.summe('setzung', i, ort) : 0) + (zahl === 2 || ort === 'ost' ? 0.05 : 0.02) * zwang; break;
        case 'pegel': r[i] = 1.3 + wetter + 2.7 * this.summe('hochwasser', i); break;
      }
    }
    return r;
  }

  private haus(ort: string, was: string): Float32Array {
    const r = new Float32Array(this.n), w = wuerfel(this.saat, `${ort}/${was}`), L = this.luft;
    const soll = { wohnen: 21, bad: 22.5, schlafen: 18, keller: 13, technik: 15 }[ort] ?? 20;
    let innen = soll, nass = 0, gas = 430, heute = 1;
    for (let i = 0; i < this.n; i++) {
      const h = i % JE_TAG / 6, offen = this.summe('fenster', i, ort), aus = this.summe('heizungaus', i), voll = this.summe('party', i);
      if (i % JE_TAG === 0) heute = 0.85 + 0.3 * w();
      const lueften = RAEUME.includes(ort) && h >= 7 && h < 7.3 ? 1 : 0, auf = Math.min(1, offen + lueften);
      switch (was) {
        case 'temperatur': {
          if (ort === 'aussen') { r[i] = L[i]; break; }
          const sommer = Math.max(0, L[i] - soll) * 0.5, ziel = ort === 'keller' ? 13 + 0.15 * L[i] : aus ? L[i] + 3 : soll + sommer + 0.6 * Math.sin((h - 10) / 12 * Math.PI) + 1.5 * voll * +(ort === 'wohnen');
          innen += (ziel - innen) / (aus ? 300 : 24) + auf * (L[i] - innen) / 18;
          r[i] = innen; break;
        }
        case 'feuchte': {
          if (ort === 'aussen') { r[i] = Math.min(98, 74 - 1.6 * (L[i] - 10)); break; }
          const dusche = ort === 'bad' && (h >= 6.500 && h < 7 || h >= 21 && h < 21.3) ? 30 * heute : 0;
          nass += dusche / 3 - nass / 8 - auf * nass / 3;
          const schwuel = ort === 'keller' ? 1.1 * (L[i] - 10) : 0.5 * (L[i] - 10);
          r[i] = Math.min(97, ({ wohnen: 45, bad: 52, schlafen: 50, keller: 62 }[ort] ?? 50) + schwuel + nass - 8 * offen + 9 * this.summe('wandnass', i) * +(ort === 'keller') + 7 * this.summe('leck', i) * +(ort === 'keller') + 9 * voll * +(ort === 'wohnen')); break;
        }
        case 'co2': {
          const da = ort === 'schlafen' ? +(h < 7 || h >= 22.500) * 11 : (h >= 17.500 && h < 22.500 ? 11 * heute : h >= 7 && h < 8 ? 7 : 0) + 60 * voll;
          gas += da - (gas - 430) / 90 - auf * (gas - 430) / 4;
          r[i] = gas; break;
        }
        case 'fenster': r[i] = auf; break;
        case 'wasser': {
          const grund = h >= 6 && h < 8 ? 45 : h >= 18 && h < 22 ? 28 : h >= 8 && h < 18 ? 7 : 0;
          r[i] = grund * (0.7 + 0.6 * w()) * heute + 14 * this.summe('leck', i) + 40 * voll; break;
        }
        case 'heizung': r[i] = aus ? 0 : Math.max(0, 0.16 * (17 - L[i]) + 0.35 * Math.cos((h - 7) / 12 * Math.PI) * +(L[i] < 15)) + 1.8 * this.summe('fenster', i) * +(L[i] < 17); break;
        case 'wand': r[i] = 3.1 + 0.012 * L[i] + 2.4 * this.summe('wandnass', i) + 1.2 * this.summe('leck', i); break;
      }
    }
    return r;
  }
}
/** Datum und Uhrzeit zum Zeitpunkt i, ohne Zeitzone gerechnet */
export const zeitpunkt = (jahreszeit: Jahreszeit, i: number): Date => new Date(Date.UTC(2027, 0, 1 + JAHRESZEITEN[jahreszeit].tag) + i * 600000);
