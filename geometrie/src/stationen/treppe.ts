/** Regeln statt Maße: Die Treppe folgt aus Höhe, Anzahl und Schrittmaß */
import { de, el, svg, type V3 } from '../helfer.ts';
import { K, netz, rechnen } from '../kern.ts';
import type { IStation } from '../station.ts';

interface Z { hoehe: number; anzahl: number; schrittmass: number; selbst: boolean; regeln: boolean; festS: number; festA: number }
const GRENZE = { s: [14, 19], a: [26, 37], m: [59, 65] };

export const treppe: IStation<Z> = {
  id: 'treppe', titel: 'Regeln statt Maße', kurz: 'Eine Treppe, die sich aus Regeln selbst berechnet',
  start: { hoehe: 2.75, anzahl: 16, schrittmass: 63, selbst: false, regeln: true, festS: 17.2, festA: 28.6 },
  felder: {
    hoehe: { art: 'regler', name: 'Geschosshöhe', einheit: 'm', von: 2.4, bis: 4.2, schritt: 0.01 }, anzahl: { art: 'regler', name: 'Anzahl der Steigungen', von: 8, bis: 28, schritt: 1 }, schrittmass: { art: 'regler', name: 'Schrittmaß', einheit: 'cm', von: 57, bis: 67, schritt: 1 },
    selbst: { art: 'schalter', name: 'Anzahl selbst bestimmen lassen' }, regeln: { art: 'schalter', name: 'Regeln eingeschaltet' }
  },
  werte: {
    hoehe: { name: 'Geschosshöhe', einheit: 'm', stellen: 2 }, anzahl: { name: 'Steigungen' }, steigung: { name: 'Steigung s', einheit: 'cm', stellen: 1 }, auftritt: { name: 'Auftritt a', einheit: 'cm', stellen: 1 }, lauflaenge: { name: 'Lauflänge', einheit: 'm', stellen: 2 },
    schrittmass: { name: 'Schrittmaß 2 s + a', einheit: 'cm', stellen: 1 }, verstoesse: { name: 'verletzte Grenzwerte' }, luecke: { name: 'Lücke bis zum Geschoss', einheit: 'cm', stellen: 1, art: 'rot' }
  },
  auf(h) {
    let alt: Record<string, string> = {};
    h.regler('hoehe');
    const an = h.regler('anzahl').querySelector('input')!;
    h.nachher(z => { an.disabled = z.selbst && z.regeln; });
    h.regler('schrittmass'); h.schalter('selbst');
    const e = el('input', { type: 'checkbox', onchange: () => h.aendern({ regeln: e.checked, festS: +rechne(h.z).s.toFixed(3), festA: +rechne(h.z).a.toFixed(3), anzahl: rechne(h.z).n }) });
    h.nachher(z => { e.checked = z.regeln; });
    h.eigenes(el('label.schalter', null, e, 'Regeln eingeschaltet'));
    const graph = h.block('Was hängt wovon ab?', el('figure.graph')).querySelector('figure')!;
    h.pruefungen((_, w) => [
      [w.steigung! >= GRENZE.s[0] && w.steigung! <= GRENZE.s[1], 'Steigung 14 bis 19 cm.', `Hier ${de(w.steigung!, 1)} cm.`], [w.auftritt! >= GRENZE.a[0] && w.auftritt! <= GRENZE.a[1], 'Auftritt 26 bis 37 cm.', `Hier ${de(w.auftritt!, 1)} cm.`],
      [w.schrittmass! >= GRENZE.m[0] && w.schrittmass! <= GRENZE.m[1], 'Schrittmaß 59 bis 65 cm.', `Hier ${de(w.schrittmass!, 1)} cm.`], [Math.abs(w.luecke!) < 0.5, 'Kommt oben an.', Math.abs(w.luecke!) < 0.5 ? 'Die letzte Stufe trifft das Geschoss.' : w.luecke! > 0 ? `Es fehlen ${de(w.luecke!, 1)} cm.` : `Sie steht ${de(-w.luecke!, 1)} cm über.`]
    ]);
    h.satz(() => 'Grenzwerte für notwendige Treppen in Anlehnung an DIN 18065. Für ein echtes Projekt zählt die aktuelle Norm.', 'leise');
    const rechne = (z: Z) => {
      if (!z.regeln) return { n: z.anzahl, s: z.festS, a: z.festA };
      const n = z.selbst ? Math.max(3, Math.round(z.hoehe * 100 / 17.5)) : z.anzahl, s = z.hoehe * 100 / n;
      return { n, s, a: z.schrittmass - 2 * s };
    };
    h.buehne.setzeBlick([-0.5, -1.5, 0.55]);
    return { zeigen(z, neu) {
      const { n, s, a } = rechne(z), b = h.buehne, gut = (v: number, g: number[]) => v >= g[0] && v <= g[1], verstoesse = [gut(s, GRENZE.s), gut(a, GRENZE.a), gut(2 * s + a, GRENZE.m)].filter(x => !x).length, t = Math.max(a, 4) / 100, hs = s / 100, lauf = (n - 1) * t, luecke = z.hoehe * 100 - n * s;
      const netzT = rechnen(() => {
        const p: [number, number][] = [[0, 0]];
        for (let i = 0; i < n - 1; i++) p.push([i * t, (i + 1) * hs], [(i + 1) * t, (i + 1) * hs]);
        const unter = 0.18 * Math.hypot(t, hs) / t;
        p.push([lauf, Math.max(0, (n - 1) * hs - unter - hs)]);
        const fuss = Math.min(lauf * 0.9, (unter + hs * 0.2) / hs * t); p.push([fuss, 0]);
        return netz(K.Manifold.extrude(p.reverse(), 1.2, 0, 0, 1, true).rotate([90, 0, 0]));
      });
      b.leeren(); b.grund(12, [lauf / 2, 0, 0]);
      b.koerper(netzT, { farbe: verstoesse || Math.abs(luecke) >= 0.5 ? 'rot' : 'koerper' });
      b.koerper(rechnen(() => netz(K.Manifold.cube([1.6, 1.6, 0.2]).translate([lauf, -0.8, z.hoehe - 0.2]))), { farbe: 'a' });
      b.strecken([[[-0.4, -0.6, 0], [-0.4, -0.6, z.hoehe]] as [V3, V3], [[-0.4, -0.6, z.hoehe], [lauf, -0.6, z.hoehe]]], 'a', 2, { gestrichelt: true });
      b.setzeGriffe([{ id: 'h', ort: [-0.4, -0.6, z.hoehe], name: 'Geschosshöhe', text: '↕', farbe: 'a', frei: 'z', raster: 0.05, bewegt: o => h.aendern({ hoehe: Math.min(4.2, Math.max(2.4, o[2])) }) }]);
      b.fertig(neu);
      // Abhängigkeitsgraph. Was sich gerade geändert hat, leuchtet.
      const knoten: [string, string, string, number, number, boolean][] = [
        ['h', 'Geschosshöhe', `${de(z.hoehe)} m`, 62, 24, true], ['n', 'Anzahl', String(n), 62, 92, true], ['m', 'Schrittmaß', `${z.schrittmass} cm`, 62, 160, true],
        ['s', 'Steigung', `${de(s, 1)} cm`, 190, 58, false], ['a', 'Auftritt', `${de(a, 1)} cm`, 190, 126, false], ['l', 'Lauflänge', `${de(lauf)} m`, 318, 92, false]];
      const ort = Object.fromEntries(knoten.map(k => [k[0], k])), pfeile = [...(z.selbst ? ['hn'] : []), 'hs', 'ns', 'sa', 'ma', 'al', 'nl'];
      const neuW = Object.fromEntries(knoten.map(k => [k[0], k[2]])), frisch = (k: string) => alt[k] !== undefined && alt[k] !== neuW[k];
      graph.replaceChildren(svg('svg', { viewBox: '0 0 380 184', role: 'img', 'aria-label': 'Abhängigkeiten: Steigung aus Höhe und Anzahl, Auftritt aus Steigung und Schrittmaß, Lauflänge aus Auftritt und Anzahl' },
        ...pfeile.map(p => { const [v, n2] = [ort[p[0]], ort[p[1]]], gleich = v[3] === n2[3], x1 = gleich ? v[3] : v[3] + 52, x2 = gleich ? n2[3] : n2[3] - 52, y1 = gleich ? v[4] + 20 : v[4], y2 = gleich ? n2[4] - 20 : n2[4] + (v[4] - n2[4]) * 0.14; return svg('path', { d: `M${x1} ${y1}L${x2} ${y2}`, class: z.regeln ? frisch(p[0]) ? 'pfeil frisch' : 'pfeil' : 'pfeil aus' }); }),
        ...knoten.map(([k, name, wert, x, y, ein]) => svg('g', { transform: `translate(${x} ${y})`, class: `knoten${ein ? ' ein' : ''}${frisch(k) ? ' frisch' : ''}` }, svg('rect', { x: -52, y: -20, width: 104, height: 40 }), svg('text', { y: -4, 'text-anchor': 'middle', class: 'klein' }, name), svg('text', { y: 13, 'text-anchor': 'middle', class: 'wert' }, wert)))),
        el('figcaption', null, z.regeln ? 'Steigung = Höhe ÷ Anzahl. Auftritt = Schrittmaß − 2 × Steigung. Umrandet ist, was du einstellst.' : 'Ohne Regeln sind es nur noch Zahlen. Nichts folgt aus etwas anderem.'));
      alt = neuW;
      return { hoehe: z.hoehe, anzahl: n, steigung: s, auftritt: a, lauflaenge: lauf, schrittmass: 2 * s + a, verstoesse, luecke };
    } };
  }
};
