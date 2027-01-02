/**
 * Ebene Skizze mit Bedingungen und der Löser dazu. Ohne Oberfläche, damit tests/skizze.mjs ihn allein prüfen kann.
 * Gesucht sind die Koordinaten aller Punkte und die Radien aller Kreise. Jede Bedingung ist eine Gleichung, die null werden muss.
 * Der Löser geht schrittweise (Gauß-Newton) und bewegt dabei so wenig wie möglich.
 */
export type V2 = [number, number];
export type Bezug = [number, number, number];
/** linie: p = [Anfang, Ende]. kreis: p = [Mitte], r. bogen: p = [Mitte, Anfang, Ende], gegen den Uhrzeiger. Leeres ist -1. */
export interface IElement { art: string; p: Bezug; r: number; hilf: boolean }
export interface IBedingung { art: string; a: Bezug; wert: number }
/** Punkt 0 ist der Nullpunkt und immer fest. */
export interface ISkizze { punkte: V2[]; elemente: IElement[]; bedingungen: IBedingung[] }
type Was = 'p' | 'l' | 'k' | 'e';

/** nimmt: wofür a steht. p Punkt, l Linie, k Kreis oder Bogen, e beides */
export const BEDINGUNGEN: Record<string, { name: string; nimmt: Was[][]; mass?: 'm' | '°'; zeichen: string }> = {
  waagerecht: { name: 'Waagerecht', nimmt: [['l']], zeichen: 'M3 12h18M6 8v8M18 8v8' },
  lotrecht: { name: 'Senkrecht', nimmt: [['l']], zeichen: 'M12 3v18M8 6h8M8 18h8' },
  hoehengleich: { name: 'Auf gleicher Höhe', nimmt: [['p', 'p']], zeichen: 'M8 12h8M5 9.500v5M2.500 12h5M19 9.500v5M16.500 12h5' },
  uebereinander: { name: 'Übereinander', nimmt: [['p', 'p']], zeichen: 'M12 8v8M9.500 5h5M12 2.500v5M9.500 19h5M12 16.500v5' },
  parallel: { name: 'Parallel', nimmt: [['l', 'l']], zeichen: 'M5 20L11 4M13 20l6-16' },
  rechtwinklig: { name: 'Rechtwinklig', nimmt: [['l', 'l']], zeichen: 'M5 4v16h15M5 14h6v6' },
  gleich: { name: 'Gleich groß', nimmt: [['l', 'l'], ['k', 'k']], zeichen: 'M5 9h14M5 15h14' },
  tangente: { name: 'Tangential', nimmt: [['l', 'k'], ['k', 'k']], zeichen: 'M3 5h18M12 5a7 7 0 1 0 0 14 7 7 0 1 0 0-14' },
  auf: { name: 'Punkt auf Linie', nimmt: [['p', 'e']], zeichen: 'M4 19L20 5M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6' },
  mitte: { name: 'In der Mitte', nimmt: [['p', 'l']], zeichen: 'M3 12h18M3 8v8M21 8v8M12 9.500v5' },
  symmetrisch: { name: 'Symmetrisch', nimmt: [['p', 'p', 'l']], zeichen: 'M12 3v4M12 10v4M12 17v4M4 8l4 4-4 4zM20 8l-4 4 4 4z' },
  fest: { name: 'Festhalten', nimmt: [['p']], zeichen: 'M7 11h10v9H7zM9 11V7a3 3 0 0 1 6 0v4' },
  laenge: { name: 'Länge', nimmt: [['l']], mass: 'm', zeichen: 'M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3' },
  abstand: { name: 'Abstand', nimmt: [['p', 'p']], mass: 'm', zeichen: 'M4 6v12M20 6v12M7 12h10' },
  breite: { name: 'Abstand waagerecht', nimmt: [['p', 'p']], mass: 'm', zeichen: 'M4 4v10M20 9v5M5 17h14M8 14l-3 3 3 3M16 14l3 3-3 3' },
  hoehe: { name: 'Abstand senkrecht', nimmt: [['p', 'p']], mass: 'm', zeichen: 'M4 4h10M9 20h5M17 5v14M14 8l3-3 3 3M14 16l3 3 3-3' },
  linienabstand: { name: 'Abstand zur Linie', nimmt: [['p', 'l']], mass: 'm', zeichen: 'M4 20h16M12 5v12M9 14l3 3 3-3M10 4h4' },
  radius: { name: 'Radius', nimmt: [['k']], mass: 'm', zeichen: 'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16M12 12l5.500-5.500' },
  winkel: { name: 'Winkel', nimmt: [['l', 'l']], mass: '°', zeichen: 'M5 4v16h15M5 12a8 8 0 0 1 8 8' }
};
export const leer = (): ISkizze => ({ punkte: [[0, 0]], elemente: [], bedingungen: [] });
export const kopie = (s: ISkizze): ISkizze => structuredClone(s);
const passt = (s: ISkizze, was: Was, i: number): boolean => was === 'p' ? !!s.punkte[i] : !!s.elemente[i] && (was === 'e' || (s.elemente[i].art === 'linie') === (was === 'l'));
export const erlaubt = (s: ISkizze, b: IBedingung): boolean => !!BEDINGUNGEN[b.art]?.nimmt.some(n => n.every((w, i) => passt(s, w, b.a[i])) && new Set(n.map((w, i) => `${w === 'p'}${b.a[i]}`)).size === n.length);
/** Aus einer fremden Datei bleibt nur, was zusammenpasst. */
export function saeubern(s: ISkizze): ISkizze {
  const punkte = s.punkte.slice(0, 200), da = (i: number) => Number.isInteger(i) && i >= 0 && i < punkte.length;
  if (!punkte.length) punkte.push([0, 0]);
  const neu: number[] = [], elemente: IElement[] = [];
  s.elemente.forEach((e, i) => {
    const n = e.art === 'linie' ? 2 : e.art === 'kreis' ? 1 : e.art === 'bogen' ? 3 : 0, p = e.p.slice(0, n);
    neu[i] = n && p.every(da) && new Set(p).size === n && (e.art !== 'kreis' || e.r > 0) ? elemente.push(e) - 1 : -1;
  });
  const r: ISkizze = { punkte: [[0, 0], ...punkte.slice(1)], elemente, bedingungen: [] };
  for (const b of s.bedingungen) {
    if (!Object.hasOwn(BEDINGUNGEN, b.art)) continue;
    const n = BEDINGUNGEN[b.art].nimmt[0];
    const q: IBedingung = { ...b, a: b.a.map((i, k) => n[k] && n[k] !== 'p' ? neu[i] ?? -1 : i) as Bezug };
    if (erlaubt(r, q)) r.bedingungen.push(q);
  }
  return r;
}

/* ---------- Gleichungen ---------- */
interface IGleichung { f(x: Float64Array): number; v: number[]; nr: number }
/** Alle Unbekannten hintereinander: x und y je Punkt, danach ein Radius je Element */
const packen = (s: ISkizze): Float64Array => Float64Array.from([...s.punkte.flat(), ...s.elemente.map(e => e.r)]);
function auspacken(s: ISkizze, x: Float64Array): ISkizze {
  const n = s.punkte.length, g = (v: number) => +v.toFixed(9);
  return { punkte: s.punkte.map((_, i) => [g(x[2 * i]), g(x[2 * i + 1])]), elemente: s.elemente.map((e, i) => ({ ...e, r: e.art === 'kreis' ? g(Math.abs(x[2 * n + i])) : e.r })), bedingungen: s.bedingungen };
}
function gleichungen(s: ISkizze): IGleichung[] {
  const N = s.punkte.length, x0 = packen(s), g: IGleichung[] = [];
  type X = Float64Array;
  const px = (i: number) => 2 * i, py = (i: number) => 2 * i + 1;
  const ab = (x: X, i: number, j: number) => Math.hypot(x[px(j)] - x[px(i)], x[py(j)] - x[py(i)]);
  const E = (i: number) => s.elemente[i];
  const ve = (i: number): number[] => { const e = E(i), p = e.p.filter(k => k >= 0).flatMap(k => [px(k), py(k)]); return e.art === 'kreis' ? [...p.slice(0, 2), 2 * N + i] : e.art === 'linie' ? p.slice(0, 4) : p; };
  const vp = (...i: number[]) => i.flatMap(k => [px(k), py(k)]);
  const radius = (x: X, i: number) => E(i).art === 'kreis' ? x[2 * N + i] : ab(x, E(i).p[0], E(i).p[1]);
  const ri = (x: X, i: number): V2 => { const [a, b] = E(i).p, l = ab(x, a, b) || 1e-9; return [(x[px(b)] - x[px(a)]) / l, (x[py(b)] - x[py(a)]) / l]; };
  const neben = (x: X, p: number, l: number) => { const d = ri(x, l), a = E(l).p[0]; return d[0] * (x[py(p)] - x[py(a)]) - d[1] * (x[px(p)] - x[px(a)]); };
  const seite = (w: number) => w < 0 ? -1 : 1;
  s.elemente.forEach((e, i) => { if (e.art === 'bogen') g.push({ f: x => ab(x, e.p[0], e.p[1]) - ab(x, e.p[0], e.p[2]), v: ve(i), nr: -1 }); });
  s.bedingungen.forEach((b, nr) => {
    const [i, j, k] = b.a, w = b.wert, dazu = (v: number[], ...f: ((x: X) => number)[]) => f.forEach(q => g.push({ f: q, v: [...new Set(v)], nr }));
    switch (b.art) {
      case 'waagerecht': dazu(ve(i), x => x[py(E(i).p[1])] - x[py(E(i).p[0])]); break;
      case 'lotrecht': dazu(ve(i), x => x[px(E(i).p[1])] - x[px(E(i).p[0])]); break;
      case 'hoehengleich': dazu(vp(i, j), x => x[py(j)] - x[py(i)]); break;
      case 'uebereinander': dazu(vp(i, j), x => x[px(j)] - x[px(i)]); break;
      case 'parallel': dazu([...ve(i), ...ve(j)], x => { const a = ri(x, i), c = ri(x, j); return a[0] * c[1] - a[1] * c[0]; }); break;
      case 'rechtwinklig': dazu([...ve(i), ...ve(j)], x => { const a = ri(x, i), c = ri(x, j); return a[0] * c[0] + a[1] * c[1]; }); break;
      case 'gleich': dazu([...ve(i), ...ve(j)], E(i).art === 'linie' ? x => ab(x, E(i).p[0], E(i).p[1]) - ab(x, E(j).p[0], E(j).p[1]) : x => radius(x, i) - radius(x, j)); break;
      case 'tangente': {
        const v = [...ve(i), ...ve(j)], enden = (n: number) => E(n).art === 'linie' ? E(n).p.slice(0, 2) : E(n).art === 'bogen' ? E(n).p.slice(1) : [], q = enden(i).find(p => enden(j).includes(p)), m = E(j).p[0];
        if (E(i).art === 'linie') {
          // Treffen sich Linie und Bogen in einem Punkt, steht der Radius dort rechtwinklig auf der Linie. Über den Abstand wäre die Gleichung dort nicht lösbar.
          if (q !== undefined) dazu(v, x => { const d = ri(x, i), l = ab(x, m, q) || 1e-9; return (d[0] * (x[px(q)] - x[px(m)]) + d[1] * (x[py(q)] - x[py(m)])) / l; });
          else { const u = seite(neben(x0, m, i)); dazu(v, x => u * neben(x, m, i) - radius(x, j)); }
        } else {
          const o = E(i).p[0];
          if (q !== undefined) dazu(v, x => ((x[px(q)] - x[px(o)]) * (x[py(q)] - x[py(m)]) - (x[py(q)] - x[py(o)]) * (x[px(q)] - x[px(m)])) / ((ab(x, o, q) * ab(x, m, q)) || 1e-9));
          else { const d = ab(x0, o, m), a = radius(x0, i), c = radius(x0, j), aussen = Math.abs(d - a - c) <= Math.abs(d - Math.abs(a - c)), u = seite(a - c); dazu(v, aussen ? x => ab(x, o, m) - radius(x, i) - radius(x, j) : x => ab(x, o, m) - u * (radius(x, i) - radius(x, j))); }
        }
        break;
      }
      case 'auf': dazu([...vp(i), ...ve(j)], E(j).art === 'linie' ? x => neben(x, i, j) : x => ab(x, i, E(j).p[0]) - radius(x, j)); break;
      case 'mitte': { const [p, q] = E(j).p; dazu([...vp(i), ...ve(j)], x => x[px(i)] - (x[px(p)] + x[px(q)]) / 2, x => x[py(i)] - (x[py(p)] + x[py(q)]) / 2); break; }
      case 'symmetrisch': dazu([...vp(i, j), ...ve(k)], x => (neben(x, i, k) + neben(x, j, k)) / 2, x => { const d = ri(x, k); return d[0] * (x[px(j)] - x[px(i)]) + d[1] * (x[py(j)] - x[py(i)]); }); break;
      case 'laenge': dazu(ve(i), x => ab(x, E(i).p[0], E(i).p[1]) - w); break;
      case 'abstand': dazu(vp(i, j), x => ab(x, i, j) - w); break;
      case 'breite': { const u = seite(x0[px(j)] - x0[px(i)]); dazu(vp(i, j), x => u * (x[px(j)] - x[px(i)]) - w); break; }
      case 'hoehe': { const u = seite(x0[py(j)] - x0[py(i)]); dazu(vp(i, j), x => u * (x[py(j)] - x[py(i)]) - w); break; }
      case 'linienabstand': { const u = seite(neben(x0, i, j)); dazu([...vp(i), ...ve(j)], x => u * neben(x, i, j) - w); break; }
      case 'radius': dazu(ve(i), x => radius(x, i) - w); break;
      case 'winkel': { const [a, c] = schenkel(s, i, j), z = w * Math.PI / 180; dazu([...ve(i), ...ve(j)], x => { const d = ri(x, i), e = ri(x, j), sx = a * c; return Math.abs(Math.atan2(sx * (d[0] * e[1] - d[1] * e[0]), sx * (d[0] * e[0] + d[1] * e[1]))) - z; }); break; }
    }
  });
  return g;
}
/** Haben zwei Linien eine gemeinsame Ecke, zählt der Winkel von dort aus. Sonst gilt die Zeichenrichtung. */
export function schenkel(s: ISkizze, i: number, j: number): [number, number] {
  const a = s.elemente[i].p, b = s.elemente[j].p;
  for (const u of [0, 1]) for (const v of [0, 1]) if (a[u] === b[v]) return [u ? -1 : 1, v ? -1 : 1];
  return [1, 1];
}
/** Die Werte, an denen der Löser drehen darf */
function freie(s: ISkizze): number[] {
  const fest = new Set([0, ...s.bedingungen.filter(b => b.art === 'fest').map(b => b.a[0])]), v: number[] = [];
  s.punkte.forEach((_, i) => { if (!fest.has(i)) v.push(2 * i, 2 * i + 1); });
  s.elemente.forEach((e, i) => { if (e.art === 'kreis') v.push(2 * s.punkte.length + i); });
  return v;
}
function ableiten(g: IGleichung[], x: Float64Array, platz: Map<number, number>, n: number): Float64Array[] {
  const h = 1e-6;
  return g.map(q => {
    const z = new Float64Array(n);
    for (const v of q.v) { const k = platz.get(v); if (k === undefined) continue; const alt = x[v]; x[v] = alt + h; const a = q.f(x); x[v] = alt - h; const b = q.f(x); x[v] = alt; z[k] = (a - b) / (2 * h); }
    return z;
  });
}
/** Löst A·y = b für eine symmetrische Matrix, A wird dabei überschrieben. */
function gauss(A: Float64Array[], b: Float64Array): Float64Array {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    const d = A[i][i] || 1e-30;
    for (let k = i + 1; k < n; k++) { const f = A[k][i] / d; if (!f) continue; for (let j = i; j < n; j++) A[k][j] -= f * A[i][j]; b[k] -= f * b[i]; }
  }
  for (let i = n - 1; i >= 0; i--) { let w = b[i]; for (let j = i + 1; j < n; j++) w -= A[i][j] * b[j]; b[i] = w / (A[i][i] || 1e-30); }
  return b;
}
export const GENAU = 1e-7;
const groesster = (r: Float64Array): number => r.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
function rechnen(s: ISkizze, x: Float64Array, zaeh: Set<number>): boolean {
  const g = gleichungen(s), frei = freie(s), n = frei.length, platz = new Map(frei.map((v, i) => [v, i]));
  const fehler = (q: Float64Array) => Float64Array.from(g.map(e => e.f(q))), summe = (r: Float64Array) => r.reduce((a, v) => a + v * v, 0);
  const gewicht = frei.map(v => zaeh.has(v) ? 1e-3 : 1);
  // Mehr als die halbe Größe der Skizze geht kein Schritt, sonst klappt etwas um.
  const weit = Math.max(3, groesster(x) / 2);
  let r = fehler(x), daempf = 1e-9;
  for (let runde = 0; runde < 60; runde++) {
    if (groesster(r) < 1e-10) return true;
    if (!n) break;
    const J = ableiten(g, x, platz, n);
    let besser = false;
    for (let versuch = 0; versuch < 12 && !besser; versuch++) {
      const A = J.map((a, i) => Float64Array.from(J, (b, k) => { let w = i === k ? daempf : 0; for (let c = 0; c < n; c++) if (a[c] && b[c]) w += a[c] * b[c] * gewicht[c]; return w; }));
      const y = gauss(A, r.slice()), neu = x.slice();
      let lang = 0;
      const d = frei.map((_, c) => { let w = 0; for (let i = 0; i < g.length; i++) w += J[i][c] * y[i]; w *= gewicht[c]; lang = Math.max(lang, Math.abs(w)); return w; });
      const f = lang > weit ? weit / lang : 1;
      frei.forEach((v, c) => { neu[v] -= d[c] * f; });
      const q = fehler(neu);
      if (summe(q) < summe(r)) { x.set(neu); r = q; besser = true; daempf = Math.max(1e-12, daempf / 10); } else daempf = Math.max(daempf * 20, 1e-8);
    }
    if (!besser) break;
  }
  return groesster(r) < GENAU;
}
/** Kein Strich darf auf null schrumpfen, sonst wäre jede Richtung recht. */
const entartet = (s: ISkizze): boolean => s.elemente.some(e => { const [a, b, c] = e.p.map(i => s.punkte[i]); return e.art === 'kreis' ? e.r < 1e-3 : Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-3 || (e.art === 'bogen' && Math.hypot(c[0] - b[0], c[1] - b[1]) < 1e-3); });

/** bewegt: neue Orte, von denen aus gesucht wird, etwa beim Ziehen mit der Maus. Diese Punkte geben zuletzt nach. */
export function loesen(s: ISkizze, bewegt: { punkte?: Map<number, V2>; radius?: [number, number] } = {}): ISkizze | null {
  const x = packen(s), frei = new Set(freie(s)), zaeh = new Set<number>();
  for (const [i, q] of bewegt.punkte ?? []) for (const k of [0, 1]) if (frei.has(2 * i + k)) { x[2 * i + k] = q[k]; zaeh.add(2 * i + k); }
  if (bewegt.radius) { const v = 2 * s.punkte.length + bewegt.radius[0]; if (frei.has(v)) { x[v] = bewegt.radius[1]; zaeh.add(v); } }
  if (!rechnen(s, x, zaeh)) return null;
  const neu = auspacken(s, x);
  return entartet(neu) ? null : neu;
}
/** Ein Maß ändern. Große Sprünge gehen in kleinen Schritten, damit nichts umklappt. */
export function messen(s: ISkizze, nr: number, wert: number): ISkizze | null {
  const von = s.bedingungen[nr].wert;
  let q: ISkizze | null = s;
  for (let i = 1; i <= 8 && q; i++) { const b = q.bedingungen.slice(); b[nr] = { ...b[nr], wert: i === 8 ? wert : von + (wert - von) * i / 8 }; q = loesen({ ...q, bedingungen: b }); }
  if (q) return q;
  const b = s.bedingungen.slice(); b[nr] = { ...b[nr], wert };
  return loesen({ ...s, bedingungen: b });
}

export interface IAnalyse { freiheiten: number; fest: boolean[]; festesElement: boolean[]; ueberzaehlig: Set<number>; richtungen: Float64Array[] }
/** Wie viele Bewegungen bleiben übrig, und was davon betrifft welchen Punkt? */
export function analysieren(s: ISkizze): IAnalyse {
  const g = gleichungen(s), x = packen(s), frei = freie(s), n = frei.length, J = ableiten(g, x, new Map(frei.map((v, i) => [v, i])), n);
  const zeilen: Float64Array[] = [], stuetze: number[] = [], ueberzaehlig = new Set<number>();
  J.forEach((a, i) => {
    zeilen.forEach((z, k) => { const f = a[stuetze[k]]; if (f) for (let c = 0; c < n; c++) a[c] -= f * z[c]; });
    let p = 0;
    for (let c = 1; c < n; c++) if (Math.abs(a[c]) > Math.abs(a[p])) p = c;
    if (!n || Math.abs(a[p]) < 1e-5) { if (g[i].nr >= 0) ueberzaehlig.add(g[i].nr); return; }
    const d = a[p];
    for (let c = 0; c < n; c++) a[c] /= d;
    zeilen.forEach(z => { const f = z[p]; if (f) for (let c = 0; c < n; c++) z[c] -= f * a[c]; });
    zeilen.push(a); stuetze.push(p);
  });
  const offen = Array.from({ length: n }, (_, c) => c).filter(c => !stuetze.includes(c));
  const richtungen = offen.map(c => { const v = new Float64Array(x.length); v[frei[c]] = 1; zeilen.forEach((z, k) => { v[frei[stuetze[k]]] = Math.abs(z[c]) < 1e-9 ? 0 : -z[c]; }); return v; });
  const ruht = (v: number) => richtungen.every(r => Math.abs(r[v]) < 1e-6), N = s.punkte.length;
  const fest = s.punkte.map((_, i) => ruht(2 * i) && ruht(2 * i + 1));
  return { freiheiten: offen.length, fest, festesElement: s.elemente.map((e, i) => e.p.every(p => p < 0 || fest[p]) && ruht(2 * N + i)), ueberzaehlig, richtungen };
}
/** Die Skizze ein Stück in eine noch freie Richtung schieben */
export function wackeln(s: ISkizze, richtung: Float64Array, weite: number): ISkizze {
  const x = packen(s), m = groesster(richtung) || 1;
  x.forEach((_, i) => { x[i] += richtung[i] / m * weite; });
  return rechnen(s, x, new Set()) ? auspacken(s, x) : s;
}

export const hatMass = (b: IBedingung): boolean => !!BEDINGUNGEN[b.art]?.mass;
/** Was ein Maß gerade misst */
export function gemessen(s: ISkizze, b: IBedingung): number {
  const x = packen(s), [q] = gleichungen({ ...s, elemente: s.elemente, bedingungen: [{ ...b, wert: 0 }] }).filter(g => g.nr === 0);
  const v = q ? Math.abs(q.f(x)) : 0;
  return b.art === 'winkel' ? v * 180 / Math.PI : v;
}
export type Antwort = { s: ISkizze } | { nein: 'doppelt' | 'widerspruch'; mit: number[] };
/** Setzt eine Bedingung, wenn sie zu den anderen passt. Sonst bleibt alles, wie es war. */
export function bedingen(s: ISkizze, b: IBedingung): Antwort {
  const neu = { ...s, bedingungen: [...s.bedingungen, b] }, l = loesen(neu);
  if (l) {
    if (b.art !== 'fest' && analysieren(l).ueberzaehlig.has(l.bedingungen.length - 1)) return { nein: 'doppelt', mit: [] };
    return { s: l };
  }
  // Wer steht im Weg? Ohne welche der anderen ginge es?
  const mit = s.bedingungen.map((_, i) => i).filter(i => loesen({ ...neu, bedingungen: neu.bedingungen.filter((_, j) => j !== i) }));
  return { nein: 'widerspruch', mit: mit.slice(0, 4) };
}

/** Legt alles Übrige fest: erst was die Zeichnung ohnehin zeigt (waagerecht, tangential, gleich), dann Maße, bis nichts mehr beweglich ist. */
export function bestimmen(s: ISkizze, rundung = 0.01): ISkizze {
  if (s.punkte.length > 60) return s;
  let q = s, frei = analysieren(s).freiheiten;
  const nahe = (a: number, b: number) => Math.abs(a - b) < 1e-6, nimm = (art: string, ...a: number[]): void => {
    if (!frei) return;
    const b: IBedingung = { art, a: [a[0], a[1] ?? -1, a[2] ?? -1], wert: 0 }, d = BEDINGUNGEN[art];
    if (!erlaubt(q, b)) return;
    if (d.mass) { const v = gemessen(q, b); b.wert = Math.max(rundung, +(Math.round(v / rundung) * rundung).toFixed(6)); if (v < 1e-6) return; }
    const r = bedingen(q, b);
    if (!('s' in r)) return;
    const f = analysieren(r.s).freiheiten;
    if (f < frei) { q = r.s; frei = f; }
  };
  const E = s.elemente, P = s.punkte, linien = E.flatMap((e, i) => e.art === 'linie' ? [i] : []), rund = E.flatMap((e, i) => e.art === 'linie' ? [] : [i]), r = (i: number) => E[i].art === 'kreis' ? E[i].r : Math.hypot(P[E[i].p[1]][0] - P[E[i].p[0]][0], P[E[i].p[1]][1] - P[E[i].p[0]][1]);
  for (const i of linien) { const [a, b] = E[i].p; if (nahe(P[a][1], P[b][1])) nimm('waagerecht', i); else if (nahe(P[a][0], P[b][0])) nimm('lotrecht', i); }
  for (const i of linien) for (const j of rund) if (E[j].art === 'bogen' && E[i].p.slice(0, 2).some(p => E[j].p.slice(1).includes(p)) && gemessen(s, { art: 'tangente', a: [i, j, -1], wert: 0 }) < 1e-4) nimm('tangente', i, j);
  rund.forEach((j, n) => { const i = rund.slice(0, n).find(k => nahe(r(k), r(j))); if (i === undefined) nimm('radius', j); else nimm('gleich', i, j); });
  const erste = P.findIndex((_, i) => i > 0 && E.some(e => e.p.includes(i)));
  const lage = (p: number) => { nimm(nahe(P[p][0], 0) ? 'uebereinander' : 'breite', 0, p); nimm(nahe(P[p][1], 0) ? 'hoehengleich' : 'hoehe', 0, p); };
  for (const i of rund) lage(E[i].p[0]);
  if (erste > 0) lage(erste);
  for (const i of linien) nimm('laenge', i);
  P.forEach((_, i) => { if (i) lage(i); });
  return q;
}

/* ---------- Ändern ---------- */
/** Nimmt Elemente, Bedingungen und lose Punkte heraus und nummeriert alles neu. */
export function entfernen(s: ISkizze, elemente: Set<number>, bedingungen: Set<number>, punkte: Set<number> = new Set()): ISkizze {
  const e1 = s.elemente.map((e, i) => !elemente.has(i) && !e.p.some(p => p > 0 && punkte.has(p))), gebraucht = new Set([0, ...s.elemente.flatMap((e, i) => e1[i] ? e.p.filter(p => p >= 0) : [])]);
  const np: number[] = [], ne: number[] = [], P: V2[] = [], E: IElement[] = [];
  s.punkte.forEach((p, i) => { np[i] = gebraucht.has(i) ? P.push(p) - 1 : -1; });
  s.elemente.forEach((e, i) => { ne[i] = e1[i] ? E.push({ ...e, p: e.p.map(p => p < 0 ? -1 : np[p]) as Bezug }) - 1 : -1; });
  const B = s.bedingungen.flatMap((b, i): IBedingung[] => {
    if (bedingungen.has(i)) return [];
    const n = BEDINGUNGEN[b.art].nimmt[0], a = b.a.map((v, k) => n[k] ? n[k] === 'p' ? np[v] : ne[v] : -1) as Bezug;
    return n.every((_, k) => a[k] >= 0) ? [{ ...b, a }] : [];
  });
  return { punkte: P, elemente: E, bedingungen: B };
}
/** Zwei Punkte werden einer. Der mit der kleineren Nummer bleibt. */
export function vereinen(s: ISkizze, a: number, b: number): ISkizze | null {
  const [bleibt, geht] = a < b ? [a, b] : [b, a], um = (p: number) => p === geht ? bleibt : p;
  const q: ISkizze = { punkte: s.punkte, elemente: s.elemente.map(e => ({ ...e, p: e.p.map(um) as Bezug })), bedingungen: s.bedingungen.map(b0 => { const n = BEDINGUNGEN[b0.art].nimmt[0]; return { ...b0, a: b0.a.map((v, k) => n[k] === 'p' ? um(v) : v) as Bezug }; }) };
  if (q.elemente.some(e => { const p = e.p.filter(v => v >= 0); return new Set(p).size < p.length; })) return null;
  const l = loesen({ ...q, bedingungen: q.bedingungen.filter(b0 => erlaubt(q, b0)) });
  return l && entfernen(l, new Set(), new Set());
}

/* ---------- Umriss ---------- */
/** Kreise und Bögen werden für den Körper zu feinen Vielecken. */
export const TEILUNG = 96;
export function strecke(s: ISkizze, e: IElement): V2[] {
  const [a, b, c] = e.p.map(i => s.punkte[i]);
  if (e.art === 'linie') return [a, b];
  const r = e.art === 'kreis' ? e.r : Math.hypot(b[0] - a[0], b[1] - a[1]), von = e.art === 'kreis' ? 0 : Math.atan2(b[1] - a[1], b[0] - a[0]);
  let w = 2 * Math.PI;
  if (e.art === 'bogen') { w = Math.atan2(c[1] - a[1], c[0] - a[0]) - von; while (w <= 1e-9) w += 2 * Math.PI; }
  const n = Math.max(4, Math.ceil(TEILUNG * w / (2 * Math.PI))), l = Array.from({ length: n + 1 }, (_, i): V2 => [a[0] + r * Math.cos(von + w * i / n), a[1] + r * Math.sin(von + w * i / n)]);
  if (e.art === 'kreis') l.pop(); else { l[0] = b; l[n] = c; }
  return l;
}
export interface IUmriss { ringe: V2[][]; offen: number[]; verzweigt: number[]; kette: V2[] | null; ringKette: boolean }
/** Hängt die Striche aneinander. ringe sind geschlossen, kette ist ein einzelner offener oder geschlossener Zug. */
export function umriss(s: ISkizze): IUmriss {
  const e = s.elemente.filter(x => !x.hilf), ringe: V2[][] = e.filter(x => x.art === 'kreis').map(x => strecke(s, x)), zuege = e.filter(x => x.art !== 'kreis');
  const ende = (x: IElement): V2 => x.art === 'linie' ? [x.p[0], x.p[1]] : [x.p[1], x.p[2]], an = new Map<number, number[]>();
  zuege.forEach((x, i) => ende(x).forEach(p => an.set(p, [...an.get(p) ?? [], i])));
  const offen = [...an].filter(([, l]) => l.length === 1).map(([p]) => p), verzweigt = [...an].filter(([, l]) => l.length > 2).map(([p]) => p), weg = new Set<number>(), ketten: { p: V2[]; zu: boolean }[] = [];
  const gehen = (i: number, p: number) => {
    const start = p, l: V2[] = [s.punkte[p]];
    for (let jetzt: number | undefined = i; jetzt !== undefined;) {
      weg.add(jetzt);
      const x: IElement = zuege[jetzt], q = strecke(s, x), [a, b] = ende(x);
      l.push(...(p === a ? q : q.slice().reverse()).slice(1));
      p = p === a ? b : a;
      jetzt = verzweigt.includes(p) ? undefined : an.get(p)!.find(k => !weg.has(k));
    }
    const zu = p === start;
    if (zu) l.pop();
    ketten.push({ p: l, zu });
  };
  for (const p of [...offen, ...verzweigt]) for (const i of an.get(p)!) if (!weg.has(i)) gehen(i, p);
  zuege.forEach((x, i) => { if (!weg.has(i)) gehen(i, ende(x)[0]); });
  ringe.push(...ketten.filter(k => k.zu && k.p.length > 2).map(k => k.p));
  const eine = ketten.length + ringe.length - ketten.filter(k => k.zu).length === 1 && !verzweigt.length;
  return { ringe, offen, verzweigt, kette: eine ? ketten[0]?.p ?? ringe[0] : null, ringKette: eine && (ketten[0]?.zu ?? true) };
}
