/** Verschieben, Drehen, Skalieren: Auf die Reihenfolge kommt es an. Alles zusammen passt in eine Matrix. */
import { Matrix4 } from 'three';
import { abstand, bogen, de, el, kurz, zeichen, type V3 } from '../helfer.ts';
import { K, netz, rechnen, type INetz } from '../kern.ts';
import type { IStation } from '../station.ts';

interface ISchritt { art: string; x: number; y: number; w: number; f: number }
interface Z { schritte: ISchritt[]; anteil: number; umgekehrt: boolean; mitZiel: boolean; ziel: { x: number; y: number; w: number; f: number } }
const NAME: Record<string, string> = { verschieben: 'Verschieben', drehen: 'Drehen', skalieren: 'Vergrößern' };
const PFAD: Record<string, string> = { verschieben: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', drehen: 'M20 12a8 8 0 1 1-3-6.200M20 3v5h-5', skalieren: 'M4 14v6h6M20 10V4h-6M4 20l7-7M20 4l-7 7' };
const matrix = (s: ISchritt, t = 1): Matrix4 => s.art === 'verschieben' ? new Matrix4().makeTranslation(s.x * t, s.y * t, 0) : s.art === 'drehen' ? new Matrix4().makeRotationZ(bogen(s.w * t)) : new Matrix4().makeScale(1 + (s.f - 1) * t, 1 + (s.f - 1) * t, 1 + (s.f - 1) * t);
const alle = (l: ISchritt[]): Matrix4 => l.reduce((m, s) => matrix(s).multiply(m), new Matrix4());
const mal4 = (m: Matrix4, p: V3): V3 => { const e = m.elements; return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]]; };
let haus: INetz;

export const bewegen: IStation<Z> = {
  id: 'bewegen', titel: 'Verschieben, drehen, vergrößern', kurz: 'Transformationen nacheinander ausführen, Reihenfolge und Matrix',
  start: { schritte: [{ art: 'verschieben', x: 4, y: 0, w: 0, f: 1 }, { art: 'drehen', x: 0, y: 0, w: 60, f: 1 }], anteil: 1, umgekehrt: false, mitZiel: false, ziel: { x: 3, y: 3, w: 90, f: 1 } },
  felder: { anteil: { art: 'regler', name: 'So weit ist es schon', von: 0, bis: 1, schritt: 0.01 }, umgekehrt: { art: 'schalter', name: 'Andere Reihenfolge daneben zeigen' }, mitZiel: { art: 'schalter', name: 'Ziel zeigen' } },
  werte: {
    x: { name: 'Hausecke x', einheit: 'm', stellen: 2 }, y: { name: 'Hausecke y', einheit: 'm', stellen: 2 }, winkel: { name: 'Drehung', einheit: '°', stellen: 0 }, groesse: { name: 'Größe', einheit: '%', stellen: 0 },
    unterschied: { name: 'Abstand der beiden Ergebnisse', einheit: 'm', stellen: 2 }, abweichung: { name: 'größter Abstand zum Ziel', einheit: 'm', stellen: 2 }, schritte: { name: 'Schritte' }
  },
  auf(h) {
    const setze = (i: number, p: Partial<ISchritt>) => h.aendern({ schritte: h.z.schritte.map((s, j) => j === i ? { ...s, ...p } : s) });
    const liste = h.eigenes(el('ol.schritte'));
    let gebaut = '';
    const bauen = () => {
      const s = h.z.schritte, stand = s.map(x => x.art).join();
      if (stand === gebaut) { malen.forEach(m => m()); return; }
      gebaut = stand; malen = [];
      liste.replaceChildren(...s.map((x, i) => {
        const regler = (name: string, k: 'x' | 'y' | 'w' | 'f', von: number, bis: number, schritt: number, einheit: string) => {
          const e = el('input', { type: 'range', min: String(von), max: String(bis), step: String(schritt), 'aria-label': `Schritt ${i + 1}, ${name}`, oninput: () => setze(i, { [k]: +e.value }) }), a = el('output');
          malen.push(() => { const v = h.z.schritte[i][k]; e.value = String(v); a.textContent = `${k === 'f' ? de(v, 1) : kurz(v, 1)}${einheit}`; });
          return el('div.regler', null, el('span', null, name), a, e);
        };
        const tausch = (j: number) => { const n = h.z.schritte.slice(); [n[i], n[j]] = [n[j], n[i]]; h.aendern({ schritte: n }); };
        return el('li', null, el('div.kopf', null, zeichen(PFAD[x.art]), el('b', null, `${i + 1}. ${NAME[x.art]}`),
          el('button.still', { type: 'button', title: 'Früher ausführen', 'aria-label': `${NAME[x.art]} früher ausführen`, disabled: !i, onclick: () => tausch(i - 1) }, zeichen('M6 14l6-6 6 6')),
          el('button.still', { type: 'button', title: 'Später ausführen', 'aria-label': `${NAME[x.art]} später ausführen`, disabled: i === s.length - 1, onclick: () => tausch(i + 1) }, zeichen('M6 10l6 6 6-6')),
          el('button.still', { type: 'button', title: 'Schritt entfernen', 'aria-label': `${NAME[x.art]} entfernen`, disabled: s.length < 2, onclick: () => h.aendern({ schritte: h.z.schritte.filter((_, j) => j !== i) }) }, zeichen('M6 6l12 12M18 6L6 18'))),
        ...x.art === 'verschieben' ? [regler('nach x', 'x', -6, 6, 0.5, ' m'), regler('nach y', 'y', -6, 6, 0.5, ' m')] : x.art === 'drehen' ? [regler('um den Nullpunkt', 'w', -180, 180, 5, '°')] : [regler('mal', 'f', 0.2, 3, 0.1, '')]);
      }));
      malen.forEach(m => m());
    };
    let malen: (() => void)[] = [];
    const dazu = h.eigenes(el('div.reihe'));
    for (const a of Object.keys(NAME)) h.knopf(NAME[a], () => { if (h.z.schritte.length < 5) h.aendern({ schritte: [...h.z.schritte, { art: a, x: a === 'verschieben' ? 1 : 0, y: 0, w: a === 'drehen' ? 30 : 0, f: a === 'skalieren' ? 1.5 : 1 }] }); }, 'M12 5v14M5 12h14', dazu);
    h.abspielen('anteil', 'Nacheinander ausführen', 4);
    h.schalter('umgekehrt');
    h.zahlen('x', 'y', 'winkel', 'groesse');
    h.satz((z, w) => z.umgekehrt ? w.unterschied! > 0.01 ? `Dieselben Schritte rückwärts enden ${de(w.unterschied!)} m daneben (orange). Gedreht wird immer um den Nullpunkt, nicht um das Haus.` : 'Hier kommt beides aufs Gleiche heraus.' : '');
    h.satz((z, w) => z.mitZiel ? w.abweichung! < 0.05 ? 'Das Haus steht genau auf dem Grundstück.' : `Zum Ziel fehlen noch ${de(w.abweichung!)} m.` : '');
    const m4 = el('table.matrix');
    h.eigenes(el('details', null, el('summary', null, 'Alle Schritte in einer Matrix'), m4, el('p.leise', null, 'Blau: drehen und vergrößern. Orange: verschieben. Jede Folge von Schritten lässt sich zu einer solchen Tabelle zusammenfassen. So speichert ein Programm die Lage jedes Bauteils.')));
    h.buehne.setzeBlick([0.25, -1.1, 1.3]);
    return { zeigen(z, neu) {
      haus ??= rechnen(() => netz(K.Manifold.cube([2, 1.2, 1]).add(K.Manifold.cube([0.8, 2, 1])).add(K.Manifold.cube([0.3, 0.3, 1.6]).translate([1.5, 0.3, 0]))));
      const b = h.buehne, n = z.schritte.length, bis = z.anteil * n, ganz = Math.min(n, Math.floor(bis + 1e-9));
      bauen();
      b.leeren(); b.grund(16); b.kreuz(new Matrix4(), 1.2, true);
      const lagen: Matrix4[] = [new Matrix4()];
      for (let i = 0; i < ganz; i++) lagen.push(matrix(z.schritte[i]).multiply(lagen.at(-1)!));
      const jetzt = ganz < n ? matrix(z.schritte[ganz], bis - ganz).multiply(lagen.at(-1)!) : lagen.at(-1)!;
      (ganz < n ? lagen : lagen.slice(0, -1)).forEach((l, i) => { b.koerper(haus, { farbe: 'koerper', durchsicht: 0.16, lage: l }); b.schild(i ? `nach ${i}` : 'Start', mal4(l, [1, 0.6, 1.3]), 'zwischen'); });
      const weg: V3[] = [];
      for (let i = 0; i < n; i++) { const vor = alle(z.schritte.slice(0, i)); for (let t = 0; t <= 12; t++) if (i + t / 12 <= bis + 1e-9) weg.push(mal4(matrix(z.schritte[i], t / 12).multiply(vor), [0, 0, 0.02])); }
      if (weg.length > 1) b.zug3(weg, 'a', 3, { gestrichelt: true });
      b.koerper(haus, { farbe: 'a', lage: jetzt });
      const ende = alle(z.schritte), andere = alle(z.schritte.slice().reverse());
      if (z.umgekehrt) { b.koerper(haus, { farbe: 'b', lage: andere, durchsicht: 0.75 }); b.schild('andere Reihenfolge', mal4(andere, [1, 0.6, 1.9])); }
      const ziel = new Matrix4().makeTranslation(z.ziel.x, z.ziel.y, 0).multiply(new Matrix4().makeRotationZ(bogen(z.ziel.w))).multiply(new Matrix4().makeScale(z.ziel.f, z.ziel.f, z.ziel.f));
      if (z.mitZiel) { b.koerper(haus, { farbe: 'gut', lage: ziel, durchsicht: 0.3 }); b.schild('Ziel', mal4(ziel, [1, 0.6, 1.9])); }
      b.setzeGriffe([]); b.fertig(neu);
      const e = ende.elements, weit = (m: Matrix4) => Math.max(...haus.ecken.map(p => abstand(mal4(ende, p), mal4(m, p))));
      m4.replaceChildren(...[0, 1, 2, 3].map(r => el('tr', null, ...[0, 1, 2, 3].map(c => el('td', { className: r < 3 ? c < 3 ? 'a' : 'b' : '' }, de(e[c * 4 + r]))))));
      return { x: e[12], y: e[13], winkel: Math.atan2(e[1], e[0]) * 180 / Math.PI, groesse: Math.hypot(e[0], e[1]) * 100, unterschied: weit(andere), abweichung: weit(ziel), schritte: n };
    } };
  }
};
