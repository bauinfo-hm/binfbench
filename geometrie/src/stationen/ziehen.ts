/** Aus einem Profil wird ein Körper: hochziehen, drehen, an einer Bahn entlangführen, in eine andere Form überblenden */
import { Brett } from '../brett.ts';
import { bogen, el, flaeche2, kreuztSich, kurz, schwerpunkt2, svg, type V2, type V3 } from '../helfer.ts';
import { ausNetz, K, netz, profil, rechnen, type INetz, type Koerper } from '../kern.ts';
import type { IStation } from '../station.ts';

interface Z { profil: V2[]; art: string; laenge: number; neigung: number; oben: number; verdrehung: number; winkel: number; radius: number; oberkante: string; anteil: number }
const N = 96;
/** N Punkte in gleichem Abstand entlang des Umrisses. Der erste liegt dort, wo die Richtung vom Schwerpunkt nach rechts zeigt. */
function verteilt(p: V2[]): V2[] {
  const q = flaeche2(p) < 0 ? p.slice().reverse() : p, l = q.map((a, i) => { const b = q[(i + 1) % q.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }), u = l.reduce((a, b) => a + b, 0), aus: V2[] = [];
  let i = 0, vor = 0;
  for (let k = 0; k < N; k++) {
    const ziel = u * k / N;
    while (i < q.length - 1 && vor + l[i] < ziel) vor += l[i++];
    const t = l[i] ? (ziel - vor) / l[i] : 0, a = q[i], b = q[(i + 1) % q.length];
    aus.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  const s = schwerpunkt2(q), w = aus.map(a => Math.abs(Math.atan2(a[1] - s[1], a[0] - s[0]))), erst = w.indexOf(Math.min(...w));
  return [...aus.slice(erst), ...aus.slice(0, erst)];
}
/** Loft: unten das Profil, oben ein Kreis oder ein Quadrat mit gleicher Fläche, dazwischen gerade Linien */
function ueberblenden(p: V2[], h: number, oben: string, anteil: number): INetz {
  const a = verteilt(p), s = schwerpunkt2(p), f = Math.abs(flaeche2(p)), r = Math.sqrt(f / Math.PI), k = Math.sqrt(f) / 2;
  const b: V2[] = oben === 'kreis' ? a.map((_, i) => [s[0] + r * Math.cos(2 * Math.PI * i / N), s[1] + r * Math.sin(2 * Math.PI * i / N)]) : verteilt([[s[0] + k, s[1] - k], [s[0] + k, s[1] + k], [s[0] - k, s[1] + k], [s[0] - k, s[1] - k]]);
  const auf = a.map((q, i): V2 => [q[0] + (b[i][0] - q[0]) * anteil, q[1] + (b[i][1] - q[1]) * anteil]);
  const ecken: V3[] = [...a.map((q): V3 => [q[0], q[1], 0]), ...auf.map((q): V3 => [q[0], q[1], h * anteil])], dreiecke: V3[] = [];
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; dreiecke.push([i, j, N + j], [i, N + j, N + i]); }
  for (const t of K.triangulate([a] as never) as unknown as V3[]) dreiecke.push([t[2], t[1], t[0]]);
  for (const t of K.triangulate([auf] as never) as unknown as V3[]) dreiecke.push([t[0] + N, t[1] + N, t[2] + N]);
  return { ecken, dreiecke };
}
const GERADE = 2;
/** Punkt und Richtung auf der Bahn: ein Stück gerade, ein Viertelkreis, wieder gerade */
function bahn(weg: number, r: number): [V2, V2] {
  const b = r * Math.PI / 2;
  if (weg <= GERADE) return [[0, weg], [0, 1]];
  if (weg <= GERADE + b) { const w = (weg - GERADE) / r; return [[r - r * Math.cos(w), GERADE + r * Math.sin(w)], [Math.sin(w), Math.cos(w)]]; }
  return [[r + weg - GERADE - b, GERADE + r], [1, 0]];
}

export const ziehen: IStation<Z> = {
  id: 'ziehen', titel: 'Vom Profil zum Körper', kurz: 'Profil zeichnen und hochziehen, drehen, führen oder überblenden',
  start: { profil: [[0.5, 0], [1.5, 0], [1.5, 0.3], [0.8, 0.3], [0.8, 1.5], [0.5, 1.5]], art: 'extrusion', laenge: 3, neigung: 0, oben: 100, verdrehung: 0, winkel: 360, radius: 3, oberkante: 'kreis', anteil: 1 },
  felder: {
    art: { art: 'wahl', name: 'Was passiert mit dem Profil?', werte: { extrusion: 'Hochziehen', rotation: 'Drehen', bahn: 'Entlangführen', loft: 'Überblenden' }, zeichen: { extrusion: 'M4 20h10l4-4H8zM9 16V4M6 7l3-3 3 3', rotation: 'M12 3v18M5 9c0 4 14 4 14 0M16 11l3-2 2 3', bahn: 'M4 20V12a7 7 0 0 1 7-7h9M17 2l3 3-3 3', loft: 'M4 20h16M7 5a5 2 0 1 0 10 0 5 2 0 1 0-10 0M4 20L7 5M20 20L17 5' } },
    laenge: { art: 'regler', name: 'Länge', einheit: 'm', von: 0.2, bis: 8, schritt: 0.1 }, neigung: { art: 'regler', name: 'Schräg ziehen', einheit: '°', von: 0, bis: 60, schritt: 1 },
    oben: { art: 'regler', name: 'Größe am Ende', einheit: '%', von: 10, bis: 150, schritt: 5 }, verdrehung: { art: 'regler', name: 'Verdrehen', einheit: '°', von: 0, bis: 180, schritt: 5 },
    winkel: { art: 'regler', name: 'Drehwinkel', einheit: '°', von: 10, bis: 360, schritt: 5 }, radius: { art: 'regler', name: 'Radius der Bahn', einheit: 'm', von: 0.5, bis: 6, schritt: 0.1 },
    oberkante: { art: 'wahl', name: 'Form am Ende', werte: { kreis: 'Kreis', quadrat: 'Quadrat' } }, anteil: { art: 'regler', name: 'So weit ist es schon', von: 0.02, bis: 1, schritt: 0.01 }
  },
  werte: {
    flaeche: { name: 'Profilfläche', einheit: 'm²', stellen: 2 }, weg: { name: 'Weg', einheit: 'm', stellen: 2 }, volumen: { name: 'Volumen', einheit: 'm³', stellen: 2 }, gewicht: { name: 'aus Beton (2,5 t/m³)', einheit: 't', stellen: 1 },
    ecken: { name: 'Ecken im Profil' }, gueltig: { name: 'gültiger Körper (1 = ja)' }, hoehe: { name: 'Höhe', einheit: 'm', stellen: 2 }
  },
  auf(h) {
    let letzter = () => undefined as void;
    h.platz.classList.add('geteilt');
    const brett = new Brett('Profil zum Ziehen', [-0.3, -0.3, 2.3, 2.3], () => letzter());
    h.platz.prepend(brett.el);
    brett.el.append(el('p.brettname', null, 'Profil'));
    h.wahl('art');
    const gruppen: Record<string, HTMLElement> = { extrusion: el('div'), rotation: el('div'), bahn: el('div'), loft: el('div') };
    h.regler('laenge', gruppen.extrusion); h.regler('neigung', gruppen.extrusion); h.regler('oben', gruppen.extrusion); h.regler('verdrehung', gruppen.extrusion);
    h.regler('winkel', gruppen.rotation); h.regler('radius', gruppen.bahn); h.regler('laenge', gruppen.loft); h.wahl('oberkante', gruppen.loft);
    for (const [k, g] of Object.entries(gruppen)) { h.eigenes(g); h.nachher(z => { g.hidden = z.art !== k; }); }
    h.abspielen('anteil', 'Entstehen lassen', 3);
    h.zahlen('flaeche', 'weg', 'volumen', 'gewicht');
    let warnung = '';
    h.satz(() => warnung, 'warnung');
    h.satz((z, w) => {
      if (!w.gueltig || z.anteil < 1) return '';
      if (z.art === 'extrusion') return z.oben !== 100 ? 'Wird das Profil unterwegs kleiner oder größer, reicht Fläche mal Weg nicht mehr.' : z.neigung ? 'Schräg gezogen zählt nur die senkrechte Höhe: Volumen = Fläche × Höhe.' : 'Volumen = Fläche × Länge. Verdrehen ändert daran nichts.';
      if (z.art === 'rotation') return 'Volumen = Fläche × Weg des Schwerpunkts (Regel von Guldin). Der rote Punkt im Profil ist der Schwerpunkt.';
      if (z.art === 'bahn') return 'Auch hier gilt: Fläche × Weg des Schwerpunkts.';
      return 'Unten und oben stehen verschiedene Formen. Der Rechner verbindet sie Punkt für Punkt.';
    });
    h.satz(() => 'Zieh die Punkte im Profil. Ein Klick auf + setzt einen neuen, Doppelklick oder Entf löscht.', 'leise');
    h.datei('So steht es in IFC', (z, w) => {
      const p = (v: number) => { const s = String(+v.toFixed(3)); return s.includes('.') ? s : `${s}.`; }, punkte = [...z.profil, z.profil[0]].map(q => `(${p(q[0])},${p(q[1])})`).join(',');
      const kopf = `#10=IFCCARTESIANPOINTLIST2D((${punkte}));\n#11=IFCINDEXEDPOLYCURVE(#10,$,.F.);\n#12=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#11);\n`, s = Math.sin(bogen(z.neigung)), c = Math.cos(bogen(z.neigung));
      if (z.art === 'extrusion') return `${kopf}#13=IFCDIRECTION((${p(s)},0.,${p(c)}));\n${z.oben !== 100 || z.verdrehung ? '/* verjüngt oder verdreht: dafür braucht IFC mehr */\n' : ''}#14=IFCEXTRUDEDAREASOLID(#12,$,#13,${p(z.laenge)});`;
      if (z.art === 'rotation') return `${kopf}#13=IFCAXIS1PLACEMENT(#1,#2);\n#14=IFCREVOLVEDAREASOLID(#12,$,#13,${p(bogen(z.winkel))});`;
      if (z.art === 'bahn') return `${kopf}#13=IFCCOMPOSITECURVE((…),.F.);\n#14=IFCFIXEDREFERENCESWEPTAREASOLID(#12,$,#13,$,$,#3);`;
      return `/* Überblenden kommt in IFC meist als fertiges Netz an,\n   die Bauanleitung geht dabei verloren: */\n#14=IFCTRIANGULATEDFACESET(#15,$,.T.,((1,2,98),(1,98,97),…),$);\n\nEcken im Profil: ${w.ecken}`;
    });
    h.buehne.setzeBlick([0.9, -1.4, 0.9]);
    return {
      zeigen(z, neu) {
        const p = z.profil, kreuzt = kreuztSich(p), f = Math.abs(flaeche2(p)), s = schwerpunkt2(p), b = h.buehne, a = z.anteil;
        const minX = Math.min(...p.map(q => q[0])), maxX = Math.max(...p.map(q => q[0]));
        warnung = kreuzt ? 'Das Profil überschneidet sich selbst. Wo ist jetzt innen? Kein Programm kann daraus sicher einen Körper machen.'
          : z.art === 'rotation' && minX < -1e-9 ? 'Das Profil ragt über die Drehachse. Der Teil links davon fiele beim Drehen auf die andere Hälfte.'
            : z.art === 'bahn' && z.radius < maxX - s[0] + 1e-9 ? `Der Bogen ist enger als das Profil breit. Innen überlappt der Körper sich selbst (rot).` : '';
        const ungueltig = kreuzt || f < 1e-6 || (z.art === 'rotation' && minX < -1e-9);
        letzter = () => {
          const t = brett, o = [t.raster(0.1 * 5)];
          if (z.art === 'rotation') o.push(t.linie([[0, -9], [0, 9]], 'achse'), t.text([0, 2.15], 'Drehachse', 'klein', 6));
          o.push(t.linie(p, kreuzt ? 'profil falsch' : 'profil', true));
          if (!kreuzt && z.art !== 'extrusion' && z.art !== 'loft') o.push(t.kreis(s, 5, 'schwer'));
          p.forEach((q, i) => {
            const r = p[(i + 1) % p.length], l = Math.hypot(r[0] - q[0], r[1] - q[1]), m: V2 = [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2];
            const steil = Math.abs(r[1] - q[1]) > Math.abs(r[0] - q[0]);
            o.push(steil ? t.text(m, kurz(l, 2), 'klein', 12, 4) : t.text(m, kurz(l, 2), 'klein mass', 0, -12));
            if (p.length < 24 && l * t.mass > 46) { const g = svg('g', { class: 'dazu', transform: `translate(${t.x(m[0])} ${t.y(m[1])})`, role: 'button', tabindex: 0, 'aria-label': `Ecke zwischen ${i + 1} und ${(i + 1) % p.length + 1} einfügen` }, svg('circle', { r: 14, class: 'fang' }), svg('circle', { r: 6 }), svg('path', { d: 'M-3.500 0h7M0-3.500v7' })); const dazu = () => { const n = h.z.profil.slice(); n.splice(i + 1, 0, m); h.aendern({ profil: n }); }; g.addEventListener('click', dazu); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dazu(); } }); o.push(g); }
          });
          t.zeichnen(o, p.map((q, i) => ({ id: `q${i}`, ort: q, name: `Ecke ${i + 1}`, raster: 0.05, bewegt: w => { const n = h.z.profil.slice(); n[i] = w; h.aendern({ profil: n }); }, weg: () => { if (h.z.profil.length > 3) { const n = h.z.profil.slice(); n.splice(i, 1); h.aendern({ profil: n }); } } })));
        };
        letzter();
        b.leeren(); b.grund(z.art === 'bahn' ? 16 : 10); b.setzeGriffe([]);
        const nichts = { flaeche: kreuzt ? null : f, weg: null, volumen: null, gewicht: null, ecken: p.length, gueltig: 0, hoehe: null };
        if (ungueltig) { b.strecken(p.map((q, i) => { const r = p[(i + 1) % p.length]; return [[q[0], q[1], 0], [r[0], r[1], 0]]; }), 'rot', 4); b.fertig(neu); return nichts; }
        return rechnen(() => {
          let k: Koerper | null = null, n: INetz, weg: number, v: number;
          const flach = profil(p);
          if (z.art === 'extrusion') {
            const hoehe = z.laenge * Math.cos(bogen(z.neigung)), quer = Math.sin(bogen(z.neigung)) * z.laenge, o = 1 + (z.oben / 100 - 1) * a;
            k = flach.translate([-s[0], -s[1]]).extrude(hoehe * a, z.verdrehung ? 40 : z.oben !== 100 ? 1 : 0, z.verdrehung * a, o).translate([s[0], s[1], 0]);
            if (quer) k = k.transform([1, 0, 0, 0, 0, 1, 0, 0, quer / hoehe, 0, 1, 0, 0, 0, 0, 1]);
            weg = z.laenge * a;
            b.strecken([[[s[0], s[1], 0], [s[0] + quer * a, s[1], hoehe * a]]], 'a', 4, { vorn: true });
          } else if (z.art === 'rotation') {
            k = flach.revolve(72, z.winkel * a); weg = s[0] * bogen(z.winkel * a);
            const bahnS: V3[] = Array.from({ length: 49 }, (_, i) => { const w = bogen(z.winkel * a) * i / 48; return [s[0] * Math.cos(w), s[0] * Math.sin(w), s[1]]; });
            b.zug3(bahnS, 'a', 4, { vorn: true }); b.strecken([[[0, 0, -0.3], [0, 0, Math.max(...p.map(q => q[1])) + 0.5]]], 'rot', 3, { gestrichelt: true });
          } else if (z.art === 'bahn') {
            const ganz = 2 * GERADE + z.radius * Math.PI / 2; weg = ganz * a;
            k = flach.translate([-s[0], 0]).extrude(weg, 64).warp(q => { const [o, r] = bahn(q[2], z.radius); const [x, y] = q; q[0] = o[0] + r[1] * x; q[1] = o[1] - r[0] * x; q[2] = y; });
            b.zug3(Array.from({ length: 65 }, (_, i): V3 => { const o = bahn(weg * i / 64, z.radius)[0]; return [o[0], o[1], s[1]]; }), 'a', 4, { vorn: true });
          } else { k = ausNetz(ueberblenden(p, z.laenge, z.oberkante, a)); weg = z.laenge * a; }
          n = netz(k); v = Math.abs(k.volume());
          const ueberlappt = z.art === 'bahn' && !!warnung;
          b.koerper(n, { farbe: 'koerper', innenRot: ueberlappt, kanten: z.art === 'loft' || z.verdrehung && z.art === 'extrusion' ? 'keine' : 'knick' });
          // Das Profil am Anfang bleibt sichtbar.
          const unten = (q: V2): V3 => z.art === 'rotation' ? [q[0], 0, q[1]] : z.art === 'bahn' ? [q[0] - s[0], 0, q[1]] : [q[0], q[1], 0];
          b.strecken(p.map((q, i) => [unten(q), unten(p[(i + 1) % p.length])]), 'b', 5);
          b.fertig(neu);
          const hoehen = n.ecken.map(e => e[2]);
          return { flaeche: f, weg, volumen: ueberlappt ? null : v, gewicht: ueberlappt ? null : v * 2.5, ecken: p.length, gueltig: ueberlappt ? 0 : 1, hoehe: Math.max(...hoehen) - Math.min(...hoehen) };
        });
      },
      zu() { brett.zu(); }
    };
  }
};
