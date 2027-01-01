/**
 * Wo der Schnitt durch ein Bauteil geht, entsteht eine Fläche. Ohne sie sähe man in hohle Körper hinein.
 * Jedes Dreieck gibt höchstens eine Strecke, die Strecken eines Bauteils schließen sich zu Ringen.
 */
import { ShapeUtils, Vector2 } from 'three';

import type { ITeil } from './szene.ts';

type Ort = [number, number];
export interface ISchnittteil {
  /** Ecken der Flächen und der Umrisse in der Ebene, je zwei Zahlen */
  flaeche: number[];
  umriss: number[];
}
const NAH = 0.004; // Meter. So weit dürfen zwei Enden auseinanderliegen, die zusammengehören.

/** achse: 0, 1 oder 2 im Blickfeld (y oben). lage: Meter im Blickfeld */
export function schneiden(t: ITeil, achse: number, lage: number): ISchnittteil {
  const u = achse === 0 ? 1 : 0, v = achse === 2 ? 1 : 2, r: ISchnittteil = { flaeche: [], umriss: [] };
  for (const s of t.stuecke) {
    const p = s.block.netz.geometry.attributes.position.array as Float32Array, d = s.block.voll, strecken: [Ort, Ort][] = [];
    for (let i = s.start; i < s.start + s.anzahl; i += 3) {
      const e = [3 * d[i], 3 * d[i + 1], 3 * d[i + 2]], oben = e.map(k => p[k + achse] >= lage);
      if (oben[0] === oben[1] && oben[1] === oben[2]) {
        continue;
      }
      const enden: Ort[] = [];
      for (let k = 0; k < 3; k++) {
        if (oben[k] !== oben[(k + 1) % 3]) {
          // Immer von unten nach oben rechnen, dann treffen sich Nachbardreiecke genau.
          const [a, b] = oben[k] ? [e[(k + 1) % 3], e[k]] : [e[k], e[(k + 1) % 3]], f = (lage - p[a + achse]) / (p[b + achse] - p[a + achse]);
          enden.push([p[a + u] + f * (p[b + u] - p[a + u]), p[a + v] + f * (p[b + v] - p[a + v])]);
        }
      }
      if (Math.hypot(enden[0][0] - enden[1][0], enden[0][1] - enden[1][1]) > 1e-6) {
        strecken.push([enden[0], enden[1]]);
      }
    }
    strecken.forEach(([a, b]) => r.umriss.push(...a, ...b));
    fuellen(ringe(strecken), r.flaeche);
  }
  return r;
}

function ringe(strecken: [Ort, Ort][]): Ort[][] {
  const feld = (o: Ort) => [Math.floor(o[0] / NAH), Math.floor(o[1] / NAH)], je = new Map<string, number[]>(), frei = new Uint8Array(strecken.length).fill(1);
  strecken.forEach((s, i) => s.forEach(o => {
    const k = feld(o).join();
    je.get(k)?.push(i) ?? je.set(k, [i]);
  }));
  /** Die nächste freie Strecke, die an diesem Punkt anfängt oder aufhört */
  const weiter = (o: Ort): Ort | null => {
    const [x, y] = feld(o);
    let beste = -1, ende: Ort | null = null, weit = NAH;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of je.get(`${x + dx},${y + dy}`) ?? []) {
          if (frei[i]) {
            strecken[i].forEach((q, n) => {
              const w = Math.hypot(q[0] - o[0], q[1] - o[1]);
              if (w < weit) {
                [weit, beste, ende] = [w, i, strecken[i][1 - n]];
              }
            });
          }
        }
      }
    }
    if (beste >= 0) {
      frei[beste] = 0;
    }
    return ende;
  };
  const fertig: Ort[][] = [];
  strecken.forEach((s, i) => {
    if (!frei[i]) {
      return;
    }
    frei[i] = 0;
    const ring: Ort[] = [s[0]];
    for (let o: Ort | null = s[1]; o; o = weiter(o)) {
      ring.push(o);
    }
    const [a, z] = [ring[0], ring[ring.length - 1]];
    // Bleibt der Ring offen, ist der Körper nicht dicht. Dann gibt es nur den Umriss.
    if (ring.length > 3 && Math.hypot(a[0] - z[0], a[1] - z[1]) < NAH) {
      ring.pop();
      fertig.push(ring);
    }
  });
  return fertig;
}

const inhalt = (r: Ort[]) => r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0) / 2;
const innen = ([x, y]: Ort, r: Ort[]) => {
  let ja = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [a, b] = [r[i], r[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) {
      ja = !ja;
    }
  }
  return ja;
};

/** Ein Ring in einem Ring ist ein Loch, ein Ring im Loch wieder eine Fläche. */
function fuellen(alle: Ort[][], ziel: number[]): void {
  const folge = alle.map(r => ({ r, gross: Math.abs(inhalt(r)), tiefe: 0, loecher: [] as Ort[][] })).filter(x => x.gross > 1e-6).sort((a, b) => b.gross - a.gross);
  folge.forEach((x, i) => {
    const um = folge.slice(0, i).filter(y => innen(x.r[0], y.r));
    x.tiefe = um.length;
    if (um.length % 2) {
      um.find(y => y.tiefe === um.length - 1)?.loecher.push(x.r);
    }
  });
  const alsVektor = (r: Ort[]) => r.map(o => new Vector2(...o));
  for (const x of folge.filter(y => y.tiefe % 2 === 0)) {
    const aussen = alsVektor(x.r), loecher = x.loecher.map(alsVektor), punkte = [...aussen, ...loecher.flat()];
    ShapeUtils.triangulateShape(aussen, loecher).forEach(d => d.forEach(i => ziel.push(punkte[i].x, punkte[i].y)));
  }
}
