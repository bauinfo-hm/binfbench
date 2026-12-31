/** Zeichnet die Tabellen und ihre Fremdschlüssel. */
import type { ITabelle } from './texte.ts';

const NS = 'http://www.w3.org/2000/svg';
const ZEILE = 22;
const KOPF = 30;
const LUECKE_X = 90;
const LUECKE_Y = 28;

function s(art: string, werte: Record<string, string | number>, text?: string): SVGElement {
  const e = document.createElementNS(NS, art);
  for (const [k, v] of Object.entries(werte)) {
    e.setAttribute(k, String(v));
  }
  if (text !== undefined) {
    e.textContent = text;
  }
  return e;
}

export function diagramm(schema: ITabelle[], oeffnen: (tabelle: string) => void): SVGElement {
  const tabellen = schema.filter(t => !t.ansicht);
  const finden = (name: string) => tabellen.find(t => t.name.toLowerCase() === name.toLowerCase());
  // Tabellen stehen rechts von denen, auf die sie verweisen.
  const stufen = new Map<ITabelle, number>();
  const stufe = (t: ITabelle, weg: ITabelle[] = []): number => {
    if (!stufen.has(t)) {
      const ziele = t.verweise.map(v => finden(v.tabelle)).filter((z): z is ITabelle => !!z && z !== t && !weg.includes(z));
      stufen.set(t, ziele.length ? 1 + Math.max(...ziele.map(z => stufe(z, [...weg, t]))) : 0);
    }
    return stufen.get(t)!;
  };
  tabellen.forEach(t => stufe(t));
  const spalten: ITabelle[][] = [];
  if (tabellen.every(t => !t.verweise.length)) {
    const breit = Math.min(4, Math.ceil(Math.sqrt(tabellen.length)));
    tabellen.forEach((t, i) => (spalten[i % breit] ??= []).push(t));
  } else {
    tabellen.forEach(t => (spalten[stufen.get(t)!] ??= []).push(t));
  }

  const orte = new Map<ITabelle, { x: number; y: number; b: number; h: number }>();
  const breite = (t: ITabelle) =>
    Math.max(150, 30 + 8.2 * t.name.length, ...t.spalten.map(p => 62 + 7.2 * (p.name.length + p.typ.length)));
  let x = 20;
  let hoehe = 0;
  for (const gruppe of spalten.filter(Boolean)) {
    let y = 20;
    const b = Math.max(...gruppe.map(breite));
    for (const t of gruppe) {
      const h = KOPF + ZEILE * t.spalten.length + 6;
      orte.set(t, { x, y, b, h });
      y += h + LUECKE_Y;
    }
    hoehe = Math.max(hoehe, y);
    x += b + LUECKE_X;
  }
  const weite = x - LUECKE_X + 20;
  const svg = s('svg', { viewBox: `0 0 ${weite} ${hoehe}`, width: weite, height: hoehe, role: 'group', 'aria-label': 'Tabellen und ihre Beziehungen' });
  const marke = s('marker', { id: 'binf-sql-pfeil', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 8, markerHeight: 8, orient: 'auto' });
  marke.append(s('path', { d: 'M0 0L8 4L0 8z' }));
  svg.append(marke);

  for (const t of tabellen) {
    const { x, y, b, h } = orte.get(t)!;
    const g = s('g', { class: 'binf-sql-kasten', tabindex: 0, role: 'button', 'aria-label': `Tabelle ${t.name} öffnen` });
    g.append(s('rect', { x, y, width: b, height: h }), s('rect', { x, y, width: b, height: KOPF, class: 'kopf' }), s('text', { x: x + 10, y: y + 20, class: 'titel' }, t.name));
    t.spalten.forEach((p, i) => {
      const zeile = y + KOPF + ZEILE * i + 17;
      const fremd = t.verweise.some(v => v.von.toLowerCase() === p.name.toLowerCase());
      if (p.schluessel || fremd) {
        g.append(s('text', { x: x + 10, y: zeile, class: 'marke' }, p.schluessel ? 'PK' : 'FK'));
      }
      g.append(s('text', { x: x + 34, y: zeile }, p.name), s('text', { x: x + b - 10, y: zeile, class: 'typ', 'text-anchor': 'end' }, p.typ));
    });
    g.addEventListener('click', () => oeffnen(t.name));
    g.addEventListener('keydown', e => {
      if ((e as KeyboardEvent).key === 'Enter') {
        oeffnen(t.name);
      }
    });
    svg.append(g);
  }
  const mitte = (t: ITabelle, spalte: string | null) => {
    const i = t.spalten.findIndex(p => (spalte ? p.name.toLowerCase() === spalte.toLowerCase() : p.schluessel));
    return orte.get(t)!.y + KOPF + ZEILE * Math.max(0, i) + 12;
  };
  for (const t of tabellen) {
    for (const v of t.verweise) {
      const ziel = finden(v.tabelle);
      if (!ziel) {
        continue;
      }
      const a = orte.get(t)!;
      const b = orte.get(ziel)!;
      const y1 = mitte(t, v.von);
      const y2 = mitte(ziel, v.nach);
      const gleicheSpalte = a.x === b.x;
      const nachLinks = !gleicheSpalte && a.x > b.x;
      const x1 = nachLinks ? a.x : a.x + a.b;
      const x2 = gleicheSpalte || nachLinks ? b.x + b.b : b.x;
      const c1 = nachLinks ? x1 - 45 : x1 + 45;
      const c2 = gleicheSpalte || nachLinks ? x2 + 45 : x2 - 45;
      svg.append(s('path', { d: `M${x1} ${y1}C${c1} ${y1} ${c2} ${y2} ${x2} ${y2}`, class: 'linie', 'marker-end': 'url(#binf-sql-pfeil)' }));
    }
  }
  return svg;
}
