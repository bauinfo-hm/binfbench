/** Kurven aus wenigen Punkten: Linienzug, Bézier, B-Spline. Mit Konstruktion, Krümmung und Hindernissen. */
import { Brett } from '../brett.ts';
import { el, klemme, kurz, type V2 } from '../helfer.ts';
import type { IStation } from '../station.ts';

interface Z { art: string; punkte: V2[]; t: number; konstruktion: boolean; kamm: boolean; hindernisse: [number, number, number][] }
const mix = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** Alle Zwischenstufen nach de Casteljau, die letzte ist der Punkt auf der Kurve */
export function stufen(p: V2[], t: number): V2[][] { const s = [p]; while (s.at(-1)!.length > 1) { const l = s.at(-1)!; s.push(l.slice(1).map((q, i) => mix(l[i], q, t))); } return s; }
/** Kubischer B-Spline mit festgehaltenen Enden (de Boor) */
export function bspline(p: V2[], u: number): V2 {
  const g = Math.min(3, p.length - 1), n = p.length - g, x = klemme(u, 0, 1) * n, k = Math.min(n - 1, Math.floor(x));
  const knoten = (i: number) => klemme(i - g, 0, n), d = Array.from({ length: g + 1 }, (_, j) => p[k + j]);
  for (let r = 1; r <= g; r++) for (let j = g; j >= r; j--) { const a = knoten(j + k), b = knoten(j + 1 + k + g - r); d[j] = mix(d[j - 1], d[j], b > a ? (x - a) / (b - a) : 0); }
  return d[g];
}
export function kurve(art: string, p: V2[], n = 240): V2[] {
  if (art === 'linienzug') return p;
  return Array.from({ length: n + 1 }, (_, i) => art === 'bezier' ? stufen(p, i / n).at(-1)![0] : bspline(p, i / n));
}
/** Krümmung an einem Punkt aus dem Kreis durch ihn und seine Nachbarn, mit Vorzeichen */
const kruemmung = (a: V2, b: V2, c: V2): number => {
  const k = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), l = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]) * Math.hypot(c[0] - a[0], c[1] - a[1]);
  return l > 1e-12 ? 2 * k / l : 0;
};

export const kurven: IStation<Z> = {
  id: 'kurven', titel: 'Kurven aus wenigen Punkten', kurz: 'Linienzug, Bézier und B-Spline ziehen, Radius und Krümmung sehen', flach: true,
  start: { art: 'bezier', punkte: [[4, 8], [14, 32], [34, 34], [46, 12]], t: 0.4, konstruktion: false, kamm: false, hindernisse: [] },
  muster: { hindernisse: [[0, 0, 1]] },
  felder: {
    art: { art: 'wahl', name: 'Art der Kurve', werte: { linienzug: 'Linienzug', bezier: 'Bézier', bspline: 'B-Spline' } },
    t: { art: 'regler', name: 'Stelle auf der Kurve', von: 0, bis: 1, schritt: 0.01 },
    konstruktion: { art: 'schalter', name: 'Zeigen, wie die Kurve entsteht' }, kamm: { art: 'schalter', name: 'Krümmung als Kamm zeigen' }
  },
  werte: { punkte: { name: 'Punkte' }, laenge: { name: 'Länge', einheit: 'm', stellen: 1 }, radius: { name: 'kleinster Radius', einheit: 'm', stellen: 1 }, beruehrt: { name: 'berührte Hindernisse' }, einfluss: { name: 'Einfluss des letzten Punkts', einheit: '%', stellen: 0 } },
  auf(h) {
    let gewaehlt = -1, letzter = () => undefined as void;
    const brett = new Brett('Kurve zum Ziehen', [0, 0, 50, 40], () => letzter());
    h.platz.append(brett.el);
    h.wahl('art');
    const reihe = h.eigenes(el('div.reihe'));
    h.knopf('Punkt dazu', () => { const p = structuredClone(h.z.punkte); if (p.length < 10) { const a = p.at(-2)!, b = p.at(-1)!; p.splice(-1, 0, [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)]); gewaehlt = p.length - 2; h.aendern({ punkte: p }); } }, 'M12 5v14M5 12h14', reihe);
    h.knopf('Punkt weg', () => { if (h.z.punkte.length > 3) { const p = h.z.punkte.slice(); p.splice(gewaehlt > 0 && gewaehlt < p.length - 1 ? gewaehlt : -2, 1); gewaehlt = -1; h.aendern({ punkte: p }); } }, 'M5 12h14', reihe);
    h.zahlen('laenge', 'radius');
    h.schalter('kamm'); h.schalter('konstruktion');
    const bau = h.eigenes(el('div'));
    h.regler('t', bau); h.abspielen('t', 'Kurve zeichnen lassen', 5, bau);
    h.nachher(z => { bau.hidden = !z.konstruktion || z.art !== 'bezier'; });
    h.satz(z => z.konstruktion ? z.art === 'bezier' ? `Jede Strecke wird an derselben Stelle geteilt (${kurz(z.t * 100, 0)} %). Die Teilungspunkte verbinden, wieder teilen, bis nur ein Punkt übrig ist. Mehr ist es nicht.` : z.art === 'bspline' ? 'Ein B-Spline setzt kurze Kurvenstücke ohne Knick aneinander. Fass einen Punkt an: Blau ist der Teil, auf den er wirkt.' : 'Ein Linienzug verbindet die Punkte gerade. An jeder Ecke ist der Radius null.' : '');
    h.satz((z, w) => gewaehlt < 0 ? 'Zieh an den Punkten. Blau ist dann der Teil der Kurve, der sich mitbewegt.' : z.art === 'bezier' && gewaehlt > 0 && gewaehlt < z.punkte.length - 1 ? 'Bei Bézier bewegt jeder Punkt die ganze Kurve.' : `Dieser Punkt wirkt auf ${kurz(w.einfluss ?? 0, 0)} % der Kurve.`, 'leise');
    return {
      zeigen(z, neu) {
        if (neu || gewaehlt >= z.punkte.length) gewaehlt = -1;
        const p = z.punkte, c = kurve(z.art, p), n = c.length - 1;
        const teil = (i: number): [number, number] => {
          if (z.art === 'bezier') return [0, n];
          if (z.art === 'linienzug') return [Math.max(0, i - 1), Math.min(n, i + 1)];
          const s = p.length - Math.min(3, p.length - 1);
          return [Math.max(0, i - 3) / s * n, Math.min(s, i + 1) / s * n].map(Math.round) as [number, number];
        };
        const laengen = c.slice(1).map((q, i) => Math.hypot(q[0] - c[i][0], q[1] - c[i][1])), laenge = laengen.reduce((a, b) => a + b, 0);
        const k = z.art === 'linienzug' ? [] : c.slice(2).map((q, i) => kruemmung(c[i], c[i + 1], q)), groesste = Math.max(0, ...k.map(Math.abs));
        const radius = z.art === 'linienzug' ? 0 : groesste > 1e-4 ? Math.min(9999, 1 / groesste) : 9999;
        const nah = (o: [number, number, number]) => c.slice(1).some((q, i) => { const a = c[i], d: V2 = [q[0] - a[0], q[1] - a[1]], l = d[0] ** 2 + d[1] ** 2, t = l ? klemme(((o[0] - a[0]) * d[0] + (o[1] - a[1]) * d[1]) / l, 0, 1) : 0; return Math.hypot(a[0] + d[0] * t - o[0], a[1] + d[1] * t - o[1]) < o[2]; });
        const getroffen = z.hindernisse.map(nah), [von, bis] = gewaehlt >= 0 ? teil(gewaehlt) : [0, -1];
        letzter = () => {
          const b = brett, o = [b.raster(5)];
          z.hindernisse.forEach((q, i) => o.push(b.kreis([q[0], q[1]], q[2] * b.mass, getroffen[i] ? 'hindernis getroffen' : 'hindernis')));
          if (z.kamm && k.length) {
            const f = 14 / Math.max(groesste, 0.02), spitzen = k.map((q, i): V2 => { const a = c[i], e = c[i + 2], l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1; return [c[i + 1][0] + (e[1] - a[1]) / l * q * f, c[i + 1][1] - (e[0] - a[0]) / l * q * f]; });
            o.push(b.linie([c[1], ...spitzen, c[n - 1]], 'kamm'));
            spitzen.forEach((s, i) => { if (i % 6 === 0) o.push(b.linie([c[i + 1], s], 'zinke')); });
            const e = k.reduce((m, q, i) => Math.abs(q) > Math.abs(k[m]) ? i : m, 0);
            o.push(b.kreis(c[e + 1], 5, 'eng'), b.text(c[e + 1], `engste Stelle: R = ${kurz(radius, 1)} m`, 'eng', 10, 22));
          }
          if (z.art !== 'linienzug') o.push(b.linie(p, 'geruest'));
          o.push(b.linie(c, 'kurve'));
          if (bis > von) o.push(b.linie(c.slice(von, bis + 1), 'kurve wirkt'));
          if (z.konstruktion && z.art === 'bezier') {
            const s = stufen(p, z.t);
            s.slice(1).forEach((l, i) => { if (l.length > 1) o.push(b.linie(l, `stufe s${i % 4}`)); l.forEach(q => o.push(b.kreis(q, l.length === 1 ? 8 : 4, l.length === 1 ? 'stift' : `stufe s${i % 4}`))); });
          }
          b.zeichnen(o, p.map((q, i) => ({
            id: `p${i}`, ort: q, name: `Punkt ${i + 1}`, text: String(i + 1), raster: 1, farbe: i === gewaehlt ? 'a' : '', gewaehlt: () => { gewaehlt = i; h.aendern({}); },
            bewegt: w => { gewaehlt = i; const m = h.z.punkte.slice(); m[i] = w; h.aendern({ punkte: m }); },
            weg: () => { if (h.z.punkte.length > 3) { const m = h.z.punkte.slice(); m.splice(i, 1); gewaehlt = -1; h.aendern({ punkte: m }); } }
          })));
        };
        letzter();
        return { punkte: p.length, laenge, radius, beruehrt: getroffen.filter(Boolean).length, einfluss: gewaehlt >= 0 ? (bis - von) / n * 100 : null };
      },
      zu() { brett.zu(); }
    };
  }
};
