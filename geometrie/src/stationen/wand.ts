/** Bauanleitung oder Ergebnis: dieselbe Wand mit Maßen und Regeln, und als Netz ohne Gedächtnis */
import { abstand, de, el, kurz, type V3 } from '../helfer.ts';
import { alsObj, K, netz, rechnen, volumen, type INetz } from '../kern.ts';
import type { IStation } from '../station.ts';

interface Z { dicke: number; breite: number; lage: number; stand: string; ecken: V3[]; dreiecke: V3[] }
const L = 5.25, H = 2.5, HF = 1.2, BR = 0.9;
const q = (b: number, t: number, h: number, x = 0, y = 0, z = 0) => K.Manifold.cube([b, t, h]).translate([x, y, z]);

export const wand: IStation<Z> = {
  id: 'wand', titel: 'Bauanleitung oder Ergebnis?', kurz: 'Eine Wand mit Fenster mit Maßen ändern, dann als Netz exportieren',
  start: { dicke: 24, breite: 1.4, lage: 1, stand: 'fertig', ecken: [], dreiecke: [] },
  muster: { ecken: [[0, 0, 0]], dreiecke: [[0, 0, 0]] },
  felder: {
    dicke: { art: 'regler', name: 'Wanddicke', einheit: 'cm', von: 10, bis: 50, schritt: 1 }, breite: { art: 'regler', name: 'Fensterbreite', einheit: 'm', von: 0.5, bis: 3, schritt: 0.05 }, lage: { art: 'regler', name: 'Fenster, Abstand von links', einheit: 'm', von: 0, bis: 5, schritt: 0.05 },
    stand: { art: 'wahl', name: 'Schritte der Bauanleitung', werte: { quader: '1 Quader', oeffnung: '2 Öffnung', fertig: '3 Abziehen' } }
  },
  werte: {
    dicke: { name: 'Wanddicke', einheit: 'cm', stellen: 0 }, duennste: { name: 'dünnste Stelle', einheit: 'cm', stellen: 1 }, dickste: { name: 'dickste Stelle', einheit: 'cm', stellen: 1 }, volumen: { name: 'Volumen', einheit: 'm³', stellen: 3 },
    byte: { name: 'Dateigröße', einheit: 'Byte' }, verstoesse: { name: 'verletzte Regeln' }, netz: { name: 'als Netz (1 = ja)' }, dreiecke: { name: 'Dreiecke' }, ecken: { name: 'Ecken' }, bewegt: { name: 'von Hand bewegte Ecken' }
  },
  auf(h) {
    const rezept = h.eigenes(el('div')), frei = h.eigenes(el('div'));
    h.wahl('stand', rezept); h.regler('dicke', rezept); h.regler('breite', rezept); h.regler('lage', rezept);
    h.knopf('Als Netz exportieren', () => h.aendern(rechnen(() => { const n = netz(ganz(h.z)); return { ecken: n.ecken.map(e => e.map(v => +v.toFixed(4)) as V3), dreiecke: n.dreiecke }; })), 'M12 3v12M7 10l5 5 5-5M4 20h16', rezept).classList.remove('zweit');
    frei.append(el('p.gross', null, 'Die Regler sind weg. Im Netz stehen nur noch Ecken und Dreiecke.'), el('p', null, 'Mach die Wand 30 cm dick, indem du an den Ecken ziehst. Die hinteren sind blau.'));
    h.knopf('Zurück zur Bauanleitung', () => h.aendern({ ecken: [], dreiecke: [] }, true), 'M9 5L4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3', frei);
    frei.append(el('p.leise', null, 'Zurück geht es nur, weil das Labor die Bauanleitung aufgehoben hat. Aus dem Netz allein kann sie niemand sicher wiederherstellen.'));
    h.nachher(z => { rezept.hidden = !!z.ecken.length; frei.hidden = !z.ecken.length; });
    h.zahlen('volumen', 'byte', 'ecken', 'dreiecke');
    h.eigenes(el('h2', null, 'Was weiß das Modell?'));
    h.pruefungen((z, w) => {
      const r = z.ecken.length > 0;
      return [[!r, 'Dicke.', r ? w.duennste === w.dickste ? `Messbar: ${kurz(w.duennste!, 1)} cm. Gespeichert ist sie nirgends.` : `Irgendwo zwischen ${kurz(w.duennste!, 1)} und ${kurz(w.dickste!, 1)} cm.` : `${z.dicke} cm, als Zahl gespeichert.`],
        [!r, 'Fenster.', r ? 'Ein Loch. Dass es ein Fenster ist, weiß niemand mehr.' : `${de(z.breite)} m breit, ${de(z.lage)} m von links.`],
        ...regeln(z).map(([ok, n, t]): [boolean | null, string, string] => [r ? null : ok, n, r ? 'Ohne Maße prüft das keiner mehr.' : t])];
    });
    h.satz(z => z.ecken.length ? '' : 'Die Mindestmaße sind Beispielregeln.', 'leise');
    h.datei('So steht es in der Datei', z => z.ecken.length ? alsObj({ ecken: z.ecken, dreiecke: z.dreiecke }, 'Nur noch das Ergebnis').slice(0, 1400) : `Wand     = Quader ${de(L)} × ${de(z.dicke / 100)} × ${de(H)}\nÖffnung  = Quader ${de(z.breite)} × ${de(z.dicke / 100)} × ${de(HF)}\n           bei ${de(z.lage)} von links, ${de(BR)} über dem Boden\nErgebnis = Wand − Öffnung`, true);
    const regeln = (z: Z): [boolean, string, string][] => { const r = L - z.lage - z.breite; return [[z.lage >= 0.25 && r >= 0.25, 'Abstand zum Rand.', `Mindestens 0,25 m, hier links ${de(z.lage)} m und rechts ${de(r)} m.`]]; };
    const ganz = (z: Z) => q(L, z.dicke / 100, H).subtract(q(z.breite, z.dicke / 100 + 0.02, HF, z.lage, -0.01, BR));
    return { zeigen(z, neu) {
      const b = h.buehne, roh = z.ecken.length > 0 && z.dreiecke.every(d => d.every(i => Number.isInteger(i) && i >= 0 && i < z.ecken.length));
      b.leeren(); b.grund(10, [L / 2, 0, 0]);
      const urform = (): INetz => rechnen(() => netz(ganz(z)));
      if (roh) {
        const n = { ecken: z.ecken, dreiecke: z.dreiecke }, ur = urform(), halb = z.dicke / 200;
        // Hinten ist, was im Export hinten lag: Die Ecken stehen in derselben Reihenfolge.
        const hinten = z.ecken.map((_, i) => (ur.ecken[i]?.[1] ?? 0) > halb);
        const ds = z.ecken.flatMap((e, i) => hinten[i] ? z.ecken.filter((f, j) => !hinten[j] && abstand(ur.ecken[i], ur.ecken[j]) <= z.dicke / 100 + 1e-3).map(f => (e[1] - f[1]) * 100) : []);
        b.koerper(n, { kanten: 'alle', innenRot: true });
        b.setzeGriffe(z.ecken.map((e, i) => ({ id: `w${i}`, ort: e, name: `Ecke ${i + 1}`, frei: 'xyz', raster: 0.02, farbe: hinten[i] ? 'a' : undefined, bewegt: o => { const m = h.z.ecken.slice(); m[i] = o; h.aendern({ ecken: m }); } })));
        b.fertig(neu);
        return { dicke: null, duennste: ds.length ? +Math.min(...ds).toFixed(2) : 0, dickste: ds.length ? +Math.max(...ds).toFixed(2) : 0, volumen: volumen(n), byte: alsObj(n).length, verstoesse: 0, netz: 1, dreiecke: n.dreiecke.length, ecken: n.ecken.length, bewegt: z.ecken.filter((e, i) => ur.ecken[i] && abstand(e, ur.ecken[i]) > 0.005).length };
      }
      const schlecht = regeln(z).filter(r => !r[0]).length, n = rechnen(() => netz(z.stand === 'fertig' ? ganz(z) : q(L, z.dicke / 100, H)));
      b.koerper(n, { farbe: z.stand === 'fertig' && schlecht ? 'rot' : 'koerper' });
      if (z.stand === 'oeffnung') b.koerper(rechnen(() => netz(q(z.breite, z.dicke / 100 + 0.3, HF, z.lage, -0.15, BR))), { farbe: 'b' });
      b.setzeGriffe(z.stand === 'quader' ? [] : [{ id: 'f', ort: [z.lage + z.breite / 2, -0.15, BR + HF / 2], name: 'Fenster verschieben', text: '↔', farbe: 'b', frei: 'x', raster: 0.05, bewegt: o => h.aendern({ lage: Math.min(5, Math.max(0, +(o[0] - z.breite / 2).toFixed(2))) }) }]);
      b.fertig(neu);
      return { dicke: z.dicke, duennste: z.dicke, dickste: z.dicke, volumen: volumen(n), byte: JSON.stringify({ laenge: L, hoehe: H, dicke: z.dicke, fenster: { breite: z.breite, hoehe: HF, links: z.lage, bruestung: BR } }).length, verstoesse: schlecht, netz: 0, dreiecke: n.dreiecke.length, ecken: n.ecken.length, bewegt: 0 };
    } };
  }
};
