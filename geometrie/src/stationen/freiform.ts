/** Freiformfläche aus 16 Punkten, und was passiert, wenn man sie aus ebenen Scheiben bauen will */
import { Color } from 'three';
import { einheit, kreuz, kurz, minus, punkt, type V3 } from '../helfer.ts';
import { oberflaeche } from '../kern.ts';
import type { IStation } from '../station.ts';

interface Z { hoehen: number[]; teilung: number; scheiben: string; geruest: boolean; farbig: boolean }
const WEITE = 12, grund = (t: number) => [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
const ecke = (i: number, j: number, z: number): V3 => [i * WEITE / 3 - WEITE / 2, j * WEITE / 3 - WEITE / 2, z];
export const ort = (h: number[], u: number, v: number): V3 => { const a = grund(u), b = grund(v); let z = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) z += h[j * 4 + i] * a[i] * b[j]; return [u * WEITE - WEITE / 2, v * WEITE - WEITE / 2, z]; };
/** Wie weit die vierte Ecke aus der Ebene steht: der Abstand der beiden Diagonalen */
const verwindung = (a: V3, b: V3, c: V3, d: V3): number => { const q = kreuz(minus(c, a), minus(d, b)); return Math.hypot(...q) < 1e-9 ? 0 : Math.abs(punkt(minus(b, a), einheit(q))); };

export const freiform: IStation<Z> = {
  id: 'freiform', titel: 'Freie Flächen', kurz: 'Ein Dach aus 16 Punkten formen und in Scheiben teilen',
  start: { hoehen: [3, 3, 3, 3, 3, 6, 6, 3, 3, 6, 6, 3, 3, 3, 3, 3], teilung: 6, scheiben: 'vier', geruest: true, farbig: true },
  felder: {
    teilung: { art: 'regler', name: 'Scheiben je Seite', von: 1, bis: 30, schritt: 1 },
    scheiben: { art: 'wahl', name: 'Form der Scheiben', werte: { vier: 'Vierecke', drei: 'Dreiecke' } },
    geruest: { art: 'schalter', name: 'Punkte zum Ziehen' }, farbig: { art: 'schalter', name: 'Verwindung einfärben' }
  },
  werte: { scheibenzahl: { name: 'Scheiben' }, verwindung: { name: 'größte Verwindung', einheit: 'mm', stellen: 0, art: 'rot' }, flaeche: { name: 'Fläche', einheit: 'm²', stellen: 1 }, hoechster: { name: 'höchster Punkt', einheit: 'm', stellen: 2 }, groesse: { name: 'Kantenlänge etwa', einheit: 'm', stellen: 2 } },
  auf(h) {
    h.regler('teilung'); h.wahl('scheiben');
    h.zahlen('scheibenzahl', 'verwindung', 'flaeche', 'groesse');
    h.satz((z, w) => z.scheiben === 'drei' ? 'Drei Punkte liegen immer in einer Ebene. Dreiecke lassen sich deshalb immer aus ebenem Glas schneiden, dafür sind es doppelt so viele.' : (w.verwindung ?? 0) < 1 ? 'Diese Vierecke sind praktisch eben.' : `Die schlimmste Scheibe müsste um ${kurz(w.verwindung!, 0)} mm verbogen werden, damit sie passt.`);
    h.schalter('geruest'); h.schalter('farbig');
    h.satz(() => 'Die Fläche berührt nur die vier Eckpunkte. Alle anderen Punkte ziehen an ihr wie Magnete. Ein Volumen hat sie nicht: Sie ist unendlich dünn.', 'leise');
    h.buehne.setzeBlick([0.8, -1.5, 0.95]);
    return { zeigen(z, neu) {
      const b = h.buehne, n = z.teilung, e: V3[] = [], d: V3[] = [], w: number[] = [], kanten: [V3, V3][] = [], i = (x: number, y: number) => y * (n + 1) + x;
      for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) e.push(ort(z.hoehen, x / n, y / n));
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const q = [i(x, y), i(x + 1, y), i(x + 1, y + 1), i(x, y + 1)], v = verwindung(e[q[0]], e[q[1]], e[q[2]], e[q[3]]) * 1000;
        d.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); w.push(v, v);
        if (z.scheiben === 'drei') kanten.push([e[q[0]], e[q[2]]]);
      }
      for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) { if (x < n) kanten.push([e[i(x, y)], e[i(x + 1, y)]]); if (y < n) kanten.push([e[i(x, y)], e[i(x, y + 1)]]); }
      const drei = z.scheiben === 'drei', groesste = drei ? 0 : Math.max(...w), kalt = b.farbe('koerper'), heiss = b.farbe('rot');
      b.leeren(); b.grund(14);
      b.koerper({ ecken: e, dreiecke: d }, { kanten: 'keine', farben: k => z.farbig && !drei ? new Color().lerpColors(kalt, heiss, Math.min(1, w[k] / 60)) : 'koerper' });
      b.strecken(kanten, 'kante', 1.8);
      for (const [x, y] of [[0, 0], [3, 0], [0, 3], [3, 3]]) { const o = ecke(x, y, z.hoehen[y * 4 + x]); b.strecken([[[o[0], o[1], 0], o]], 'kante', 4); }
      if (z.geruest) {
        const g: [V3, V3][] = [], q = (x: number, y: number) => ecke(x, y, z.hoehen[y * 4 + x]);
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { if (x < 3) g.push([q(x, y), q(x + 1, y)]); if (y < 3) g.push([q(x, y), q(x, y + 1)]); }
        b.strecken(g, 'a', 1.6, { gestrichelt: true });
      }
      b.setzeGriffe(z.geruest ? z.hoehen.map((v, k) => ({ id: `h${k}`, ort: ecke(k % 4, Math.floor(k / 4), v), name: `Punkt ${k + 1}, Höhe`, frei: 'z' as const, raster: 0.25, farbe: 'a' as const, bewegt: (o: V3) => { const m = h.z.hoehen.slice(); m[k] = Math.min(12, Math.max(0, o[2])); h.aendern({ hoehen: m }); } })) : []);
      b.fertig(neu);
      return { scheibenzahl: drei ? 2 * n * n : n * n, verwindung: groesste, flaeche: oberflaeche({ ecken: e, dreiecke: d }), hoechster: Math.max(...e.map(p => p[2])), groesse: WEITE / n };
    } };
  }
};
