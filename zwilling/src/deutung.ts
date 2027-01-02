/** Der Zwilling: lernt, was normal ist, vergleicht, meldet und ordnet ein. Und der Prüfstand, der misst, wie gut das klappt. */
import { kam, kosten, leitung, passt, senden, thema, type INachricht } from './netz.ts';
import type { ISensor, IStand } from './stand.ts';
import { ARTEN, GROESSEN, JE_TAG, Welt, artenFuer, wirkung, wuerfel, type IEreignis } from './welt.ts';

export type Klasse = 'bauwerk' | 'sensor' | 'unklar';
export const KLASSEN: Record<Klasse, string> = { bauwerk: 'Bauwerk prüfen', sensor: 'Sensor prüfen', unklar: 'Ursache offen' };
export interface IAlarm { sensor: number; von: number; bis: number; klasse: Klasse; grund: string; /** Steckt wirklich etwas dahinter? Weiß nur die Simulation. */ echt: boolean }
export interface IPunkt { i: number; an: number; wert: number; soll: number; /** außerhalb dessen, was er beim Lernen gesehen hat */ fremdland: boolean; /** ab welcher Abweichung er sich wundert */ breite: number }
export interface ISpur { s: ISensor; nachrichten: INachricht[]; punkte: IPunkt[]; alarme: IAlarm[]; bezug: ISensor | null }
export interface IBefund { stand: IStand; welt: Welt; ohne: Welt; spuren: ISpur[]; alarme: IAlarm[] }

/** Kleinste Quadrate mit etwas Dämpfung, damit auch wenige Messungen ein ruhiges Ergebnis geben */
function ausgleich(X: number[][], y: number[]): number[] {
  const n = X[0].length, A = Array.from({ length: n }, () => new Float64Array(n + 1));
  X.forEach((x, k) => { for (let i = 0; i < n; i++) { if (!x[i]) continue; for (let j = 0; j < n; j++) A[i][j] += x[i] * x[j]; A[i][n] += x[i] * y[k]; } });
  for (let i = 1; i < n; i++) A[i][i] += 0.0005 * X.length + 0.02;
  A[0][0] += 1e-9;
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    [A[i], A[p]] = [A[p], A[i]];
    for (let j = 0; j < n; j++) { if (j === i || !A[i][i]) continue; const f = A[j][i] / A[i][i]; if (f) for (let k = i; k <= n; k++) A[j][k] -= f * A[i][k]; }
  }
  return A.map((z, i) => z[i] ? z[n] / z[i] : 0);
}

/** Welche Temperatur der Zwilling heranzieht: am selben Ort, sonst die nächste am Bauwerk, beim Haus die draußen */
function bezug(st: IStand, s: ISensor): ISensor | null {
  const t = st.sensoren.filter(x => x.groesse === 'temperatur' && x.id !== s.id);
  if (st.bauwerk === 'haus') return s.platz === 'aussen' ? null : t.find(x => x.platz === 'aussen') ?? null;
  return t.find(x => x.platz === s.platz) ?? t[0] ?? null;
}
export const wirdUeberwacht = (st: IStand, s: ISensor): boolean => GROESSEN[s.groesse].gefuehl !== 'umgebung' || s.groesse === 'temperatur' && (st.bauwerk === 'haus' ? s.platz !== 'aussen' : !!bezug(st, s));

function spur(st: IStand, s: ISensor, post: Map<number, INachricht[]>, welt: Welt, ohne: Welt): ISpur {
  const nachrichten = post.get(s.id)!, da = nachrichten.filter(kam), d = st.deutung, g = GROESSEN[s.groesse], zwilling = d.art === 'zwilling', lernEnde = d.lernen * JE_TAG;
  const b = zwilling && g.gefuehl !== 'gewohnheit' ? bezug(st, s) : null, T = b ? post.get(b.id)!.filter(kam) : [];
  let k = 0, unten = Infinity, oben = -Infinity;
  /** letzte bekannte Temperatur, höchstens einen Tag alt */
  const warm = (i: number): number | null => { while (k + 1 < T.length && T[k + 1].i <= i) k++; while (k > 0 && T[k].i > i) k--; const m = T[k]; return m && m.i <= i + 6 && i - m.i <= JE_TAG + 6 ? m.wert : null; };
  const stunde = g.gefuehl === 'stunde' || g.gefuehl === 'gewohnheit' || st.bauwerk === 'haus' && s.groesse === 'temperatur';
  const knick = st.bauwerk === 'haus' ? 16 : 0; // darüber heizt niemand, darunter friert der Asphalt
  const zeile = (i: number): number[] | null => {
    if (!zwilling) return [1];
    const x = [1];
    if (b) { const t = warm(i); if (t === null) return null; x.push((t - 10) / 10, Math.min(0, t - knick) / 5); }
    const u = i % JE_TAG / JE_TAG * 2 * Math.PI;
    if (stunde) { const h = new Array<number>(24).fill(0); h[Math.floor(i % JE_TAG / 6)] = 1; x.push(...h); } else x.push(Math.sin(u), Math.cos(u), Math.sin(2 * u), Math.cos(2 * u));
    return x;
  };
  const X: number[][] = [], y: number[] = [];
  for (const m of da) { if (m.i >= lernEnde) break; const x = zeile(m.i); if (x) { X.push(x); y.push(m.wert); if (b) { unten = Math.min(unten, x[1]); oben = Math.max(oben, x[1]); } } }
  const genug = X.length >= 8 && wirdUeberwacht(st, s), faktor = genug ? ausgleich(X, y) : [];
  const sollwert = (x: number[]): number => x.reduce((a, v, j) => a + v * faktor[j], 0);
  const mindest = Math.max(g.rauschen, g.spanne * 0.01, 0.5 * 10 ** -g.stellen), wurzel = (l: number[]): number => Math.max(mindest, Math.sqrt(l.reduce((a, v) => a + v * v, 0) / Math.max(1, l.length - 1)));
  const reste = genug ? X.map((x, j) => y[j] - sollwert(x)) : [], sigma = wurzel(reste);
  // Im Haus schwankt nachts weniger als am Abend, deshalb im Zwilling für jede Stunde ein eigener Spielraum.
  const jeStunde = genug && stunde && zwilling ? Array.from({ length: 24 }, (_, h) => { const l = reste.filter((_, j) => X[j][X[j].length - 24 + h] || X[j][X[j].length - 24 + (h + 1) % 24] || X[j][X[j].length - 24 + (h + 23) % 24]); return l.length > 7 ? Math.max(sigma * 0.15, wurzel(l)) : sigma; }) : null;
  const punkte = da.map((m): IPunkt => {
    const x = genug ? zeile(m.i) : null, fremdland = !!b && !!x && (x[1] < unten - 0.15 || x[1] > oben + 0.15);
    return { i: m.i, an: m.an, wert: m.wert, soll: x ? sollwert(x) : NaN, fremdland, breite: d.grenze * (jeStunde?.[Math.floor(m.i % JE_TAG / 6)] ?? sigma) * (fremdland && d.vorsicht ? 3 : 1) };
  });

  const alarme: IAlarm[] = [], neu = (von: number, bis: number, klasse: Klasse, grund: string): void => {
    const alt = alarme.at(-1);
    if (alt && alt.grund === grund && von - alt.bis < 3 * JE_TAG) alt.bis = Math.max(alt.bis, bis); else alarme.push({ sensor: s.id, von, bis, klasse, grund, echt: false });
  };
  const krank = st.ereignisse.filter(e => e.sensor === s.id || e.art === 'gateway');
  let reihe = 0, gleich = 0; const spruenge: number[] = [];
  punkte.forEach((q, n) => {
    if (q.i < lernEnde) return;
    const ab = Math.abs(q.wert - q.soll) > q.breite;
    if (ab) { reihe++; if (reihe >= d.folge) neu(q.an, q.an, 'unklar', 'Abweichung'); } else reihe = 0;
    if (!d.quer || g.schalter) return;
    // Echte Messwerte zittern immer ein wenig. Zwölf Stunden lang dieselbe Zahl gibt es nicht, es sei denn, es ist null.
    const vor = punkte[n - 1];
    gleich = vor && vor.wert === q.wert && q.wert ? gleich + 1 : 0;
    if (gleich >= 8 && q.i - punkte[n - gleich].i >= 72) neu(q.an, q.an, 'sensor', 'Immer dieselbe Zahl');
    const nach = punkte[n + 1];
    if (ab && vor && nach && Math.abs(vor.wert - vor.soll) < vor.breite && Math.abs(nach.wert - nach.soll) < nach.breite && Math.abs(q.wert - q.soll) > 2 * q.breite) {
      spruenge.push(q.i);
      if (spruenge.length > 3 && q.i - spruenge[spruenge.length - 4] < 4 * JE_TAG) neu(q.an, q.an, 'sensor', 'Einzelne Sprünge');
    }
  });
  if (d.stumm) {
    const takt = (s.intervall ?? st.netz.intervall) / 10, an = da.map(m => m.an).sort((a, c) => a - c);
    let letzte = an[0] ?? 0;
    for (const t of [...an, welt.n]) { if (t - letzte > 4 * takt + 12) neu(letzte + 4 * takt + 12, t, 'sensor', 'Keine Nachricht'); letzte = t; }
  }
  const wahr = welt.reihe(s.platz, s.groesse), normal = ohne.reihe(s.platz, s.groesse);
  for (const m of alarme) {
    if (krank.some(e => wirkung(e, m.von) || e.dauer && m.von >= e.tag * JE_TAG && m.von < (e.tag + e.dauer) * JE_TAG + 24)) m.echt = true;
    else if (m.grund === 'Keine Nachricht') m.echt = true;
    else for (let i = m.von; i <= m.bis && !m.echt; i++) m.echt = Math.abs(wahr[i] - normal[i]) > 1.5 * sigma;
  }
  return { s, nachrichten, punkte, alarme, bezug: b };
}

/** Zieht andere Sensoren heran: Bewegt sich bei einem Schaden mit, was sich mitbewegen müsste? */
function einordnen(st: IStand, spuren: ISpur[]): void {
  for (const x of spuren) {
    const verwandt = spuren.filter(y => y !== x && wirdUeberwacht(st, y.s) && (GROESSEN[x.s.groesse].partner.includes(y.s.groesse) || y.s.groesse === x.s.groesse && y.s.platz === x.s.platz)
      && (y.s.platz === x.s.platz || !['riss', 'dehnung', 'temperatur', 'co2'].includes(x.s.groesse) || ['frequenz', 'weg', 'heizung', 'wasser'].includes(y.s.groesse)));
    for (const m of x.alarme) {
      if (m.grund !== 'Abweichung') continue;
      const mit = verwandt.filter(y => !(y.s.platz === x.s.platz && y.s.groesse === x.s.groesse) && y.alarme.some(a => a.grund === 'Abweichung' && a.von < Math.max(m.bis, m.von + 4 * JE_TAG) && a.bis > m.von - 4 * JE_TAG));
      const zweiter = verwandt.find(y => y.s.platz === x.s.platz && y.s.groesse === x.s.groesse && !y.alarme.some(a => a.grund === 'Abweichung' && a.von < m.von + 4 * JE_TAG && a.bis > m.von - 4 * JE_TAG));
      m.klasse = zweiter ? 'sensor' : mit.length ? 'bauwerk' : verwandt.length ? 'sensor' : 'unklar';
    }
    // Steht schon fest, dass der Sensor spinnt, zählt das auch für seine Abweichungen.
    const kaputt = x.alarme.filter(m => m.grund === 'Immer dieselbe Zahl' || m.grund === 'Einzelne Sprünge');
    for (const m of x.alarme) if (kaputt.some(k => k.von < m.bis + 2 * JE_TAG && k.bis > m.von - 2 * JE_TAG)) m.klasse = 'sensor';
  }
}

let zuletzt: { k: string; w: Welt; o: Welt } | null = null;
function welten(st: IStand): { w: Welt; o: Welt } {
  const bau = st.ereignisse.filter(e => ['wetter', 'schaden'].includes(ARTEN[e.art].gruppe)), k = JSON.stringify([st.bauwerk, st.jahreszeit, st.tage, st.saat, bau]);
  if (zuletzt?.k === k) return zuletzt;
  const w = new Welt(st.bauwerk, st.jahreszeit, st.tage, st.saat, bau), nur = bau.filter(e => ARTEN[e.art].gruppe === 'wetter');
  zuletzt = { k, w, o: nur.length === bau.length ? w : new Welt(st.bauwerk, st.jahreszeit, st.tage, st.saat, nur) };
  return zuletzt;
}
export function auswerten(st: IStand): IBefund {
  const { w, o } = welten(st), post = new Map(st.sensoren.map(s => [s.id, senden(st, s, w)] as const));
  const spuren = st.sensoren.map(s => spur(st, s, post, w, o));
  if (st.deutung.quer) einordnen(st, spuren);
  return { stand: st, welt: w, ohne: o, spuren, alarme: spuren.flatMap(x => x.alarme).sort((a, b) => a.von - b.von) };
}

/* ---------- Kennzahlen, auch als Ziele für Aufgaben ---------- */
export type Werte = Record<string, number | null>;
export const WERTE: Record<string, { name: string; einheit?: string; stellen: number }> = {
  sensoren: { name: 'Sensoren', stellen: 0 }, kosten: { name: 'Kosten in 5 Jahren', einheit: '€', stellen: 0 },
  angekommen: { name: 'angekommen', einheit: '%', stellen: 1 }, luecke: { name: 'längste Lücke', einheit: 'Std.', stellen: 0 }, batterie: { name: 'kürzeste Batterielaufzeit', einheit: 'Jahre', stellen: 1 }, bytes: { name: 'größte MQTT-Nachricht', einheit: 'Byte', stellen: 0 }, zugross: { name: 'Sensoren mit zu großen Nachrichten', stellen: 0 }, gefaelscht: { name: 'angenommene Fälschungen', stellen: 0 },
  abo: { name: 'abonnierte Sensoren', stellen: 0 }, aboarten: { name: 'abonnierte Messgrößen', stellen: 0 },
  alarme: { name: 'Meldungen', stellen: 0 }, fehlalarme: { name: 'Fehlalarme', stellen: 0 }, schaden: { name: 'Schäden erkannt', stellen: 0 }, defekt: { name: 'kaputte Sensoren erkannt', stellen: 0 },
  pruefschaden: { name: 'Prüfstand: Schäden erkannt', einheit: 'von 12', stellen: 0 }, pruefsensor: { name: 'Prüfstand: Sensorfehler erkannt', einheit: 'von 12', stellen: 0 }, prueffehl: { name: 'Prüfstand: Fehlalarme im Jahr', stellen: 1 }
};
const gemeldet = (alarme: IAlarm[], e: IEreignis): IAlarm | undefined => alarme.find(m => m.echt && m.von >= e.tag * JE_TAG && (e.sensor === undefined || e.sensor === m.sensor) && m.grund !== (e.sensor === undefined ? 'Keine Nachricht' : ''));
export function kennzahlen(b: IBefund): Werte {
  const st = b.stand, alle = b.spuren.flatMap(x => x.nachrichten.filter(m => !m.fremd)), L = st.sensoren.map(s => leitung(st, s)), ab = st.sensoren.filter(s => passt(st.abo, thema(st, s)));
  let luecke = 0;
  for (const x of b.spuren) { let l = 0; for (const p of x.punkte) { luecke = Math.max(luecke, p.i - l); l = p.i; } luecke = Math.max(luecke, b.welt.n - l); }
  const von = (g: string) => st.ereignisse.filter(e => ARTEN[e.art].gruppe === g);
  return {
    sensoren: st.sensoren.length, kosten: kosten(st), angekommen: alle.length ? 100 * alle.filter(kam).length / alle.length : null, luecke: st.sensoren.length ? luecke / 6 : null,
    batterie: L.length ? Math.min(...L.map(l => Math.min(10, l.jahre))) : null, bytes: L.length ? Math.max(...L.map(l => l.paket)) : null, zugross: L.filter(l => !l.passt).length, gefaelscht: b.spuren.reduce((a, x) => a + x.nachrichten.filter(m => m.aus === 'fremd').length, 0),
    abo: ab.length, aboarten: new Set(ab.map(s => s.groesse)).size,
    alarme: b.alarme.length, fehlalarme: b.alarme.filter(m => !m.echt).length, schaden: von('schaden').filter(e => gemeldet(b.alarme, e)).length, defekt: von('sensor').filter(e => gemeldet(b.alarme, e)).length,
    pruefschaden: null, pruefsensor: null, prueffehl: null
  };
}

/* ---------- Prüfstand: dieselbe Werkstatt, viele mögliche Zukünfte ---------- */
export type Was = 'schaden' | 'sensor' | 'wetter';
export type Urteil = Klasse | 'nichts';
export interface IPruefung { tafel: Record<Was, Record<Urteil, number>>; verpasst: Map<string, number>; fehl: number; tage: number; dauer: number[]; laeufe: number }
export const JE_ART = 12;
export const leerePruefung = (): IPruefung => { const z = () => ({ bauwerk: 0, sensor: 0, unklar: 0, nichts: 0 }); return { tafel: { schaden: z(), sensor: z(), wetter: z() }, verpasst: new Map(), fehl: 0, tage: 0, dauer: [], laeufe: 0 }; };
export function pruefen(st: IStand, nr: number, p: IPruefung): void {
  const was = (['schaden', 'sensor', 'wetter'] as const)[nr % 3], w = wuerfel(7919 + nr, 'pruefstand'), aus = <T>(l: T[]): T => l[Math.floor(w() * l.length)], frei = st.tage - st.deutung.lernen;
  const ereignisse: IEreignis[] = [{ art: aus(['hitze', 'frost']), tag: st.deutung.lernen + w() * frei * 0.6, dauer: 6 + w() * 5, staerke: 0.5 + 0.5 * w() }];
  if (was !== 'wetter') {
    const arten = was === 'schaden' ? artenFuer(st.bauwerk, 'schaden') : ['haengt', 'drift', 'wackelt', 'leer'], art = arten[Math.floor(nr / 3) % arten.length], a = ARTEN[art];
    ereignisse.push({ art, tag: st.deutung.lernen + 3 + w() * Math.max(1, frei - 22), dauer: a.dauer, staerke: 0.7 + 0.6 * w(), ...(a.plaetze ? { platz: aus(a.plaetze) } : {}), ...(was === 'sensor' ? { sensor: aus(st.sensoren).id } : {}) });
  }
  const b = auswerten({ ...st, saat: 1000 + nr, ereignisse }), e = ereignisse[1], treffer = e && b.alarme.filter(m => m.echt && m.von >= e.tag * JE_TAG && (e.sensor === undefined || m.sensor === e.sensor));
  const beste = treffer?.find(m => m.klasse === (was === 'schaden' ? 'bauwerk' : 'sensor')) ?? treffer?.[0], falsch = b.alarme.filter(m => !m.echt);
  const urteil: Urteil = was === 'wetter' ? falsch.find(m => m.klasse === 'bauwerk')?.klasse ?? falsch[0]?.klasse ?? 'nichts' : beste?.klasse ?? 'nichts';
  p.tafel[was][urteil]++; p.laeufe++; p.fehl += falsch.length; p.tage += frei;
  if (was === 'schaden') { if (beste) p.dauer.push(beste.von / JE_TAG - e.tag); else p.verpasst.set(ARTEN[e.art].name, (p.verpasst.get(ARTEN[e.art].name) ?? 0) + 1); }
}
export const pruefwerte = (p: IPruefung): Werte => ({ pruefschaden: JE_ART - p.tafel.schaden.nichts - p.tafel.schaden.sensor, pruefsensor: JE_ART - p.tafel.sensor.nichts - p.tafel.sensor.bauwerk, prueffehl: p.fehl / p.tage * 365 });
