/** Zwei Körper, drei Rechenarten (CSG). Die Schnittflächen tragen die Farbe des Körpers, aus dem sie stammen. */
import { de, el, svg, type V3 } from '../helfer.ts';
import { netz, rechnen } from '../kern.ts';
import type { IStation } from '../station.ts';
import { bauen, FORMEN, mitte, ZEICHEN, type ITeil } from './formen.ts';

interface Z { a: ITeil; b: ITeil; op: string; zeigeB: boolean }
const teil = (form: string, b: number, t: number, h: number, x = 0, y = 0, z = 0): ITeil => ({ form, b, t, h, x, y, z, w: 0 });
const WORT: Record<string, string> = { plus: 'A und B zusammen', minus: 'A ohne B', schnitt: 'Nur wo beide sind' };

export const verbinden: IStation<Z> = {
  id: 'verbinden', titel: 'Verbinden und abziehen', kurz: 'Zwei Körper vereinigen, abziehen oder schneiden (CSG)',
  start: { a: teil('quader', 4, 0.4, 2.8), b: teil('quader', 1, 0.3, 1.2, 0.6, -0.4, 0.9), op: 'minus', zeigeB: true },
  felder: {
    op: { art: 'wahl', name: 'Rechenart', werte: { plus: 'Vereinigen', minus: 'Abziehen', schnitt: 'Schneiden' }, zeichen: { plus: 'M9 5a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 3-.7 6.500 6.500 0 1 0 0-11.600A6.500 6.500 0 0 0 9 5zM9 9v5M6.500 11.500h5', minus: 'M9 5a6.500 6.500 0 1 0 3 12.300 6.500 6.500 0 0 1 0-11.600A6.500 6.500 0 0 0 9 5zM5 11.500h3.500', schnitt: 'M9 5a6.500 6.500 0 1 0 0 13 6.500 6.500 0 1 0 0-13M15 5a6.500 6.500 0 1 0 0 13 6.500 6.500 0 1 0 0-13M12 8v7' } },
    zeigeB: { art: 'schalter', name: 'B durchscheinend zeigen' }
  },
  werte: {
    volumenA: { name: 'Volumen A', einheit: 'm³', stellen: 2 }, volumenB: { name: 'Volumen B', einheit: 'm³', stellen: 2 }, gemeinsam: { name: 'A und B gemeinsam', einheit: 'm³', stellen: 2 }, volumen: { name: 'Ergebnis', einheit: 'm³', stellen: 2 },
    durchbrueche: { name: 'Durchbrüche' }, teile: { name: 'getrennte Teile' }, flaechen: { name: 'Oberfläche', einheit: 'm²', stellen: 1 }
  },
  auf(h) {
    h.wahl('op');
    const baum = h.eigenes(el('figure.baum'));
    const setze = (t: 'a' | 'b', p: Partial<ITeil>) => h.aendern({ [t]: { ...h.z[t], ...p } });
    for (const t of ['b', 'a'] as const) {
      const d = h.eigenes(el('details.teil', { open: t === 'b' }, el('summary', null, el('i', { className: t }), `Körper ${t.toUpperCase()}`)));
      const s = el('select', { 'aria-label': `Form von ${t.toUpperCase()}`, onchange: () => setze(t, { form: s.value }) }, ...Object.entries(FORMEN).map(([w, n]) => el('option', { value: w }, n)));
      h.nachher(z => { s.value = z[t].form; });
      d.append(s);
      for (const [k, n] of [['b', 'Breite'], ['t', 'Tiefe'], ['h', 'Höhe']] as const) h.reglerFrei({ name: n, einheit: 'm', von: 0.1, bis: 6, schritt: 0.1 }, z => z[t][k], v => setze(t, { [k]: v }), d);
      if (t === 'b') h.reglerFrei({ name: 'Drehen', einheit: '°', von: -90, bis: 90, schritt: 5 }, z => z.b.w, v => setze('b', { w: v }), d);
    }
    h.knopf('A und B tauschen', () => h.aendern({ a: h.z.b, b: h.z.a }), 'M7 4L3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7');
    h.schalter('zeigeB');
    h.zahlen('volumenA', 'volumenB', 'gemeinsam', 'volumen', 'durchbrueche', 'teile');
    h.satz((z, w) => {
      const [a, b, g] = [w.volumenA!, w.volumenB!, w.gemeinsam!].map(v => de(v));
      if (!w.gemeinsam && z.op !== 'plus') return z.op === 'minus' ? 'B berührt A nicht. Abziehen ändert nichts.' : 'A und B haben nichts gemeinsam. Das Ergebnis ist leer.';
      return z.op === 'plus' ? `A + B − gemeinsam = ${a} + ${b} − ${g} = ${de(w.volumen!)} m³. Das Gemeinsame zählt nur einmal.` : z.op === 'minus' ? `A − gemeinsam = ${a} − ${g} = ${de(w.volumen!)} m³.` : 'Übrig bleibt, was in beiden steckt.';
    });
    h.satz((z, w) => z.op === 'minus' && w.gemeinsam && !w.durchbrueche && w.teile === 1 ? 'B geht nicht ganz durch A. Es entsteht eine Nische oder eine Kerbe, kein Loch.' : '', 'leise');
    h.datei('So steht es in IFC', z => z.op === 'minus' ? '#30=IFCBOOLEANRESULT(.DIFFERENCE.,#10,#20);\n\nFür Öffnungen in Wänden gibt es einen eigenen Weg.\nDann weiß das Modell auch, dass es eine Öffnung ist:\n\n#40=IFCOPENINGELEMENT(…,#20,…);\n#41=IFCRELVOIDSELEMENT(…,#WAND,#40);' : `#30=IFCBOOLEANRESULT(.${z.op === 'plus' ? 'UNION' : 'INTERSECTION'}.,#10,#20);\n\n#10 ist Körper A, #20 ist Körper B.`);
    return { zeigen(z, neu) {
      const blatt = (x: number, t: 'a' | 'b') => svg('g', { transform: `translate(${x} 76)`, class: `blatt ${t}` }, svg('rect', { x: -26, y: -20, width: 52, height: 40 }), svg('path', { d: ZEICHEN[z[t].form], transform: 'translate(-12 -12)' }), svg('text', { y: 36, 'text-anchor': 'middle' }, t.toUpperCase()));
      baum.replaceChildren(svg('svg', { viewBox: '0 0 340 120', role: 'img', 'aria-label': `Baum: ${WORT[z.op]}` }, svg('path', { d: 'M170 30L90 60M170 30L250 60' }), svg('circle', { cx: 170, cy: 26, r: 20 }), svg('text', { x: 170, y: 34, 'text-anchor': 'middle', class: 'op' }, { plus: '∪', minus: '−', schnitt: '∩' }[z.op]!), svg('text', { x: 200, y: 22, class: 'wort' }, WORT[z.op]), blatt(90, 'a'), blatt(250, 'b')));
      const b = h.buehne;
      return rechnen(() => {
        const A = bauen(z.a).asOriginal(), B = bauen(z.b).asOriginal(), ida = A.originalID(), g = A.intersect(B);
        const e = z.op === 'plus' ? A.add(B) : z.op === 'minus' ? A.subtract(B) : g, leer = e.isEmpty();
        b.leeren(); b.grund(10);
        if (!leer) { const n = netz(e); b.koerper(n, { farben: i => n.herkunft![i] === ida ? 'a' : 'b' }); }
        if (z.zeigeB && z.op !== 'plus') b.koerper(netz(B), { farbe: 'b', durchsicht: 0.18 });
        if (z.op === 'schnitt') b.koerper(netz(A), { farbe: 'a', durchsicht: 0.12 });
        b.setzeGriffe([['b', 'xz', mitte(z.b), 'B'], ['b', 'y', [z.b.x, z.b.y - z.b.t / 2 - 0.25, z.b.z + z.b.h / 2] as V3, '↕']].map(([, frei, ort, text], i) => ({
          id: `b${i}`, ort: ort as V3, name: i ? 'B nach vorn und hinten' : 'B verschieben', text: text as string, farbe: 'b' as const, frei: frei as 'xz' | 'y', raster: 0.1,
          bewegt: (o: V3) => { const q = h.z.b; setze('b', i ? { y: +(o[1] + q.t / 2 + 0.25).toFixed(3) } : { x: o[0], z: +(o[2] - q.h / 2).toFixed(3) }); }
        })));
        b.fertig(neu);
        return { volumenA: A.volume(), volumenB: B.volume(), gemeinsam: g.volume(), volumen: leer ? 0 : e.volume(), durchbrueche: leer ? 0 : e.genus() + e.decompose().length - 1, teile: leer ? 0 : e.decompose().length, flaechen: leer ? 0 : e.surfaceArea() };
      });
    } };
  }
};
