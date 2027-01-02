/** Aus Skizzen werden Körper, und die werden miteinander verrechnet. Ohne Oberfläche, damit auch die KI-Station und die Prüfungen darauf bauen. */
import { bogen, flaeche2, klemme, kreuztSich, schwerpunkt2, type V2, type V3 } from './helfer.ts';
import { ausNetz, K, profil, type INetz, type Koerper } from './kern.ts';
import { loesen, saeubern, umriss, type IBedingung, type IElement, type ISkizze } from './skizze.ts';

export interface IKoerper {
  name: string; op: string; an: boolean;
  skizze: ISkizze; bahn: ISkizze; ende: ISkizze;
  art: string; laenge: number; neigung: number; oben: number; verdrehung: number; winkel: number; oberkante: string;
  richtung: string; x: number; y: number; z: number; w: number;
}
export const ARTEN: Record<string, string> = { extrusion: 'Hochziehen', rotation: 'Drehen', bahn: 'Entlangführen', loft: 'Überblenden' };
export const OP: Record<string, [name: string, zeichen: string]> = { plus: ['dazu', '+'], minus: ['weg', '−'], schnitt: ['nur gemeinsam', '∩'] };
export const RICHTUNGEN: Record<string, string> = { hoch: 'nach oben', vorn: 'nach vorn', seite: 'zur Seite' };
export const ENDEN: Record<string, string> = { kreis: 'Kreis', quadrat: 'Quadrat', skizze: 'eigene Skizze' };
/** Grenzen der Zahlen: von, bis, Schritt */
export const GRENZEN = { laenge: [0.01, 2000, 0.05], neigung: [0, 60, 1], oben: [10, 200, 5], verdrehung: [-360, 360, 5], winkel: [5, 360, 5], x: [-2000, 2000, 0.05], y: [-2000, 2000, 0.05], z: [-2000, 2000, 0.05], w: [-180, 180, 5] } as const satisfies Partial<Record<keyof IKoerper, readonly [number, number, number]>>;
export const HOECHSTENS = 40;

const linie = (a: number, b: number): IElement => ({ art: 'linie', p: [a, b, -1], r: 0, hilf: false });
export const bedingung = (art: string, a: number[], wert = 0): IBedingung => ({ art, a: [a[0], a[1] ?? -1, a[2] ?? -1], wert });
/** Ein Rechteck mit Maßen. Die Ecke unten links liegt bei (x, y), bei 0, 0 hängt es am Nullpunkt. */
export function rechteck(b: number, h: number, x = 0, y = 0): ISkizze {
  const am = !x && !y, e: V2[] = [[x, y], [x + b, y], [x + b, y + h], [x, y + h]], o = am ? 0 : 1;
  const lage = am ? [] : [x ? bedingung('breite', [0, 1], Math.abs(x)) : bedingung('uebereinander', [0, 1]), y ? bedingung('hoehe', [0, 1], Math.abs(y)) : bedingung('hoehengleich', [0, 1])];
  return { punkte: am ? e : [[0, 0], ...e], elemente: [0, 1, 2, 3].map(i => linie(o + i, o + (i + 1) % 4)), bedingungen: [bedingung('waagerecht', [0]), bedingung('lotrecht', [1]), bedingung('waagerecht', [2]), bedingung('lotrecht', [3]), bedingung('laenge', [0], b), bedingung('laenge', [1], h), ...lage] };
}
export const kreis = (r: number): ISkizze => ({ punkte: [[0, 0]], elemente: [{ art: 'kreis', p: [0, -1, -1], r, hilf: false }], bedingungen: [bedingung('radius', [0], r)] });
/** Gerade, Viertelkreis, gerade */
export const bogenbahn = (l: number, r: number): ISkizze => ({
  punkte: [[0, 0], [0, l], [r, l], [r, l + r], [r + l, l + r]],
  // Der Bogen läuft gegen den Uhrzeiger, also vom zweiten Stück zurück zum ersten.
  elemente: [linie(0, 1), { art: 'bogen', p: [2, 3, 1], r: 0, hilf: false }, linie(3, 4)],
  bedingungen: [bedingung('lotrecht', [0]), bedingung('tangente', [0, 1]), bedingung('tangente', [2, 1]), bedingung('waagerecht', [2]), bedingung('laenge', [0], l), bedingung('radius', [1], r), bedingung('gleich', [0, 2])]
});
export const neuer = (p: Partial<IKoerper> = {}): IKoerper => ({ name: '', op: 'plus', an: true, skizze: rechteck(2, 1), bahn: bogenbahn(2, 2), ende: kreis(0.5), art: 'extrusion', laenge: 1, neigung: 0, oben: 100, verdrehung: 0, winkel: 360, oberkante: 'kreis', richtung: 'hoch', x: 0, y: 0, z: 0, w: 0, ...p });
/** Was ein Eintrag in der Datei mindestens hergeben muss. Die Skizzen darin sind Muster, saeubern() wirft sie wieder hinaus. */
const musterskizze: ISkizze = { punkte: [[0, 0]], elemente: [{ art: '', p: [-1, -1, -1], r: 0, hilf: false }], bedingungen: [{ art: '', a: [-1, -1, -1], wert: 0 }] };
export const MUSTER: IKoerper = neuer({ skizze: musterskizze, bahn: musterskizze, ende: musterskizze });
/** Bringt Körper aus einer Datei in Ordnung: nur bekannte Arten, Zahlen in ihren Grenzen, Skizzen gelöst. */
export function ordnen(l: IKoerper[]): IKoerper[] {
  const aus = (v: string, w: object, sonst: string) => Object.hasOwn(w, v) ? v : sonst;
  const skizze = (s: ISkizze, sonst: () => ISkizze) => { const q = saeubern(s); return q.elemente.length ? loesen(q) ?? q : sonst(); };
  const neu = l.slice(0, HOECHSTENS).map((k, i) => {
    const q: IKoerper = { ...k, name: k.name.slice(0, 60), op: i ? aus(k.op, OP, 'plus') : 'plus', an: i ? k.an : true, art: aus(k.art, ARTEN, 'extrusion'), richtung: aus(k.richtung, RICHTUNGEN, 'hoch'), oberkante: aus(k.oberkante, ENDEN, 'kreis'), skizze: skizze(k.skizze, () => ({ punkte: [[0, 0]], elemente: [], bedingungen: [] })), bahn: skizze(k.bahn, () => bogenbahn(2, 2)), ende: skizze(k.ende, () => kreis(0.5)) };
    for (const [n, [von, bis]] of Object.entries(GRENZEN)) (q as unknown as Record<string, number>)[n] = klemme(q[n as keyof typeof GRENZEN], von, bis);
    return q;
  });
  return neu.length ? neu : [neuer()];
}

/* ---------- Ein Körper ---------- */
/** Bringt einen Punkt des Körpers an seinen Platz */
export function lage(k: IKoerper): (p: V3) => V3 {
  const c = Math.cos(bogen(k.w)), s = Math.sin(bogen(k.w));
  return ([a, b, h]) => { const [x, y, z] = k.richtung === 'vorn' ? [a, -h, b] : k.richtung === 'seite' ? [h, a, b] : [a, b, h]; return [k.x + c * x - s * y, k.y + s * x + c * y, k.z + z]; };
}
const N = 96;
/** N Punkte in gleichem Abstand entlang des Umrisses. Der erste liegt dort, wo die Richtung vom Schwerpunkt nach rechts zeigt. */
function verteilt(p: V2[]): V2[] {
  const q = flaeche2(p) < 0 ? p.slice().reverse() : p, l = q.map((a, i) => { const b = q[(i + 1) % q.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }), u = l.reduce((a, b) => a + b, 0), aus: V2[] = [];
  let i = 0, vor = 0;
  for (let k = 0; k < N; k++) {
    const ziel = u * k / N;
    while (i < q.length - 1 && vor + l[i] < ziel) vor += l[i++];
    const t = l[i] ? (ziel - vor) / l[i] : 0, a = q[i], b = q[(i + 1) % q.length];
    aus.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  const s = schwerpunkt2(q), w = aus.map(a => Math.abs(Math.atan2(a[1] - s[1], a[0] - s[0]))), erst = w.indexOf(Math.min(...w));
  return [...aus.slice(erst), ...aus.slice(0, erst)];
}
/** Unten ein Umriss, oben ein anderer, dazwischen gerade Linien von Punkt zu Punkt */
function ueberblenden(p: V2[], ziel: V2[], h: number, anteil: number): INetz {
  const a = verteilt(p), b = verteilt(ziel), auf = a.map((q, i): V2 => [q[0] + (b[i][0] - q[0]) * anteil, q[1] + (b[i][1] - q[1]) * anteil]);
  const ecken: V3[] = [...a.map((q): V3 => [q[0], q[1], 0]), ...auf.map((q): V3 => [q[0], q[1], h * anteil])], dreiecke: V3[] = [];
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; dreiecke.push([i, j, N + j], [i, N + j, N + i]); }
  for (const t of K.triangulate([a] as never) as unknown as V3[]) dreiecke.push([t[2], t[1], t[0]]);
  for (const t of K.triangulate([auf] as never) as unknown as V3[]) dreiecke.push([t[0] + N, t[1] + N, t[2] + N]);
  return { ecken, dreiecke };
}
/** Alle Punkte der Bahn bis zu einem Anteil ihrer Länge */
function gekuerzt(p: V2[], anteil: number): V2[] {
  const l = p.slice(1).map((b, i) => Math.hypot(b[0] - p[i][0], b[1] - p[i][1]));
  let rest = l.reduce((a, b) => a + b, 0) * anteil;
  const aus: V2[] = [p[0]];
  for (let i = 0; i < l.length && rest > 1e-9; i++) { const t = Math.min(1, rest / l[i]); aus.push([p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t]); rest -= l[i]; }
  return aus;
}
/** Führt das Profil an der Bahn entlang. Sein Nullpunkt läuft auf ihr, an Knicken sitzt ein Gehrungsschnitt. */
function entlang(ringe: V2[][], bahn: V2[], ring: boolean): { k: Koerper | null; fehler: string } {
  const n = bahn.length, ri = (i: number): V2 => { const a = bahn[i], b = bahn[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const stellen = bahn.map((p, i) => {
    const vor = i || ring ? ri((i + n - 1) % n) : ri(0), nach = i < n - 1 || ring ? ri(i) : vor, m: V2 = [vor[0] + nach[0], vor[1] + nach[1]], l = Math.hypot(...m), halb = l / 2;
    return { p, q: l > 0.05 ? [m[1] / l / halb, -m[0] / l / halb] as V2 : null };
  });
  if (stellen.some(s => !s.q)) return { k: null, fehler: 'Die Bahn kehrt auf der Stelle um. Dort weiß das Profil nicht weiter.' };
  if (ring) stellen.push(stellen[0]);
  const x = ringe.flat().map(p => p[0]), rand = [Math.min(...x), Math.max(...x)], an = (i: number, u: number): V2 => { const s = stellen[i]; return [s.p[0] + s.q![0] * u, s.p[1] + s.q![1] * u]; };
  const m = stellen.length - 1;
  let fehler = '';
  for (let i = 0; i < m; i++) { const r = ri(i); for (const u of rand) { const a = an(i, u), b = an(i + 1, u); if ((b[0] - a[0]) * r[0] + (b[1] - a[1]) * r[1] < -1e-9) fehler = 'Die Bahn ist enger als das Profil breit. Innen überlappt der Körper sich selbst (rot).'; } }
  // Gespiegelt, sonst wäre innen außen: rechts, oben und vorwärts bilden ein linkshändiges System.
  const flach = profil(ringe).mirror([1, 0]), stueck = (von: number, bis: number): Koerper => flach.extrude(bis - von, bis - von - 1).warp(q => { const i = Math.round(q[2]) + von, [a, b] = an(i, -q[0]); q[2] = q[1]; q[0] = a; q[1] = b; });
  const halb = m >> 1;
  return { k: ring ? stueck(0, halb).add(stueck(halb, m)) : stueck(0, m), fehler };
}

export interface IForm { k: Koerper | null; fehler: string; /** Der Körper steht, aber etwas stimmt nicht */ unsauber: boolean; flaeche: number | null; weg: number | null; schwer: V2 | null; ringe: V2[][]; spur: V3[]; /** Wo ein Punkt der Skizze am Anfang des Körpers liegt */ am(p: V2): V3 }
/** Muss innerhalb von rechnen() laufen. Alle Orte in der Spur sind noch ohne Lage. */
export function formen(k: IKoerper, anteil = 1): IForm {
  const u = umriss(k.skizze), aus: IForm = { k: null, fehler: '', unsauber: false, flaeche: null, weg: null, schwer: null, ringe: u.ringe, spur: [], am: p => [p[0], p[1], 0] }, nein = (fehler: string): IForm => ({ ...aus, fehler });
  if (!k.skizze.elemente.some(e => !e.hilf)) return nein('Die Skizze ist noch leer. Nimm oben „Rechteck“, „Kreis“ oder „Linie“.');
  if (u.verzweigt.length) return nein('An einem Punkt treffen sich mehr als zwei Striche. Mach die überzähligen zu Hilfslinien.');
  if (u.offen.length) return nein('Der Umriss ist noch offen. Zieh die roten Enden aufeinander.');
  if (u.ringe.some(kreuztSich)) return nein('Das Profil überschneidet sich selbst. Wo ist jetzt innen? Kein Programm kann daraus sicher einen Körper machen.');
  const flach = profil(u.ringe), f = flach.area();
  if (f < 1e-7) return nein('Das Profil hat keine Fläche.');
  let sx = 0, sy = 0;
  for (const p of flach.toPolygons() as V2[][]) { const q = flaeche2(p), c = schwerpunkt2(p); sx += c[0] * q; sy += c[1] * q; }
  const s: V2 = [sx / f, sy / f], x = u.ringe.flat().map(p => p[0]), links = Math.min(...x);
  Object.assign(aus, { flaeche: f, schwer: s });
  // Abzüge ein Haar größer, damit an bündigen Flächen keine hauchdünne Haut stehen bleibt.
  const mehr = k.op === 'minus' ? 0.0004 : 0;
  let fertig: Koerper;
  if (k.art === 'extrusion') {
    const schraeg = bogen(k.neigung), h = k.laenge * Math.cos(schraeg) * anteil, quer = Math.tan(schraeg), ziel = 1 + (k.oben / 100 - 1) * anteil;
    fertig = flach.translate([-s[0], -s[1]]).extrude(h + 2 * mehr, k.verdrehung ? Math.max(8, Math.ceil(Math.abs(k.verdrehung * anteil) / 4)) : 0, k.verdrehung * anteil, ziel).translate([s[0], s[1], -mehr]);
    if (quer) fertig = fertig.transform([1, 0, 0, 0, 0, 1, 0, 0, quer, 0, 1, 0, 0, 0, 0, 1]);
    aus.weg = k.laenge * anteil; aus.spur = [[s[0], s[1], 0], [s[0] + quer * h, s[1], h]];
  } else if (k.art === 'rotation') {
    if (links < -1e-6) return { ...aus, fehler: 'Das Profil ragt über die Drehachse. Der Teil links davon fiele beim Drehen auf die andere Hälfte.' };
    const w = k.winkel * anteil;
    fertig = flach.revolve(N, w); aus.am = p => [p[0], 0, p[1]];
    aus.weg = s[0] * bogen(w); aus.spur = Array.from({ length: 49 }, (_, i): V3 => { const a = bogen(w) * i / 48; return [s[0] * Math.cos(a), s[0] * Math.sin(a), s[1]]; });
  } else if (k.art === 'bahn') {
    const b = umriss(k.bahn);
    if (!b.kette) return { ...aus, fehler: 'Die Bahn muss ein einziger Zug ohne Lücke und Abzweig sein.' };
    const ring = b.ringKette && anteil >= 1, zug = ring ? b.kette : gekuerzt(b.ringKette ? [...b.kette, b.kette[0]] : b.kette, anteil);
    if (zug.length < 2) return { ...aus, fehler: 'Die Bahn hat keine Länge.' };
    const e = entlang(u.ringe, zug, ring);
    if (!e.k) return { ...aus, fehler: e.fehler };
    const [p0, p1] = zug, l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    aus.am = p => [p0[0] + (p1[1] - p0[1]) / l * p[0], p0[1] - (p1[0] - p0[0]) / l * p[0], p[1]];
    fertig = e.k; aus.fehler = e.fehler; aus.unsauber = !!e.fehler;
    aus.spur = [...zug, ...(ring ? [zug[0]] : [])].map((p): V3 => [p[0], p[1], 0]);
    aus.weg = aus.spur.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - aus.spur[i][0], p[1] - aus.spur[i][1]), 0);
  } else {
    if (u.ringe.length > 1) return { ...aus, fehler: 'Überblenden geht nur mit einem einzigen Umriss ohne Loch.' };
    const r = Math.sqrt(f / Math.PI), q = Math.sqrt(f) / 2, e = k.oberkante === 'skizze' ? umriss(k.ende) : null;
    if (e && (e.ringe.length !== 1 || e.offen.length || e.verzweigt.length || kreuztSich(e.ringe[0]))) return { ...aus, fehler: 'Die Form am Ende muss ein einziger geschlossener Umriss sein.' };
    const ziel: V2[] = e ? e.ringe[0] : k.oberkante === 'quadrat' ? [[s[0] + q, s[1] - q], [s[0] + q, s[1] + q], [s[0] - q, s[1] + q], [s[0] - q, s[1] - q]] : Array.from({ length: N }, (_, i): V2 => [s[0] + r * Math.cos(2 * Math.PI * i / N), s[1] + r * Math.sin(2 * Math.PI * i / N)]);
    fertig = ausNetz(ueberblenden(u.ringe[0], ziel, k.laenge, anteil));
    const t = schwerpunkt2(ziel);
    aus.weg = k.laenge * anteil; aus.spur = [[s[0], s[1], 0], [s[0] + (t[0] - s[0]) * anteil, s[1] + (t[1] - s[1]) * anteil, k.laenge * anteil]];
  }
  const l = lage(k), o = l([0, 0, 0]), sp = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(a => l(a).map((v, i) => v - o[i]));
  aus.k = fertig.transform([...sp[0], 0, ...sp[1], 0, ...sp[2], 0, ...o, 1] as never).asOriginal();
  if (aus.k.isEmpty() || aus.k.status() !== 'NoError') return { ...aus, k: null, fehler: 'Daraus lässt sich kein Körper rechnen.' };
  return aus;
}
/** Verrechnet alle Körper der Reihe nach. ids nennt je Körper seine Nummer in der Herkunft der Dreiecke. */
export function zusammen(l: IKoerper[], jetzt = -1, anteil = 1): { k: Koerper | null; formen: IForm[]; ids: number[] } {
  let k: Koerper | null = null;
  const f: IForm[] = [], ids: number[] = [];
  l.forEach((x, i) => {
    f[i] = formen(x, i === jetzt ? anteil : 1);
    const t = f[i].k;
    ids[i] = t ? t.originalID() : -1;
    if (!x.an || !t) return;
    k = !k ? (x.op === 'plus' ? t : null) : x.op === 'plus' ? k.add(t) : x.op === 'minus' ? k.subtract(t) : k.intersect(t);
  });
  return { k, formen: f, ids };
}
