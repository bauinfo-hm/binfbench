/** Bauteile hängen aneinander: Jede Lage gilt im Koordinatensystem des Übergeordneten (IfcLocalPlacement) */
import { Matrix4 } from 'three';
import { bogen, de, el, kurz, type V3 } from '../helfer.ts';
import { K, netz, rechnen, type INetz } from '../kern.ts';
import type { IStation } from '../station.ts';

interface ILage { x: number; y: number; z: number; w: number }
interface Z { stufe: string; gebaeude: ILage; geschoss: ILage; wand: ILage; fenster: ILage; verkettet: boolean; fest: ILage[] }
const STUFEN = ['gebaeude', 'geschoss', 'wand', 'fenster'] as const;
const NAME: Record<string, string> = { gebaeude: 'Gebäude', geschoss: 'Geschoss', wand: 'Wand', fenster: 'Fenster' };
const lage = (x: number, y: number, z: number, w = 0): ILage => ({ x, y, z, w });
const matrix = (l: ILage): Matrix4 => new Matrix4().makeTranslation(l.x, l.y, l.z).multiply(new Matrix4().makeRotationZ(bogen(l.w)));
let formen: Record<string, INetz>;
const REGLER: Record<string, ['x' | 'y' | 'z' | 'w', string, string, number, number, number][]> = {
  gebaeude: [['x', 'nach x', 'm', -4, 8, 0.1], ['y', 'nach y', 'm', -4, 8, 0.1], ['w', 'Drehung', '°', -90, 90, 1]], geschoss: [['z', 'Höhe über dem Gebäude', 'm', 0, 6, 0.1]],
  wand: [['x', 'nach x', 'm', 0, 6, 0.1], ['y', 'nach y', 'm', 0, 4, 0.1], ['w', 'Drehung', '°', -90, 90, 1]], fenster: [['x', 'entlang der Wand', 'm', 0, 3.6, 0.1], ['z', 'Brüstung', 'm', 0, 1.6, 0.1]]
};

export const kette: IStation<Z> = {
  id: 'kette', titel: 'Wer hängt an wem?', kurz: 'Gebäude, Geschoss, Wand, Fenster: Lage in der Kette oder einzeln',
  start: { stufe: 'gebaeude', gebaeude: lage(2, 1, 0, 0), geschoss: lage(0, 0, 3), wand: lage(0, 0, 0), fenster: lage(1.5, 0, 0.9), verkettet: true, fest: [] },
  muster: { fest: [lage(0, 0, 0)] },
  felder: { stufe: { art: 'wahl', name: 'Was bewegst du?', werte: NAME }, verkettet: { art: 'schalter', name: 'Lagen hängen aneinander' } },
  werte: {
    fensterX: { name: 'Fenster x im Projekt', einheit: 'm', stellen: 2 }, fensterY: { name: 'Fenster y im Projekt', einheit: 'm', stellen: 2 }, fensterZ: { name: 'Fenster z im Projekt', einheit: 'm', stellen: 2 },
    abgerissen: { name: 'Fenster neben seinem Platz', einheit: 'm', stellen: 2, art: 'rot' }, drehung: { name: 'Drehung des Gebäudes', einheit: '°', stellen: 0 }
  },
  auf(h) {
    h.wahl('stufe');
    for (const s of STUFEN) {
      const g = h.eigenes(el('div'));
      for (const [k, name, einheit, von, bis, schritt] of REGLER[s]) h.reglerFrei({ name, einheit, von, bis, schritt }, z => z[s][k], v => h.aendern({ [s]: { ...h.z[s], [k]: v } }), g);
      h.nachher(z => { g.hidden = z.stufe !== s; });
    }
    const e = el('input', { type: 'checkbox', onchange: () => h.aendern({ verkettet: e.checked, fest: STUFEN.map(s => ({ ...h.z[s] })) }) });
    h.nachher(z => { e.checked = z.verkettet; });
    h.eigenes(el('label.schalter', null, e, 'Lagen hängen aneinander'));
    const t = h.eigenes(el('table.lagen'));
    h.satz((z, w) => z.verkettet ? 'Gespeichert ist nur die linke Spalte. Die rechte rechnet der Computer aus der Kette aus.' : w.abgerissen! > 0.01 ? `Jedes Teil kennt nur noch seine eigene Lage. Das Fenster ist ${de(w.abgerissen!)} m von dem Platz entfernt, an dem es sein sollte.` : 'Jetzt merkt sich jedes Teil seine Lage selbst. Beweg das Gebäude und schau, wer mitkommt.');
    h.datei('So steht es in IFC', z => {
      const p = (v: number) => { const s = String(+v.toFixed(3)); return s.includes('.') ? s : `${s}.`; };
      return STUFEN.map((s, i) => `/* ${NAME[s]} */\n#${10 + i * 10}=IFCLOCALPLACEMENT(${i && z.verkettet ? `#${i * 10}` : '$'},#${11 + i * 10});\n#${12 + i * 10}=IFCCARTESIANPOINT((${p(z[s].x)},${p(z[s].y)},${p(z[s].z)}));`).join('\n') + (z.verkettet ? '\n\nDie erste Nummer zeigt auf die Lage,\nan der dieses Teil hängt.' : '\n\n$ heißt: hängt an nichts.');
    });
    h.buehne.setzeBlick([0.7, -1.4, 0.8]);
    return { zeigen(z, neu) {
      formen ??= rechnen(() => ({ decke: netz(K.Manifold.cube([6, 4, 0.2]).translate([0, 0, -0.2])), wand: netz(K.Manifold.cube([5, 0.3, 2.6])), rahmen: netz(K.Manifold.cube([1.4, 0.34, 1.4]).subtract(K.Manifold.cube([1.2, 1, 1.2]).translate([0.1, -0.3, 0.1])).translate([0, -0.02, 0])) }));
      // Ohne Kette zählt für die Übergeordneten, wo sie beim Lösen standen.
      const welt: Matrix4[] = [], soll: Matrix4[] = [];
      STUFEN.forEach((s, i) => {
        soll.push((soll[i - 1]?.clone() ?? new Matrix4()).multiply(matrix(z[s])));
        if (z.verkettet || z.fest.length !== 4) { welt.push(soll[i]); return; }
        let eltern = new Matrix4();
        for (let j = 0; j < i; j++) eltern = eltern.multiply(matrix(z.fest[j]));
        welt.push(eltern.multiply(matrix(z[s])));
      });
      const b = h.buehne, nr = STUFEN.indexOf(z.stufe as 'wand'), farbe = (i: number) => i === nr ? 'a' as const : z.verkettet && i > nr ? 'b' as const : 'koerper' as const;
      b.leeren(); b.grund(20, [0, 0, -0.2]); b.kreuz(new Matrix4(), 1, true); b.schild('Projekt', [0, 0, -0.35], 'zwischen');
      const wand = rechnen(() => netz(K.Manifold.cube([5, 0.3, 2.6]).subtract(K.Manifold.cube([1.4, 1, 1.4]).translate([z.verkettet ? z.fenster.x : z.fest[3]?.x ?? 1.5, -0.3, z.verkettet ? z.fenster.z : z.fest[3]?.z ?? 0.9]))));
      b.koerper(formen.decke, { lage: welt[0], farbe: farbe(0) });
      b.koerper(formen.decke, { lage: welt[1], farbe: farbe(1) });
      b.koerper(wand, { lage: welt[2], farbe: farbe(2) });
      b.koerper(formen.rahmen, { lage: welt[3], farbe: farbe(3) });
      const o = welt.map(m => [m.elements[12], m.elements[13], m.elements[14]] as V3);
      welt.forEach((m, i) => b.kreuz(m, i === nr ? 0.9 : 0.45));
      if (z.verkettet) b.strecken([[[0, 0, 0], o[0]], ...o.slice(1).map((q, i): [V3, V3] => [o[i], q])], 'kante', 2, { vorn: true, gestrichelt: true });
      const s = z.stufe as typeof STUFEN[number];
      b.setzeGriffe(z.verkettet || nr === 0 ? [{
        id: s, ort: o[nr], name: `${NAME[s]} verschieben`, farbe: 'a', frei: s === 'geschoss' ? 'z' : s === 'gebaeude' || s === 'wand' ? 'xy' : 'xyz', raster: 0.1,
        bewegt: q => {
          const eltern = nr ? welt[nr - 1].clone().invert() : new Matrix4(), e4 = eltern.elements, l = [0, 1, 2].map(i => +(e4[i] * q[0] + e4[4 + i] * q[1] + e4[8 + i] * q[2] + e4[12 + i]).toFixed(1));
          const neu: ILage = { ...h.z[s] };
          for (const [k, , , von, bis] of REGLER[s]) if (k !== 'w') neu[k] = Math.min(bis, Math.max(von, l['xyz'.indexOf(k)]));
          h.aendern({ [s]: neu });
        }
      }] : []);
      b.fertig(neu);
      const f3 = (l: number[]) => l.map(v => kurz(v, 1)).join(' | ');
      t.replaceChildren(el('thead', null, el('tr', null, el('th', null, 'Teil'), el('th', null, z.verkettet ? 'eigene Lage, bezogen auf' : 'eigene Lage'), el('th', null, 'im Projekt'))), el('tbody', null, ...STUFEN.map((n, i) => el('tr', { className: i === nr ? 'jetzt' : '' }, el('th', { scope: 'row' }, NAME[n]), el('td', null, f3([z[n].x, z[n].y, z[n].z]), z[n].w ? ` ∠ ${kurz(z[n].w)}°` : '', z.verkettet ? el('small', null, i ? NAME[STUFEN[i - 1]] : 'Projekt') : null), el('td', null, f3(o[i]))))));
      const platz = welt[2].clone().multiply(matrix(z.verkettet || z.fest.length !== 4 ? z.fenster : z.fest[3])).elements;
      const ab = (e: number[]) => Math.hypot(e[12] - o[3][0], e[13] - o[3][1], e[14] - o[3][2]);
      // Entweder ist das Fenster aus seiner Wand gerutscht, oder alles zusammen steht neben dem Gebäude.
      return { fensterX: o[3][0], fensterY: o[3][1], fensterZ: o[3][2], abgerissen: Math.max(ab(platz), ab(soll[3].elements)), drehung: z.gebaeude.w };
    } };
  }
};
