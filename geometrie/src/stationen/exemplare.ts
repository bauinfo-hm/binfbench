/** Einmal speichern, oft verwenden: Verweise auf einen Typ gegen Kopien */
import { Matrix4 } from 'three';
import { bytes } from '../helfer.ts';
import { alsObj, K, netz, rechnen, type INetz } from '../kern.ts';
import type { IStation } from '../station.ts';

interface Z { anzahl: number; art: string; breite: number; sprossen: number }
const ALT = 120;
const fenster = (b: number, s: number): INetz => rechnen(() => {
  let k = K.Manifold.cube([b, 0.12, 1.5]).subtract(K.Manifold.cube([b - 0.16, 1, 1.34]).translate([0.08, -0.5, 0.08]));
  for (let i = 1; i <= s; i++) k = k.add(K.Manifold.cube([0.05, 0.08, 1.4]).translate([b * i / (s + 1) - 0.025, 0.02, 0.05]));
  if (s) k = k.add(K.Manifold.cube([b - 0.1, 0.08, 0.05]).translate([0.05, 0.02, 0.9]));
  return netz(k);
});

export const exemplare: IStation<Z> = {
  id: 'exemplare', titel: 'Einmal speichern, oft verwenden', kurz: 'Fassade mit vielen gleichen Fenstern: Typ oder Kopie',
  start: { anzahl: 40, art: 'kopie', breite: ALT, sprossen: 1 },
  felder: {
    anzahl: { art: 'regler', name: 'Fenster', von: 1, bis: 200, schritt: 1 }, art: { art: 'wahl', name: 'So sind sie gespeichert', werte: { kopie: 'Jedes für sich', verweis: 'Ein Typ für alle' } },
    breite: { art: 'regler', name: 'Breite ändern', einheit: 'cm', von: 60, bis: 160, schritt: 5 }, sprossen: { art: 'regler', name: 'Sprossen', von: 0, bis: 4, schritt: 1 }
  },
  werte: { anzahl: { name: 'Fenster zu sehen' }, geaendert: { name: 'davon geändert' }, gezeichnet: { name: 'Dreiecke zu sehen' }, gespeichert: { name: 'Dreiecke gespeichert' }, kilobyte: { name: 'Dateigröße', einheit: 'KB', stellen: 1 }, verweise: { name: 'ein Typ für alle (1 = ja)' }, breite: { name: 'Breite', einheit: 'cm' } },
  auf(h) {
    h.wahl('art'); h.regler('anzahl'); h.regler('breite'); h.regler('sprossen');
    h.zahlen('gezeichnet', 'gespeichert', 'geaendert', 'kilobyte');
    h.satz((z, w) => z.breite === ALT ? 'Ändere die Breite. Was passiert mit den anderen Fenstern?' : z.art === 'verweis' ? 'Eine Änderung am Typ, und alle Fenster folgen.' : `Nur ein Fenster hat sich geändert. Für die übrigen ${w.anzahl! - 1} müsstest du dasselbe noch einmal tun.`);
    h.datei('So steht es in IFC', (z, w) => z.art === 'verweis' ? `#50=IFCREPRESENTATIONMAP(#51,#52);   ← die Form, einmal\n\n#60=IFCMAPPEDITEM(#50,#61);   ← Fenster 1: nur ein Verweis\n#62=IFCMAPPEDITEM(#50,#63);   ← Fenster 2\n… ${z.anzahl} Verweise` : `#60=IFCTRIANGULATEDFACESET(…);   ← Fenster 1, ${bytes(w.kilobyte! * 1000 / z.anzahl)}\n#70=IFCTRIANGULATEDFACESET(…);   ← Fenster 2, noch einmal alles\n… ${z.anzahl} vollständige Formen`);
    h.buehne.setzeBlick([0.35, -1.5, 0.35]);
    return { zeigen(z, neu) {
      const b = h.buehne, typ = z.art === 'verweis', reihe = Math.ceil(Math.sqrt(z.anzahl * 1.8)), neues = fenster(z.breite / 100, z.sprossen), altes = typ ? neues : fenster(ALT / 100, z.sprossen), ausgabe: [Matrix4, number][] = [];
      for (let i = 0; i < z.anzahl; i++) { const br = (typ || !i ? z.breite : ALT) / 100, sp = i % reihe, ge = Math.floor(i / reihe); ausgabe.push([new Matrix4().makeTranslation(sp * 2 + 1 - br / 2, 0, ge * 2.8 + 0.9), i]); }
      const zeilen = Math.ceil(z.anzahl / reihe), B = reihe * 2, H = zeilen * 2.8;
      b.leeren(); b.grund(Math.max(12, B + 4), [B / 2, 0, 0]);
      const wand: INetz = { ecken: [[0, 0.06, 0], [B, 0.06, 0], [B, 0.06, H], [0, 0.06, H], [0, 0.4, 0], [B, 0.4, 0], [B, 0.4, H], [0, 0.4, H]], dreiecke: [[0, 1, 2], [0, 2, 3], [5, 4, 7], [5, 7, 6], [3, 2, 6], [3, 6, 7], [1, 5, 6], [1, 6, 2], [4, 0, 3], [4, 3, 7]] };
      b.koerper(wand, { farbe: 'koerper' });
      const anders = z.breite !== ALT;
      b.vielfach(neues, typ ? ausgabe.map(a => a[0]) : [ausgabe[0][0]], anders ? 'b' : 'a');
      if (!typ && z.anzahl > 1) b.vielfach(altes, ausgabe.slice(1).map(a => a[0]), 'a');
      b.setzeGriffe([]); b.fertig(neu);
      const form = alsObj(neues).length, t = neues.dreiecke.length;
      // Ein Verweis kostet in IFC etwa 90 Zeichen: Nummer, Verweis auf die Form, Lage.
      return { anzahl: z.anzahl, geaendert: anders ? typ ? z.anzahl : 1 : 0, gezeichnet: t * z.anzahl, gespeichert: typ ? t : t * z.anzahl, kilobyte: (typ ? form + 90 * z.anzahl : form * z.anzahl) / 1000, verweise: typ ? 1 : 0, breite: z.breite };
    } };
  }
};
