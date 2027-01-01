/** Prüft eine IDS an den eingeschalteten Modellen. Ohne Oberfläche, damit auch die Lektionen damit prüfen können. */
import type { IDSDocument, IDSEntityResult, IDSSpecificationResult, TranslationService } from '@ifc-lite/ids';

import type { Modell } from './lesen.ts';

export interface IErgebnis {
  spez: IDSSpecificationResult['specification'];
  teile: { modell: Modell; e: IDSEntityResult }[];
  /** Zum Beispiel: Es muss eine geben, oder es darf keine geben */
  anzahl: string;
  lage: 'gut' | 'schlecht' | 'leer' | 'fehler';
}
/** ifc-lite schreibt englische Anführungszeichen. */
export const schoen = (text: string) => text.replace(/"([^"]*)"/g, '„$1“');
export const durchgefallen = (r: IErgebnis) => (r.spez.maxOccurs === 0 ? r.teile : r.teile.filter(t => !t.e.passed));
export const gruende = (wer: TranslationService, r: IErgebnis, e: IDSEntityResult): string => (r.spez.maxOccurs === 0 ? 'Davon darf es keine geben.' : e.requirementResults.filter(x => x.status === 'fail').map(x => `${schoen(wer.describeFailure(x))}.`).join(' '));

/** Gibt null zurück, wenn inzwischen eine andere Prüfung läuft. */
export async function auswerten(doc: IDSDocument, modelle: Modell[], fortschritt: (prozent: number) => void, gilt: () => boolean): Promise<{ wer: TranslationService; ergebnisse: IErgebnis[] } | null> {
  const [{ validateIDS, createTranslationService }, { createDataAccessor }] = await Promise.all([import('@ifc-lite/ids'), import('@ifc-lite/ids/bridge')]);
  const wer = createTranslationService('de'), je: IDSSpecificationResult[][] = [];
  for (const m of modelle) {
    const r = await validateIDS(doc, createDataAccessor(m.store), { modelId: m.summe, schemaVersion: m.store.schemaVersion, entityCount: m.store.entityCount }, {
      translator: wer, includePassingEntities: true, yieldEveryMs: 50, onProgress: f => gilt() && fortschritt(Math.round(f.percentage))
    });
    if (!gilt()) {
      return null;
    }
    je.push(r.specificationResults);
  }
  return {
    wer, ergebnisse: doc.specifications.map((spez, i) => {
      const r = je.map(x => x[i]), teile = r.flatMap((x, j) => x.entityResults.map(e => ({ modell: modelle[j], e })));
      // Über mehrere Modelle zählt die Summe: Türen müssen nicht auch im Tragwerksmodell stehen.
      const zahl = r.reduce((n, x) => n + x.applicableCount, 0), min = spez.minOccurs ?? 0, max = spez.maxOccurs ?? 'unbounded';
      const anzahl = max !== 'unbounded' && zahl > max ? (max === 0 ? `Davon darf es keine geben, gefunden: ${zahl}.` : `Höchstens ${max} erlaubt, gefunden: ${zahl}.`) : zahl < min ? `Mindestens ${min} verlangt, gefunden: ${zahl}.` : '';
      const fehler = r.find(x => x.error)?.error;
      return { spez, teile, anzahl: fehler ?? anzahl, lage: fehler ? 'fehler' : anzahl || (max !== 0 && teile.some(t => !t.e.passed)) ? 'schlecht' : zahl || max === 0 ? 'gut' : 'leer' };
    })
  };
}
