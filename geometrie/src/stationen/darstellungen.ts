/** Dieselbe Form als Netz, Würfelraster und Punktwolke. Ein Schnitt zeigt, was darin steckt. */
import { Plane, Vector3 } from 'three';
import { bytes, de, el, kreuz, minus, betrag, type V2, type V3 } from '../helfer.ts';
import { alsObj, K, netz, rechnen, type INetz, type Koerper } from '../kern.ts';
import type { IStation } from '../station.ts';

interface Z { form: string; art: string; feinheit: number; rauschen: number; offen: boolean }
const FORM: Record<string, () => Koerper> = {
  haus: () => K.Manifold.cube([4, 3, 2.4]).add(K.Manifold.extrude([[-0.3, 0], [3.3, 0], [1.5, 1.8]], 4.4).rotate([90, 0, 90]).translate([-0.2, 0, 2.4])).subtract(K.Manifold.cube([0.9, 1, 2]).translate([0.6, -0.5, 0])).subtract(K.Manifold.cube([1.2, 1, 1]).translate([2.2, -0.5, 0.9])),
  bruecke: () => K.Manifold.cube([8, 2, 3]).subtract(K.Manifold.cylinder(4, 2.6, 2.6, 64, true).rotate([90, 0, 0]).translate([4, 1, -0.2])),
  kugel: () => K.Manifold.sphere(1.6, 64).translate([1.6, 1.6, 1.6])
};
const kopie = new Map<string, { n: INetz; v: number }>();
const hole = (f: string) => { if (!kopie.has(f)) kopie.set(f, rechnen(() => { const k = FORM[f](); return { n: netz(k), v: k.volume() }; })); return kopie.get(f)!; };
const NAME: Record<string, string> = { netz: 'Netz', voxel: 'Würfel', punkte: 'Punkte' };

/** Welche Würfel liegen mit ihrer Mitte im Körper? Ein waagerechter Schnitt je Lage genügt. */
function raster(form: string, feinheit: number) {
  const { n } = hole(form), hoch = [0, 1, 2].map(i => Math.max(...n.ecken.map(e => e[i]))), tief = [0, 1, 2].map(i => Math.min(...n.ecken.map(e => e[i])));
  const weite = Math.max(...hoch.map((v, i) => v - tief[i])) / feinheit, zahl = hoch.map((v, i) => Math.max(1, Math.round((v - tief[i]) / weite)));
  const voll = new Set<number>(), nr = (x: number, y: number, z: number) => x + zahl[0] * (y + zahl[1] * z);
  rechnen(() => {
    const k = FORM[form]();
    for (let z = 0; z < zahl[2]; z++) {
      const p: V2[] = [];
      for (let y = 0; y < zahl[1]; y++) for (let x = 0; x < zahl[0]; x++) p.push([tief[0] + (x + 0.5) * weite, tief[1] + (y + 0.5) * weite]);
      k.slice(tief[2] + (z + 0.5) * weite).windingNumber(p).forEach((w, i) => { if (w) voll.add(i + zahl[0] * zahl[1] * z); });
    }
  });
  const ecken: V3[] = [], dreiecke: V3[] = [], drin = (x: number, y: number, z: number) => x >= 0 && y >= 0 && z >= 0 && x < zahl[0] && y < zahl[1] && z < zahl[2] && voll.has(nr(x, y, z));
  return { weite, zahl, voll, tief, netz: (bisY: number): INetz => {
    ecken.length = dreiecke.length = 0;
    const da = (x: number, y: number, z: number) => y >= bisY && drin(x, y, z);
    for (let z = 0; z < zahl[2]; z++) for (let y = 0; y < zahl[1]; y++) for (let x = 0; x < zahl[0]; x++) {
      if (!da(x, y, z)) continue;
      const o = [x, y, z];
      for (let a = 0; a < 3; a++) for (const r of [0, 1]) {
        const nb = o.slice(); nb[a] += r ? 1 : -1;
        if (da(nb[0], nb[1], nb[2])) continue;
        const u = (a + 1) % 3, w = (a + 2) % 3, e = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const v = o.slice(); v[a] += r; v[u] += i; v[w] += j; return v.map((c, q) => tief[q] + c * weite) as V3; }), s = ecken.length;
        ecken.push(...e); dreiecke.push(...(r ? [[s, s + 1, s + 2], [s, s + 2, s + 3]] : [[s, s + 2, s + 1], [s, s + 3, s + 2]]) as V3[]);
      }
    }
    return { ecken, dreiecke };
  } };
}
/** Gleichmäßig auf der Oberfläche verteilte Punkte, wie von einem Scanner. Immer dieselben, damit sich Einstellungen vergleichen lassen. */
function abtasten(n: INetz, zahl: number, rauschen: number): Float32Array {
  let s = 7;
  const z = () => (s = (s * 16807) % 2147483647) / 2147483647, bis: number[] = [];
  let summe = 0;
  for (const [a, b, c] of n.dreiecke) bis.push(summe += betrag(kreuz(minus(n.ecken[b], n.ecken[a]), minus(n.ecken[c], n.ecken[a]))));
  const aus = new Float32Array(zahl * 3);
  for (let i = 0; i < zahl; i++) {
    const ziel = z() * summe;
    let l = 0, r = bis.length - 1;
    while (l < r) { const m = (l + r) >> 1; if (bis[m] < ziel) l = m + 1; else r = m; }
    let [u, v] = [z(), z()]; if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const [a, b, c] = n.dreiecke[l].map(k => n.ecken[k]);
    for (let j = 0; j < 3; j++) aus[i * 3 + j] = a[j] + (b[j] - a[j]) * u + (c[j] - a[j]) * v + (z() + z() + z() - 1.5) * rauschen / 50;
  }
  return aus;
}

export const darstellungen: IStation<Z> = {
  id: 'darstellungen', titel: 'Eine Form, drei Arten zu speichern', kurz: 'Netz, Würfelraster und Punktwolke vergleichen und aufschneiden',
  start: { form: 'haus', art: 'netz', feinheit: 16, rauschen: 0, offen: false },
  felder: {
    form: { art: 'wahl', name: 'Form', werte: { haus: 'Haus', bruecke: 'Brücke', kugel: 'Kugel' } }, art: { art: 'wahl', name: 'Gespeichert als', werte: NAME },
    feinheit: { art: 'regler', name: 'Feinheit', von: 4, bis: 48, schritt: 1 }, rauschen: { art: 'regler', name: 'Messfehler', einheit: 'cm', von: 0, bis: 10, schritt: 0.5 }, offen: { art: 'schalter', name: 'Aufschneiden' }
  },
  werte: { elemente: { name: 'Bausteine' }, kilobyte: { name: 'Speicher', einheit: 'KB', stellen: 1 }, volumen: { name: 'Volumen', einheit: 'm³', stellen: 2 }, fehler: { name: 'Mengenfehler', einheit: '%', stellen: 1, art: 'rot' }, weite: { name: 'Kantenlänge der Würfel', einheit: 'cm', stellen: 0 } },
  auf(h) {
    h.wahl('form'); h.wahl('art');
    const fein = h.regler('feinheit'), rau = h.regler('rauschen');
    h.nachher(z => { fein.hidden = z.art === 'netz'; rau.hidden = z.art !== 'punkte'; });
    h.schalter('offen');
    h.satz((z, w) => z.art === 'netz' ? z.offen ? 'Innen ist nichts. Gespeichert ist nur die Haut (rot: ihre Innenseite).' : 'Ein Netz beschreibt die Oberfläche. Ebene Formen sind damit genau und klein.' : z.art === 'voxel' ? z.offen ? 'Hier ist auch das Innere gespeichert. Jeder Würfel könnte sein eigenes Material haben.' : `Der Raum ist in Würfel von ${de(w.weite!, 0)} cm geteilt. Schrägen werden zu Treppen.` : z.offen ? 'Auch hier ist innen nichts, und zwischen den Punkten auch nicht.' : 'So kommt ein Gebäude vom Laserscanner: Punkte ohne jeden Zusammenhang. Was eine Wand ist, muss erst jemand erkennen.');
    h.zahlen('elemente', 'kilobyte', 'volumen', 'fehler');
    const t = h.eigenes(el('table.vergleich'));
    h.satz(() => 'Gerechnet ist ohne Packen: Netz als OBJ, ein Byte je Würfel im ganzen Kasten, zwölf Byte je Punkt.', 'leise');
    return { zeigen(z, neu) {
      const b = h.buehne, { n, v } = hole(z.form), mitteY = (Math.max(...n.ecken.map(e => e[1])) + Math.min(...n.ecken.map(e => e[1]))) / 2, ebene = z.offen ? new Plane(new Vector3(0, 1, 0), -mitteY) : undefined;
      const r = raster(z.form, z.feinheit), zahl = z.feinheit ** 2 * 12, vr = r.voll.size * r.weite ** 3;
      const alle: Record<string, { elemente: number; byte: number; volumen: number | null }> = { netz: { elemente: n.dreiecke.length, byte: alsObj(n).length, volumen: v }, voxel: { elemente: r.voll.size, byte: r.zahl[0] * r.zahl[1] * r.zahl[2], volumen: vr }, punkte: { elemente: zahl, byte: zahl * 12, volumen: null } };
      b.leeren(); b.grund(12, [2, 1.5, 0]);
      if (z.art === 'netz') b.koerper(n, { innenRot: z.offen, schnitt: ebene });
      else if (z.art === 'voxel') b.koerper(r.netz(z.offen ? Math.floor(r.zahl[1] / 2) : 0), { kanten: z.feinheit <= 32 ? 'knick' : 'keine', farbe: 'b' });
      else b.punktwolke(abtasten(n, zahl, z.rauschen), 'a', 0.05, ebene);
      b.setzeGriffe([]); b.fertig(neu);
      const ja = '✓', nein = '–', zeile = (name: string, w: string[]) => el('tr', null, el('th', { scope: 'row' }, name), ...w.map((x, i) => el('td', { className: Object.keys(NAME)[i] === z.art ? 'jetzt' : '' }, x)));
      t.replaceChildren(el('thead', null, el('tr', null, el('th', null, el('span.nurton', null, 'Frage')), ...Object.entries(NAME).map(([k, w]) => el('th', { scope: 'col', className: k === z.art ? 'jetzt' : '' }, w)))), el('tbody', null,
        zeile('Speicher', Object.values(alle).map(a => bytes(a.byte))), zeile('Volumen', Object.values(alle).map(a => a.volumen === null ? nein : `${de(a.volumen, 1)} m³`)),
        zeile('kann innen Werte speichern', [nein, ja, nein]), zeile('weiß, was zusammengehört', [ja, ja, nein]), zeile('kommt direkt vom Scanner', [nein, nein, ja])));
      const a = alle[z.art];
      return { elemente: a.elemente, kilobyte: a.byte / 1000, volumen: a.volumen, fehler: a.volumen === null ? null : Math.abs(a.volumen - v) / v * 100, weite: r.weite * 100 };
    } };
  }
};
