/** Kleine Bausteine für Oberfläche und Rechnen */
export type V2 = [number, number];
export type V3 = [number, number, number];

type Kind = Node | string | null | undefined | false;
/** el('button.knopf', { type: 'button', onclick }, 'Text'). Texte werden nie als HTML gelesen. */
export function el<K extends keyof HTMLElementTagNameMap>(art: K | `${K}.${string}`, angaben?: Record<string, unknown> | null, ...kinder: Kind[]): HTMLElementTagNameMap[K] {
  const [name, ...klassen] = art.split('.');
  const e = document.createElement(name) as HTMLElementTagNameMap[K];
  if (klassen.length) e.className = klassen.join(' ');
  for (const [k, v] of Object.entries(angaben ?? {})) {
    if (v === undefined || v === false) continue;
    if (k in e && !k.startsWith('aria') && k !== 'list') (e as unknown as Record<string, unknown>)[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  e.append(...kinder.filter((k): k is Node | string => !!k || k === ''));
  return e;
}
const SVG = 'http://www.w3.org/2000/svg';
export function svg(name: string, angaben: Record<string, string | number | undefined> = {}, ...kinder: (Node | string)[]): SVGElement {
  const e = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(angaben)) if (v !== undefined) e.setAttribute(k, String(v));
  e.append(...kinder);
  return e;
}
/** Liniensymbol, 24 × 24. Der Pfad kommt immer aus dem eigenen Code. */
export const zeichen = (pfad: string): SVGElement => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'zeichen' }, svg('path', { d: pfad }));

export const de = (v: number, stellen = 2): string => (Math.abs(v) < 0.5 * 10 ** -stellen ? 0 : v).toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
/** So genau wie nötig: 12 | 1,25 */
export const kurz = (v: number, stellen = 2): string => (Math.abs(v) < 0.5 * 10 ** -stellen ? 0 : v).toLocaleString('de-DE', { maximumFractionDigits: stellen });
export const bytes = (b: number): string => b < 1000 ? `${Math.round(b)} Byte` : b < 1e6 ? `${de(b / 1000, b < 1e4 ? 1 : 0)} KB` : `${de(b / 1e6, 1)} MB`;
export const rund = (v: number, raster: number): number => +(Math.round(v / raster) * raster).toFixed(6);
export const klemme = (v: number, von: number, bis: number): number => Math.min(bis, Math.max(von, v));
export const bogen = (grad: number): number => grad * Math.PI / 180;

export const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const plus = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mal = (a: V3, f: number): V3 => [a[0] * f, a[1] * f, a[2] * f];
export const punkt = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const kreuz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const betrag = (a: V3): number => Math.hypot(...a);
export const einheit = (a: V3): V3 => mal(a, 1 / (betrag(a) || 1));
export const abstand = (a: V3, b: V3): number => betrag(minus(a, b));

/** Fläche eines ebenen Vielecks mit Vorzeichen, positiv gegen den Uhrzeigersinn */
export const flaeche2 = (p: V2[]): number => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
export function schwerpunkt2(p: V2[]): V2 {
  let x = 0, y = 0;
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], k = a[0] * b[1] - b[0] * a[1]; x += (a[0] + b[0]) * k; y += (a[1] + b[1]) * k; });
  const f = 6 * flaeche2(p) || 1;
  return [x / f, y / f];
}
/** Kreuzen sich zwei Seiten, die nicht nebeneinander liegen? */
export function kreuztSich(p: V2[]): boolean {
  const seite = (a: V2, b: V2, c: V2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const auf = (a: V2, b: V2, c: V2) => Math.abs(seite(a, b, c)) < 1e-9 && Math.min(a[0], b[0]) - 1e-9 <= c[0] && c[0] <= Math.max(a[0], b[0]) + 1e-9 && Math.min(a[1], b[1]) - 1e-9 <= c[1] && c[1] <= Math.max(a[1], b[1]) + 1e-9;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const [a, b, c, d] = [p[i], p[(i + 1) % n], p[j], p[(j + 1) % n]];
      if (j === i + 1 || (i === 0 && j === n - 1)) {
        // Nachbarn dürfen sich nur in ihrer gemeinsamen Ecke treffen.
        const [aussen, gemeinsam, ziel] = j === i + 1 ? [a, b, d] : [b, a, c];
        if (auf(gemeinsam, ziel, aussen) || auf(aussen, gemeinsam, ziel)) return true;
        continue;
      }
      if (seite(a, b, c) * seite(a, b, d) < 0 && seite(c, d, a) * seite(c, d, b) < 0) return true;
      if (auf(a, b, c) || auf(a, b, d) || auf(c, d, a) || auf(c, d, b)) return true;
    }
  }
  return false;
}

export function laden(name: string, inhalt: BlobPart, art: string): void {
  const a = el('a', { href: URL.createObjectURL(new Blob([inhalt], { type: art })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const wenigBewegung = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
