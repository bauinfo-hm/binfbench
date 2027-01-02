/** Der Weg vom Sensor zum Zwilling: Funk, Batterie, echte MQTT-Pakete und was unterwegs verloren geht */
import { ARTEN, GROESSEN, JE_TAG, Welt, glocke, platz, wirkung, wuerfel, zeitpunkt } from './welt.ts';
import type { INetz, ISensor, IStand } from './stand.ts';

export interface IFunk { name: string; kurz: string; pfad: string; watt: number; /** Sekunden, die der Funk je Nachricht an ist, LoRaWAN rechnet genau */ wach: number; hoechstens: number }
export const FUNK: Record<INetz['funk'], IFunk> = {
  kabel: { name: 'Kabel', kurz: 'Sicher und schnell, Strom kommt mit. Aber jemand muss es verlegen.', pfad: 'M7 4v6M12 4v6M5 10h9v3a4.500 4.500 0 0 1-9 0zM9.500 17.500V21H20v-9', watt: 0, wach: 0, hoechstens: 1e9 },
  wlan: { name: 'WLAN', kurz: 'Viel Platz für Daten, reicht nur einige Dutzend Meter und frisst Strom.', pfad: 'M3 9a13 13 0 0 1 18 0M6 12.500a8.500 8.500 0 0 1 12 0M9 16a4 4 0 0 1 6 0M12 19.500v.01', watt: 0.5, wach: 1.6, hoechstens: 1e9 },
  lora: { name: 'LoRaWAN', kurz: 'Reicht kilometerweit und spart Strom. Dafür passen nur winzige Nachrichten hinein.', pfad: 'M12 21V10M9 21h6M8.500 12.500a5 5 0 1 1 7 0M5.500 15.500a9 9 0 1 1 13 0', watt: 0.13, wach: 0, hoechstens: 0 },
  mobil: { name: 'Mobilfunk', kurz: 'NB-IoT: geht fast überall ohne eigenes Gateway, kostet Gebühr und Strom.', pfad: 'M5 20v-4M10 20v-8M15 20V8M20 20V4', watt: 0.5, wach: 5, hoechstens: 1600 }
};
export const INTERVALLE: Record<string, string> = { 10: '10 Min.', 60: '1 Std.', 360: '6 Std.', 1440: '1 Tag' };

/* ---------- LoRaWAN, EU868, 125 kHz ---------- */
const RAHMEN = 13; // Byte, die LoRaWAN selbst braucht
export const LORA_HOECHSTENS: Record<number, number> = { 7: 222, 9: 115, 12: 51 };
const EMPFINDLICH: Record<number, number> = { 7: -123, 9: -129, 12: -137 };
/** Sendezeit in Sekunden nach der Formel des Herstellers Semtech */
export function sendezeit(sf: number, nutz: number): number {
  const symbol = 2 ** sf / 125000, sparsam = sf >= 11 ? 1 : 0;
  return symbol * (12.25 + 8 + Math.max(0, Math.ceil((8 * (nutz + RAHMEN) - 4 * sf + 28 + 16) / (4 * (sf - 2 * sparsam))) * 5));
}
/** Wie viel vom Signal übrig ist, in dB. Ausbreitung nach Messungen in Oulu (Petäjäjärvi u. a. 2015), dazu Wände. */
export const reserve = (sf: number, km: number, daempfung: number): number => 14 - (128.95 + 23.2 * Math.log10(Math.max(0.05, km))) - daempfung - EMPFINDLICH[sf];
const kippt = (reserve: number, weite: number): number => 1 / (1 + Math.exp(reserve / weite));

/** Was für diesen Sensor gilt: eigene Einstellung vor gemeinsamer */
export const fuer = (n: INetz, s: ISensor): INetz => ({ ...n, ...Object.fromEntries(Object.entries({ funk: s.funk, intervall: s.intervall }).filter(([, v]) => v)) });
export const hatRohdaten = (s: ISensor): boolean => s.groesse === 'frequenz' && !!s.roh;
/** Zehn Minuten Schwingung: 100 Werte je Sekunde, zwei Byte je Wert */
const ROH = 100 * 600 * 2;

export const thema = (st: Pick<IStand, 'bauwerk'>, s: ISensor): string => `${st.bauwerk}/${s.platz}/${s.groesse}/${s.id}`;
/** Passt ein Abonnement auf ein Thema? + steht für genau eine Ebene, # für alles ab hier. */
export function passt(filter: string, t: string): boolean {
  const f = filter.split('/'), e = t.split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return i === f.length - 1;
    if (i >= e.length || f[i] !== '+' && f[i] !== e[i]) return false;
  }
  return f.length === e.length;
}
const bytes = (t: string): Uint8Array => new TextEncoder().encode(t);
export function nutzdaten(st: IStand, s: ISensor, i: number, wert: number, format: INetz['format']): { text: string; daten: Uint8Array } {
  const g = GROESSEN[s.groesse];
  if (format === 'json') { const text = JSON.stringify({ zeit: `${zeitpunkt(st.jahreszeit, i).toISOString().slice(0, 16)}Z`, wert: +wert.toFixed(g.stellen), einheit: g.einheit }); return { text, daten: bytes(text) }; }
  const ganz = Math.round(wert * 10 ** g.stellen), d = new Uint8Array(4);
  new DataView(d.buffer).setInt32(0, ganz);
  return { text: `${ganz}`, daten: d };
}
/** Ein MQTT-Paket PUBLISH, Byte für Byte nach dem Standard (Version 3.1.1) */
export function mqtt(t: string, daten: Uint8Array, qos: number, nr = 1): Uint8Array {
  const name = bytes(t), rest = 2 + name.length + (qos ? 2 : 0) + daten.length, kopf = [0x30 | qos << 1];
  for (let l = rest; ;) { const b = l % 128; l = Math.floor(l / 128); kopf.push(l ? b | 128 : b); if (!l) break; }
  return Uint8Array.from([...kopf, name.length >> 8, name.length & 255, ...name, ...(qos ? [nr >> 8 & 255, nr & 255] : []), ...daten]);
}

export interface ILeitung { verlust: number; passt: boolean; nutz: number; grenze: number; zeit: number; anteil: number; jahre: number; reserve: number; paket: number }
const BATTERIE = 9 * 3600; // Joule, etwa zwei AA-Lithiumzellen
export function leitung(st: IStand, s: ISensor): ILeitung {
  const n = fuer(st.netz, s), f = FUNK[n.funk], ort = platz(st.bauwerk, s.platz), roh = hatRohdaten(s);
  const nutz = roh ? ROH : nutzdaten(st, s, 0, GROESSEN[s.groesse].stellen ? 12.345 : 123, n.format).daten.length, grenze = n.funk === 'lora' ? LORA_HOECHSTENS[n.sf] : f.hoechstens;
  const zeit = n.funk === 'lora' ? sendezeit(n.sf, Math.min(nutz, grenze)) : f.wach, r = n.funk === 'lora' ? reserve(n.sf, n.abstand, ort.daempfung) : n.funk === 'wlan' ? 55 - ort.meter - ort.daempfung : 99;
  const verlust = n.funk === 'lora' ? kippt(r - 2, 1.2) : n.funk === 'wlan' ? Math.max(0.01, kippt(r, 4)) : n.funk === 'mobil' ? 0.01 : 0;
  // Empfangen und Aufwachen kosten auch etwas, Schlafen ganz wenig. Nachfragen und Wiederholen mit Puffer: ein Drittel mehr.
  const jeTag = 1440 / n.intervall, joule = jeTag * (f.watt * zeit + 0.02 + (roh ? 30 : s.groesse === 'frequenz' ? 1.5 : 0)) * (n.puffer ? 1.3 : 1) + 1.8;
  const paket = mqtt(thema(st, s), nutzdaten(st, s, 0, 12.345, n.funk === 'lora' ? 'json' : n.format).daten, n.qos).length;
  return { verlust, passt: nutz <= grenze, nutz, grenze, zeit, anteil: zeit / (n.intervall * 60), jahre: n.funk === 'kabel' ? Infinity : Math.min(10, BATTERIE / joule / 365), reserve: r, paket: roh ? ROH + paket : paket };
}
/** Kaufen, einbauen und fünf Jahre betreiben. Runde Beispielpreise. */
export function kosten(st: IStand): number {
  let k = 0;
  const arten = new Set<string>(), fahrt = st.bauwerk === 'bruecke' ? 350 : 60;
  for (const s of st.sensoren) {
    const n = fuer(st.netz, s), l = leitung(st, s);
    arten.add(n.funk);
    k += GROESSEN[s.groesse].preis + (n.funk === 'kabel' ? 20 * platz(st.bauwerk, s.platz).meter : n.funk === 'mobil' ? 60 + 60 : 40) + Math.floor(5 / l.jahre) * fahrt;
  }
  return Math.round(k + (arten.has('lora') ? 450 : 0) + (arten.has('wlan') ? 200 : 0) + (arten.has('kabel') ? 300 : 0));
}

export type Ausgang = 'da' | 'spaeter' | 'funk' | 'netz' | 'ausfall' | 'gross' | 'fremd' | 'abgewiesen';
export const AUSGANG: Record<Ausgang, string> = { da: 'angekommen', spaeter: 'nachgeliefert', funk: 'im Funk verloren', netz: 'vor dem Broker verloren', ausfall: 'verloren, Gateway aus', gross: 'zu groß für den Funk', fremd: 'gefälscht', abgewiesen: 'abgewiesen' };
export interface INachricht { i: number; an: number; wert: number; aus: Ausgang; fremd?: boolean }
export const kam = (m: INachricht): boolean => m.aus === 'da' || m.aus === 'spaeter' || m.aus === 'fremd';

/** Alle Nachrichten eines Sensors über die ganze Zeit */
export function senden(st: IStand, s: ISensor, welt: Welt): INachricht[] {
  const n = fuer(st.netz, s), l = leitung(st, s), g = GROESSEN[s.groesse], wahr = welt.reihe(s.platz, s.groesse), w = wuerfel(st.saat, `mess${s.id}`), weg = wuerfel(st.saat, `weg${s.id}`), schritt = n.intervall / 10, gut: INachricht[] = [];
  const eigene = st.ereignisse.filter(e => ARTEN[e.art].gruppe === 'sensor' && e.sensor === s.id), ausfall = st.ereignisse.filter(e => e.art === 'gateway'), fremde = st.ereignisse.filter(e => e.art === 'fremd' && e.sensor === s.id);
  let fest: number | null = null;
  for (let i = s.id * 7 % Math.min(6, schritt); i < welt.n; i += schritt) {
    let v = wahr[i] + g.rauschen * glocke(w), tot = false;
    const z = w();
    for (const e of eigene) {
      if (!wirkung(e, i)) continue;
      if (e.art === 'haengt') v = fest ??= v;
      if (e.art === 'drift') v += g.spanne * 0.05 * e.staerke * (i / JE_TAG - e.tag);
      if (e.art === 'wackelt' && z < 0.14) v += g.spanne * 2.500 * e.staerke * (z < 0.07 ? 1 : -1);
      if (e.art === 'leer') tot = true;
    }
    const x1 = weg(), x2 = weg();
    if (!tot) {
      v = +v.toFixed(g.stellen);
      if (g.schalter) v = v > 0.5 ? 1 : 0;
      const aus = ausfall.find(e => wirkung(e, i));
      let m: INachricht = { i, an: i, wert: v, aus: 'da' };
      if (!l.passt) m.aus = 'gross';
      else if (aus && n.funk !== 'mobil') m = n.puffer ? { ...m, an: Math.min(welt.n - 1, Math.ceil((aus.tag + aus.dauer) * JE_TAG)), aus: 'spaeter' } : { ...m, aus: 'ausfall' };
      // Der Puffer versucht es dreimal
      else if (x1 < (n.puffer ? l.verlust ** 3 : l.verlust)) m.aus = 'funk';
      else if (!n.qos && x2 < 0.03) m.aus = 'netz';
      gut.push(m);
    }
    if (fremde.some(e => wirkung(e, i))) gut.push({ i, an: i, wert: +(wahr[i] + g.spanne * 0.9 + g.rauschen * z).toFixed(g.stellen), aus: n.sicher ? 'abgewiesen' : 'fremd', fremd: true });
  }
  return gut;
}
