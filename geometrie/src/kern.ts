/** Der Rechenkern für Körper: manifold-3d (WebAssembly). Was hier herauskommt, ist immer geschlossen und hat ein Volumen. */
import Module from 'manifold-3d/manifold.js';
import type { CrossSection, Manifold, ManifoldToplevel, Mesh } from 'manifold-3d/manifold.js';
import wasm from 'manifold-3d/manifold.wasm?url';
import { kreuz, minus, punkt, type V2, type V3 } from './helfer.ts';

export type Koerper = Manifold;
export type Flaeche = CrossSection;
/** Ein Netz: Ecken, dazu je Dreieck drei Nummern. herkunft nennt je Dreieck den Körper, aus dem es stammt. */
export interface INetz { ecken: V3[]; dreiecke: V3[]; herkunft?: number[] }

export let K: ManifoldToplevel;
let offen: { delete(): void }[] = [];

export async function kernLaden(): Promise<void> {
  if (K) return;
  const k = await Module({ locateFile: () => wasm });
  k.setup();
  // Objekte im Speicher des Rechenkerns räumt JavaScript nicht auf. Deshalb merkt sich jeder Aufruf, was entsteht.
  for (const klasse of [k.Manifold, k.CrossSection] as unknown as Record<string, unknown>[]) {
    for (const ziel of [klasse, klasse.prototype as Record<string, unknown>]) {
      for (const name of Object.getOwnPropertyNames(ziel)) {
        const alt = Object.getOwnPropertyDescriptor(ziel, name);
        if (['constructor', 'delete', 'prototype', 'deleteLater', 'isDeleted', 'clone', 'isAliasOf'].includes(name) || typeof alt?.value !== 'function' || !alt.writable) continue;
        ziel[name] = function (this: unknown, ...a: unknown[]) {
          const e = alt.value.apply(this, a);
          for (const x of Array.isArray(e) ? e : [e]) if (x instanceof k.Manifold || x instanceof k.CrossSection) offen.push(x);
          return e;
        };
      }
    }
  }
  K = k;
}
let tiefe = 0;
/** Alle Körper, die in tun entstehen, sind danach wieder weg. Hinaus dürfen nur Zahlen und Netze. */
export function rechnen<T>(tun: () => T): T {
  tiefe++;
  try { return tun(); } finally {
    if (!--tiefe) { for (const o of new Set(offen)) { try { o.delete(); } catch { /* schon weg */ } } offen = []; }
  }
}

export function netz(k: Koerper): INetz {
  const m = k.getMesh(), n = m.numProp, ecken: V3[] = [], dreiecke: V3[] = [], herkunft: number[] = [];
  for (let i = 0; i < m.vertProperties.length; i += n) ecken.push([m.vertProperties[i], m.vertProperties[i + 1], m.vertProperties[i + 2]]);
  for (let i = 0; i < m.triVerts.length; i += 3) dreiecke.push([m.triVerts[i], m.triVerts[i + 1], m.triVerts[i + 2]]);
  for (let r = 0; r < m.runOriginalID.length; r++) for (let i = m.runIndex[r]; i < m.runIndex[r + 1]; i += 3) herkunft[i / 3] = m.runOriginalID[r];
  return { ecken, dreiecke, herkunft };
}
export function ausNetz(n: INetz): Koerper {
  const m = new K.Mesh({ numProp: 3, vertProperties: new Float32Array(n.ecken.flat()), triVerts: new Uint32Array(n.dreiecke.flat()) } as unknown as Mesh);
  const k = new K.Manifold(m);
  offen.push(k);
  return k;
}
/** Ein Umriss oder mehrere. Liegt einer in einem anderen, ist er ein Loch. */
export const profil = (p: V2[] | V2[][]): Flaeche => K.CrossSection.evenOdd(p as V2[][]);
export const volumen = (n: INetz): number => n.dreiecke.reduce((s, [a, b, c]) => s + punkt(n.ecken[a], kreuz(n.ecken[b], n.ecken[c])), 0) / 6;
export const oberflaeche = (n: INetz): number => n.dreiecke.reduce((s, [a, b, c]) => s + Math.hypot(...kreuz(minus(n.ecken[b], n.ecken[a]), minus(n.ecken[c], n.ecken[a]))), 0) / 2;

const zahl = (v: number): string => String(+v.toFixed(4));
export const alsObj = (n: INetz, name = 'Körper'): string => `# ${name}\n${n.ecken.map(e => `v ${e.map(zahl).join(' ')}`).join('\n')}\n${n.dreiecke.map(d => `f ${d.map(i => i + 1).join(' ')}`).join('\n')}\n`;
/** STL kennt keine gemeinsamen Ecken: je Dreieck 50 Byte, dazu 84 Byte Kopf. */
export const stlGroesse = (dreiecke: number): number => 84 + 50 * dreiecke;
export function alsStl(n: INetz): ArrayBuffer {
  const b = new ArrayBuffer(stlGroesse(n.dreiecke.length)), d = new DataView(b);
  d.setUint32(80, n.dreiecke.length, true);
  n.dreiecke.forEach((t, i) => {
    const e = t.map(j => n.ecken[j]), q = kreuz(minus(e[1], e[0]), minus(e[2], e[0])), l = Math.hypot(...q) || 1;
    [...q.map(v => v / l), ...e.flat()].forEach((v, j) => d.setFloat32(84 + i * 50 + j * 4, v, true));
  });
  return b;
}
