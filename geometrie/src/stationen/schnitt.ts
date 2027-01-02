/** Vom Körper zur Zeichnung: Ein Grundriss ist ein waagerechter Schnitt durchs Modell */
import { Plane, Vector3 } from 'three';
import { Brett } from '../brett.ts';
import { el, flaeche2, kurz, svg, type V2, type V3 } from '../helfer.ts';
import { K, netz, rechnen, type INetz, type Koerper } from '../kern.ts';
import type { IStation } from '../station.ts';

interface Z { koerper: string; richtung: string; lage: number; abheben: boolean }
const q = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Koerper => K.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
/** Alle Körper stehen in einem Kasten, der bei 0 beginnt. mass ist seine Größe. */
const KOERPER: Record<string, { mass: V3; bauen(): Koerper }> = {
  haus: { mass: [8, 6, 5.2], bauen: () => {
    const waende = q(0, 0, 0, 8, 6, 2.8).subtract(q(0.3, 0.3, 0.2, 4.8, 5.7, 2.9)).subtract(q(5, 0.3, 0.2, 7.7, 3, 2.9)).subtract(q(5, 3.2, 0.2, 7.7, 5.7, 2.9));
    const offen = K.Manifold.union([q(1, -1, 0.2, 2, 1, 2.2), q(2.8, -1, 1.1, 4.2, 1, 2.2), q(5.6, -1, 1.5, 7, 1, 2.2), q(1.2, 5, 0.5, 3.8, 7, 2.3), q(5.6, 5, 1.1, 7, 7, 2.2), q(4.5, 1.2, 0.2, 5.2, 2.1, 2.2), q(4.5, 4, 0.2, 5.2, 4.9, 2.2)]);
    const first = (b: number, h: number, l0: number, l1: number, z0: number) => K.Manifold.extrude([[3 - b, 0], [3 + b, 0], [3, h]], l1 - l0).rotate([90, 0, 90]).translate([l0, 0, z0]);
    return waende.subtract(offen).add(first(3, 2.4, 0, 8, 2.8).subtract(first(2.55, 2.04, 0.3, 7.7, 2.8)));
  } },
  kugelbehaelter: { mass: [6, 6, 6], bauen: () => K.Manifold.sphere(3, 64).subtract(K.Manifold.sphere(2.6, 64)).translate([3, 3, 3]) },
  // Umrisse laufen gegen den Uhrzeiger, sonst entsteht ein leerer Körper.
  hohlkasten: { mass: [12, 9, 2.4], bauen: () => K.Manifold.extrude([[1.8, 1.9], [2.6, 0], [6.4, 0], [7.2, 1.9], [9, 2.1], [9, 2.4], [0, 2.4], [0, 2.1]], 12).subtract(K.Manifold.extrude([[2.9, 0.25], [6.1, 0.25], [6.75, 2.1], [2.25, 2.1]], 14).translate([0, 0, -1])).rotate([90, 0, 90]) }
};
const RICHTUNG: Record<string, { achse: number; blatt: [number, number]; name: string; normale: V3 }> = {
  z: { achse: 2, blatt: [0, 1], name: 'Grundriss', normale: [0, 0, -1] }, y: { achse: 1, blatt: [0, 2], name: 'Schnitt, Blick nach hinten', normale: [0, 1, 0] }, x: { achse: 0, blatt: [1, 2], name: 'Schnitt, Blick nach links', normale: [-1, 0, 0] }
};

export const schnitt: IStation<Z> = {
  id: 'schnitt', titel: 'Vom Körper zur Zeichnung', kurz: 'Ein Modell schneiden, Grundriss und Schnitt entstehen von selbst',
  start: { koerper: 'haus', richtung: 'z', lage: 70, abheben: false },
  felder: {
    koerper: { art: 'wahl', name: 'Körper', werte: { haus: 'Haus', hohlkasten: 'Brückenträger', kugelbehaelter: 'Kugelbehälter' } },
    richtung: { art: 'wahl', name: 'Schneiden', werte: { z: 'waagerecht', y: 'längs', x: 'quer' } },
    lage: { art: 'regler', name: 'Lage des Schnitts', einheit: '%', von: 1, bis: 99, schritt: 1 }, abheben: { art: 'schalter', name: 'Den abgeschnittenen Teil zeigen' }
  },
  werte: { hoehe: { name: 'Schnitt bei', einheit: 'm', stellen: 2 }, flaeche: { name: 'geschnittenes Material', einheit: 'm²', stellen: 2 }, stuecke: { name: 'getrennte Stücke' }, raeume: { name: 'geschlossene Umrisse innen' } },
  auf(h) {
    let letzter = () => undefined as void;
    h.platz.classList.add('geteilt', 'zeichnung-rechts');
    const brett = new Brett('Zeichnung', [0, 0, 1, 1], () => letzter());
    const name = el('p.brettname');
    brett.el.append(name); h.platz.append(brett.el);
    h.wahl('koerper'); h.wahl('richtung'); h.regler('lage'); h.abspielen('lage', 'Durchfahren', 6);
    h.zahlen('hoehe', 'flaeche', 'stuecke', 'raeume');
    h.schalter('abheben');
    h.satz(z => z.koerper !== 'haus' ? '' : z.richtung === 'z' ? 'Grundrisse schneidet man meist etwa einen Meter über dem Boden. So sind Türen und Fenster zu sehen.' : 'Im Schnitt siehst du Geschosshöhe, Brüstung und Dach.');
    h.satz(() => 'Gezeichnet hat hier niemand. Die Zeichnung ist eine Auswertung des Modells und ändert sich mit ihm.', 'leise');
    return {
      zeigen(z, neu) {
        const f = KOERPER[z.koerper], r = RICHTUNG[z.richtung], lage = f.mass[r.achse] * z.lage / 100, b = h.buehne;
        return rechnen(() => {
          const k = f.bauen(), n = netz(k), nn = new Vector3(...r.normale), ebene = new Plane(nn, r.normale[r.achse] * -lage);
          // slice schneidet nur waagerecht. Für die anderen Richtungen wird der Körper vorher gedreht.
          const flach = r.achse === 2 ? k : r.achse === 1 ? k.transform([1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1]) : k.transform([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]);
          const c = flach.slice(lage), poly = c.toPolygons() as V2[][], teile = c.decompose();
          const kappe: INetz = { ecken: [], dreiecke: [] };
          for (const t of teile) {
            const p = t.toPolygons() as V2[][], o = kappe.ecken.length;
            for (const d of K.triangulate(p as never) as unknown as V3[]) kappe.dreiecke.push([d[0] + o, d[1] + o, d[2] + o]);
            for (const e of p.flat()) { const v: V3 = [0, 0, 0]; v[r.blatt[0]] = e[0]; v[r.blatt[1]] = e[1]; v[r.achse] = lage - r.normale[r.achse] * 0.002 * -1; kappe.ecken.push(v); }
          }
          b.leeren(); b.grund(14, [f.mass[0] / 2, f.mass[1] / 2, 0]);
          b.koerper(n, { schnitt: ebene, innen: 'koerper' });
          if (kappe.dreiecke.length) b.koerper(kappe, { farbe: 'b', kanten: 'keine' });
          b.strecken(poly.flatMap(p => p.map((e, i): [V3, V3] => [e, p[(i + 1) % p.length]].map(w => { const v: V3 = [0, 0, 0]; v[r.blatt[0]] = w[0]; v[r.blatt[1]] = w[1]; v[r.achse] = lage; return v; }) as [V3, V3])), 'kante', 3);
          if (z.abheben) b.koerper(n, { schnitt: ebene.clone().negate(), farbe: 'a', durchsicht: 0.14, kanten: 'knick' });
          const g: V3 = [f.mass[0] / 2, f.mass[1] / 2, f.mass[2] / 2];
          g[r.achse] = lage; g[r.achse === 2 ? 0 : 2] = r.achse === 2 ? f.mass[0] + 0.8 : f.mass[2] + 0.6;
          b.setzeGriffe([{ id: 's', ort: g, name: 'Schnitt verschieben', text: '↕', farbe: 'b', frei: (['x', 'y', 'z'] as const)[r.achse], raster: f.mass[r.achse] / 100, bewegt: o => h.aendern({ lage: Math.min(99, Math.max(1, Math.round(o[r.achse] / f.mass[r.achse] * 100))) }) }]);
          b.fertig(neu);
          const [bx, by] = [f.mass[r.blatt[0]], f.mass[r.blatt[1]]];
          brett.setzeBereich([-1.6, -1.1, bx + 0.6, by + 0.6]);
          name.textContent = r.name;
          letzter = () => {
            brett.setzeBereich([-1.6, -1.1, bx + 0.6, by + 0.6]);
            const t = brett, mass = (a: V2, e: V2, l: number, quer: boolean) => [t.linie([a, e], 'massl'), t.text([(a[0] + e[0]) / 2, (a[1] + e[1]) / 2], `${kurz(l, 2)} m`, `klein mitte${quer ? ' quer' : ''}`, quer ? -8 : 0, quer ? 0 : 18)];
            t.zeichnen([t.raster(1), svg('path', { d: poly.map(p => t.weg(p, true)).join(''), class: 'geschnitten', 'fill-rule': 'evenodd' }), ...mass([0, -0.45], [bx, -0.45], bx, false), ...mass([-0.45, 0], [-0.45, by], by, true)]);
          };
          letzter();
          return { hoehe: lage, flaeche: c.area(), stuecke: teile.length, raeume: poly.filter(p => flaeche2(p) < 0).length };
        });
      },
      zu() { brett.zu(); }
    };
  }
};
