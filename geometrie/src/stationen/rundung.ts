/** Rundung wird Dreieck: Was die Näherung an Genauigkeit und Speicher kostet */
import { bytes, el, svg, type V2 } from '../helfer.ts';
import { alsObj, ausNetz, K, netz, rechnen, stlGroesse, volumen, type INetz } from '../kern.ts';
import type { IStation } from '../station.ts';

interface Z { form: string; segmente: number; glatt: boolean; fehlendes: boolean }
const FORM: Record<string, { r: number; exakt: number; stueck: string; ifc: string; bauen(n: number): INetz }> = {
  stuetze: { r: 0.2, exakt: Math.PI * 0.04 * 3, stueck: 'Kreis mit r = 0,20 m, 3,00 m nach oben gezogen', ifc: '#11=IFCCARTESIANPOINT((0.,0.));\n#12=IFCAXIS2PLACEMENT2D(#11,$);\n#13=IFCCIRCLEPROFILEDEF(.AREA.,$,#12,0.2);\n#14=IFCDIRECTION((0.,0.,1.));\n#15=IFCEXTRUDEDAREASOLID(#13,$,#14,3.);', bauen: n => netz(K.Manifold.cylinder(3, 0.2, 0.2, n)) },
  kugel: { r: 1, exakt: Math.PI * 4 / 3, stueck: 'Kugel mit r = 1,00 m', ifc: '#11=IFCCARTESIANPOINT((0.,0.,0.));\n#12=IFCAXIS2PLACEMENT3D(#11,$,$);\n#13=IFCSPHERE(#12,1.);',
    bauen: n => { const m = Math.max(2, Math.round(n / 2)), p: V2[] = []; for (let i = 0; i <= m; i++) { const w = -Math.PI / 2 + Math.PI * i / m; p.push([i && i < m ? Math.cos(w) : 0, Math.sin(w)]); } return netz(K.Manifold.revolve(p, n)); } },
  rohrbogen: { r: 0.3, exakt: Math.PI * 0.09 * Math.PI / 2, stueck: 'Kreis mit r = 0,30 m, 90° um eine Achse gedreht', ifc: '#11=IFCCARTESIANPOINT((1.,0.));\n#12=IFCAXIS2PLACEMENT2D(#11,$);\n#13=IFCCIRCLEPROFILEDEF(.AREA.,$,#12,0.3);\n#14=IFCCARTESIANPOINT((0.,0.,0.));\n#15=IFCDIRECTION((0.,1.,0.));\n#16=IFCAXIS1PLACEMENT(#14,#15);\n#17=IFCREVOLVEDAREASOLID(#13,$,#16,1.5707963);',
    bauen: n => netz(K.CrossSection.circle(0.3, n).translate([1, 0]).revolve(K.forDivisions(Math.max(1, Math.round(n / 4)), 90), 90)) }
};
const reihe = new Map<string, V2[]>();

export const rundung: IStation<Z> = {
  id: 'rundung', titel: 'Aus rund wird eckig', kurz: 'Runde Bauteile aus Dreiecken: Fehler gegen Dateigröße',
  start: { form: 'stuetze', segmente: 8, glatt: false, fehlendes: false },
  felder: {
    form: { art: 'wahl', name: 'Bauteil', werte: { stuetze: 'Stütze', kugel: 'Kugel', rohrbogen: 'Rohrbogen' } },
    segmente: { art: 'regler', name: 'Ecken am Umfang', von: 3, bis: 96, schritt: 1 },
    glatt: { art: 'schalter', name: 'Glatt schattieren' }, fehlendes: { art: 'schalter', name: 'Zeigen, was fehlt' }
  },
  werte: {
    segmente: { name: 'Ecken am Umfang' }, dreiecke: { name: 'Dreiecke' }, ecken: { name: 'Ecken im Netz' }, volumenExakt: { name: 'Volumen exakt', einheit: 'm³', stellen: 4 }, volumenNetz: { name: 'Volumen im Netz', einheit: 'm³', stellen: 4 },
    fehler: { name: 'Mengenfehler', einheit: '%', stellen: 2, art: 'rot' }, fehlt: { name: 'es fehlen', einheit: 'Liter', stellen: 1, art: 'rot' }, stich: { name: 'größte Abweichung', einheit: 'mm', stellen: 1 }, kilobyte: { name: 'Netz als OBJ', einheit: 'KB', stellen: 1 }
  },
  auf(h) {
    h.wahl('form'); h.regler('segmente');
    h.zahlen('dreiecke', 'fehler', 'volumenExakt', 'volumenNetz', 'fehlt', 'stich');
    h.schalter('glatt'); h.schalter('fehlendes');
    h.satz(z => z.glatt ? 'Es sind genau dieselben Dreiecke. Nur die Farbe läuft weich über die Kanten. Am Rand siehst du die Ecken noch.' : '');
    const bild = svg('svg', { viewBox: '0 0 360 170', role: 'img', 'aria-label': 'Mengenfehler je nach Zahl der Ecken' });
    h.block('Fehler und Ecken am Umfang', bild as unknown as HTMLElement);
    const balken = el('div.balken');
    h.block('So groß wird die Datei', balken);
    h.datei('Die Bauanleitung in IFC', z => `${FORM[z.form].ifc}\n\n${FORM[z.form].stueck}.\nExakt, egal wie fein du sie anzeigst.`);
    const querschnitt = h.eigenes(el('figure.einsatz', { title: 'Querschnitt' }), h.platz);
    return { zeigen(z, neu) {
      const f = FORM[z.form], b = h.buehne;
      return rechnen(() => {
        const n = f.bauen(z.segmente), v = volumen(n), fehlt = f.exakt - v;
        b.leeren(); b.grund(4);
        b.koerper(n, { glatt: z.glatt, kanten: z.glatt ? 'keine' : 'alle' });
        if (z.fehlendes) {
          const d = ausNetz(f.bauen(192)).subtract(ausNetz(n));
          if (!d.isEmpty()) b.koerper(netz(d), { farbe: 'rot', durchsicht: 0.55, kanten: 'keine' });
        }
        b.setzeGriffe([]); b.fertig(neu);
        // Querschnitt
        const R = 70, P: V2[] = Array.from({ length: z.segmente }, (_, i) => { const w = 2 * Math.PI * (i + 0.5) / z.segmente - Math.PI / 2; return [80 + R * Math.cos(w), 80 + R * Math.sin(w)]; });
        const wegP = P.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join('') + 'Z';
        querschnitt.replaceChildren(svg('svg', { viewBox: '0 0 160 160', role: 'img', 'aria-label': 'Querschnitt: das Vieleck im Kreis' }, svg('circle', { cx: 80, cy: 80, r: R, class: 'fehlt' }), svg('path', { d: wegP, class: 'voll' })), el('figcaption', null, 'Rot fehlt'));
        // Fehlerkurve
        if (!reihe.has(z.form)) reihe.set(z.form, [3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96].map(i => [i, (1 - volumen(f.bauen(i)) / f.exakt) * 100]));
        const x = (i: number) => 40 + Math.log(i / 3) / Math.log(32) * 305, y = (q: number) => 10 + (2 - Math.log10(Math.max(q, 0.05))) / (2 - Math.log10(0.05)) * 128, fehler = fehlt / f.exakt * 100;
        bild.replaceChildren(
          ...[[100, '100 %'], [10, '10 %'], [1, '1 %'], [0.1, '0,1 %']].map(([q, t]) => svg('g', {}, svg('path', { d: `M40 ${y(+q)}H350`, class: q === 1 ? 'hilfe stark' : 'hilfe' }), svg('text', { x: 35, y: y(+q) + 4, 'text-anchor': 'end' }, String(t)))),
          ...[3, 6, 12, 24, 48, 96].map(i => svg('text', { x: x(i), y: 158, 'text-anchor': 'middle' }, String(i))),
          svg('path', { d: reihe.get(z.form)!.map((p, i) => `${i ? 'L' : 'M'}${x(p[0])} ${y(p[1])}`).join(''), class: 'kurve' }), svg('circle', { cx: x(z.segmente), cy: y(fehler), r: 6, class: 'jetzt' }));
        const obj = alsObj(n).length, zeilen: [string, number, string][] = [['Bauanleitung (IFC)', f.ifc.length, 'a'], ['Netz (OBJ)', obj, 'b'], ['Netz (STL)', stlGroesse(n.dreiecke.length), 'b']];
        balken.replaceChildren(...zeilen.map(([t, g, a]) => el('div', null, el('span', null, t), el('i', { className: a, style: `width:${Math.max(2, Math.min(100, (Math.log10(g) - 1.7) / 4.2 * 100))}%` }), el('b', null, bytes(g)))), el('p.leise', null, 'Die Balken sind gestaucht (logarithmisch). In Wahrheit ist der Unterschied viel größer.'));
        return { segmente: z.segmente, dreiecke: n.dreiecke.length, ecken: n.ecken.length, volumenExakt: f.exakt, volumenNetz: v, fehler, fehlt: fehlt * 1000, stich: f.r * (1 - Math.cos(Math.PI / z.segmente)) * 1000, kilobyte: obj / 1000 };
      });
    } };
  }
};
