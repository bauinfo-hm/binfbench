/** Kleine Bilder für die Auswahl, schräg von oben gezeichnet */
import { svg, type V3 } from './helfer.ts';

type Art = 'k' | 'a' | 'b';
const P = (x: number, y: number, z: number): [number, number] => [160 + (x - y) * 17.3, 104 + (x + y) * 10 - z * 20];
const weg = (p: V3[], zu = true): string => p.map((q, i) => { const [x, y] = P(...q); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('') + (zu ? 'Z' : '');
const fl = (p: V3[], klasse: string) => svg('path', { d: weg(p), class: klasse });
const strich = (p: V3[], klasse = 'linie') => svg('path', { d: weg(p, false), class: klasse });
/** Kasten ab (x, y, z). Zu sehen sind oben, vorn links und vorn rechts. */
const kasten = (x: number, y: number, z: number, b: number, t: number, h: number, a: Art = 'k'): SVGElement[] => [
  fl([[x, y, z + h], [x + b, y, z + h], [x + b, y + t, z + h], [x, y + t, z + h]], `${a}1`), fl([[x, y + t, z], [x + b, y + t, z], [x + b, y + t, z + h], [x, y + t, z + h]], `${a}2`), fl([[x + b, y, z], [x + b, y + t, z], [x + b, y + t, z + h], [x + b, y, z + h]], `${a}3`)];
const punkt = (q: V3, klasse = 'ecke', r = 4) => { const [x, y] = P(...q); return svg('circle', { cx: x, cy: y, r, class: klasse }); };
const durch = (e: SVGElement): SVGElement => { e.classList.add('durch'); return e; };
const um = (n: number, r: number, z: number): V3[] => Array.from({ length: n }, (_, i) => [r * Math.cos(2 * Math.PI * i / n + 0.3), r * Math.sin(2 * Math.PI * i / n + 0.3), z]);
const saeule = (n: number, x: number, h: number): SVGElement[] => {
  const u = um(n, 1.15, 0).map((p): V3 => [p[0] + x, p[1] - x, 0]), aus: [number, SVGElement][] = [];
  u.forEach((p, i) => { const q = u[(i + 1) % n], mx = (p[0] + q[0]) / 2 - x, my = (p[1] + q[1]) / 2 + x; if (mx + my > -0.02) aus.push([mx - my, fl([p, q, [q[0], q[1], h], [p[0], p[1], h]], mx - my > 0.3 ? 'k3' : mx - my > -0.6 ? 'k2' : 'k1')]); });
  return [...aus.map(a => a[1]), fl(u.map((p): V3 => [p[0], p[1], h]), 'k1')];
};
const BILD: Record<string, () => SVGElement[]> = {
  netz: () => [...kasten(-1.2, -1.2, 0, 2.4, 2.4, 2.4), fl([[1.2, -1.2, 0], [1.2, 1.2, 0], [1.2, 1.2, 2.4], [1.2, -1.2, 2.4]], 'b1'), ...([[-1.2, 1.2, 0], [1.2, 1.2, 0], [1.2, -1.2, 0], [-1.2, 1.2, 2.4], [1.2, 1.2, 2.4], [1.2, -1.2, 2.4], [-1.2, -1.2, 2.4]] as V3[]).map(p => punkt(p))],
  rundung: () => [...saeule(6, -2.1, 3), ...saeule(28, 2.1, 3)],
  kurven: () => [svg('path', { d: 'M40 118L92 22L206 20L280 112', class: 'linie duenn' }), svg('path', { d: 'M40 118C92 22 206 20 280 112', class: 'linie dick' }), ...[[40, 118], [92, 22], [206, 20], [280, 112]].map(([x, y]) => svg('circle', { cx: x, cy: y, r: 6, class: 'ecke' }))],
  freiform: () => { const h = (x: number, y: number) => 1.1 + 1.5 * Math.exp(-((x + 0.4) ** 2 + (y - 0.2) ** 2) / 2.4), a: SVGElement[] = []; for (let x = -2; x < 2; x++) for (let y = -2; y < 2; y++) a.push(fl([[x, y, h(x, y)], [x + 1, y, h(x + 1, y)], [x + 1, y + 1, h(x + 1, y + 1)], [x, y + 1, h(x, y + 1)]], (h(x + 1, y) + h(x + 1, y + 1)) < (h(x, y) + h(x, y + 1)) ? 'k3' : 'k1')); return a; },
  ziehen: () => { const p: [number, number][] = [[-2.6, 0], [-0.8, 0], [-0.8, 0.5], [-2, 0.5], [-2, 2], [-2.6, 2]], o = (q: [number, number], y: number): V3 => [q[0] + 1.7, y, q[1]]; return [...p.map((q, i) => [q, p[(i + 1) % 6]] as const).filter(([q, r]) => r[1] > q[1] || r[0] < q[0]).reverse().map(([q, r]) => fl([o(q, -2.2), o(r, -2.2), o(r, 1.6), o(q, 1.6)], r[1] > q[1] ? 'k3' : 'k1')), fl(p.map(q => o(q, 1.6)), 'b1')]; },
  verbinden: () => [...kasten(-2.4, -0.3, 0, 4.8, 0.7, 2.9), fl([[-0.9, 0.4, 0.8], [0.9, 0.4, 0.8], [0.9, 0.4, 2.1], [-0.9, 0.4, 2.1]], 'leer'), fl([[-0.9, 0.4, 0.8], [0.9, 0.4, 0.8], [0.9, -0.3, 0.8], [-0.9, -0.3, 0.8]], 'b1'), fl([[-0.9, 0.4, 0.8], [-0.9, -0.3, 0.8], [-0.9, -0.3, 2.1], [-0.9, 0.4, 2.1]], 'b2')],
  schnitt: () => [...kasten(-1.8, -1.6, 0, 3.6, 3.2, 1.2), fl([[-1.5, -1.3, 1.2], [1.5, -1.3, 1.2], [1.5, 1.3, 1.2], [-1.5, 1.3, 1.2]], 'leer'), fl([[-1.8, -1.6, 1.2], [1.8, -1.6, 1.2], [1.8, 1.6, 1.2], [-1.8, 1.6, 1.2], [-1.8, -1.6, 1.2], [-1.5, -1.3, 1.2], [-1.5, 1.3, 1.2], [1.5, 1.3, 1.2], [1.5, -1.3, 1.2], [-1.5, -1.3, 1.2]], 'b1'), ...kasten(-1.8, -1.6, 2.2, 3.6, 3.2, 0.9).map(durch)],
  bewegen: () => [...kasten(-3.3, -0.2, 0, 1.5, 1.1, 1).map(durch), strich([[-2, 0.6, 0], [0, 1.8, 0], [1.6, 0, 0]], 'linie strichel'), ...kasten(1.2, -1.5, 0, 1.1, 1.5, 1, 'a')],
  kette: () => [...kasten(-1.9, -1.5, 0, 3.8, 3, 0.3), ...kasten(-1.9, -1.5, 1.7, 3.8, 3, 0.3), ...kasten(-1.3, 0.9, 2, 2.6, 0.3, 1.3, 'b'), fl([[-0.5, 1.2, 2.4], [0.5, 1.2, 2.4], [0.5, 1.2, 3], [-0.5, 1.2, 3]], 'a1'), strich([[-1.9, 1.5, 0], [-1.9, 1.5, 1.7], [-1.3, 1.2, 2], [-0.5, 1.2, 2.4]], 'linie strichel')],
  exemplare: () => [...kasten(-2.6, -0.5, 0, 5.2, 0.6, 3.4), ...[0, 1, 2, 3].flatMap(i => [0.5, 2].map(z => fl([[-2.2 + i * 1.25, 0.1, z], [-1.5 + i * 1.25, 0.1, z], [-1.5 + i * 1.25, 0.1, z + 0.9], [-2.2 + i * 1.25, 0.1, z + 0.9]], 'a1')))],
  wand: () => [...kasten(-3.2, 0, 0, 2.5, 0.5, 2), strich([[-3.2, 0.9, 0], [-0.7, 0.9, 0]], 'mass'), ...kasten(1.2, -1.6, 0, 2.5, 0.5, 2), ...([[[1.2, -1.1, 0], [3.7, -1.1, 2]], [[3.7, -1.1, 0], [3.7, -1.6, 2]], [[1.2, -1.1, 2], [3.7, -1.6, 2]]] as V3[][]).map(p => strich(p)), ...([[1.2, -1.1, 0], [3.7, -1.1, 0], [3.7, -1.1, 2], [1.2, -1.1, 2], [3.7, -1.6, 2], [1.2, -1.6, 2], [3.7, -1.6, 0]] as V3[]).map(p => punkt(p))],
  treppe: () => [0, 1, 2, 3, 4, 5].flatMap(i => kasten(-2 + i * 0.7, -0.8, 0, 0.7, 1.6, 0.45 * (i + 1), i === 5 ? 'a' : 'k')),
  darstellungen: () => { const a: SVGElement[] = [...kasten(-4, 1.7, 0, 1.6, 1.6, 1.6)]; for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) a.push(...kasten(-0.8 + x * 0.55, -0.8 + y * 0.55, z * 0.55, 0.55, 0.55, 0.55, 'b')); let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 120; i++) { const f = i % 3, [u, v] = [r() * 1.6, r() * 1.6]; a.push(punkt(f === 0 ? [2.4 + u, -3.3 + v, 1.6] : f === 1 ? [2.4 + u, -1.7, v] : [4, -3.3 + u, v], 'streu', 1.6)); } return a; },
  skizze: () => [svg('path', { d: 'M70 118V52A42 34 0 0 1 154 52V118Z', class: 'b1', style: 'fill-opacity:.35' }), svg('path', { d: 'M70 128H154M70 124v8M154 124v8M58 118V52M54 118h8M54 52h8', class: 'linie' }), ...[[70, 118], [154, 118], [70, 52], [154, 52], [112, 52]].map(([x, y]) => svg('circle', { cx: x, cy: y, r: 5, class: 'ecke' })), svg('path', { d: 'M174 84h20M188 78l6 6-6 6', class: 'linie' }), svg('path', { d: 'M214 118V74A26 24 0 0 1 266 74V118Z', class: 'b1' }), svg('path', { d: 'M266 118L288 104V60A26 24 0 0 0 246 42L226 54A26 24 0 0 1 266 74Z', class: 'b3' })],
  ki: () => [svg('path', { d: 'M28 30H132V82H66L48 98V82H28Z', class: 'leer' }), svg('path', { d: 'M42 46H118M42 58H104M42 70H84', class: 'linie' }), svg('path', { d: 'M164 40l5 15 15 5-15 5-5 15-5-15-15-5 15-5z', class: 'a1' }), ...kasten(3.1, -3.1, -.6, 2.6, 1.5, .4, 'a'), ...kasten(3.3, -2.9, -.2, .3, 1.1, 2.4, 'a')],
  werkstatt: () => [...kasten(-2, -1.4, 0, 4, 2.8, 0.7), ...kasten(-1.5, -0.9, 0.7, 1.6, 1.8, 1.5, 'a'), ...kasten(0.7, -0.5, 0.7, 0.9, 0.9, 2.4, 'b')]
};
export const bild = (station: string, raetsel = false): SVGElement => svg('svg', { viewBox: '0 0 320 150', 'aria-hidden': 'true', class: 'vorschau' }, ...(raetsel ? [...kasten(-2.2, -0.6, 0, 1.4, 1.2, 2.4, 'a'), ...kasten(-0.8, -0.6, 1.6, 2, 1.2, 0.8).map(durch), ...kasten(1.2, -0.6, 0, 1.2, 1.2, 2.4).map(durch)] : (BILD[station] ?? BILD.werkstatt)()));
