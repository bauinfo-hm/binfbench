/** Was sich in einer Tabelle seit dem letzten Mal geändert hat, damit man es nach dem Ausführen sieht. */
import type { Wert } from './texte.ts';

export interface IStandZeile {
  werte: Wert[];
  art: 'gleich' | 'neu' | 'anders' | 'weg';
  /** Spalten mit neuem Wert */
  anders: number[];
}

/** `schluessel`: woran man eine Zeile wiedererkennt. Gelöschte Zeilen bleiben dort stehen, wo sie waren. */
export function vergleichen(vorher: { k: string; werte: Wert[] }[] | undefined, jetzt: { k: string; werte: Wert[] }[]): IStandZeile[] {
  if (!vorher) {
    return jetzt.map(({ werte }) => ({ werte, art: 'gleich', anders: [] }));
  }
  const alt = new Map(vorher.map(z => [z.k, z.werte]));
  const da = new Set(jetzt.map(z => z.k));
  const zeilen = jetzt.map(({ k, werte }): IStandZeile & { k: string } => {
    const davor = alt.get(k);
    const anders = davor ? werte.flatMap((w, i) => (String(w) !== String(davor[i]) || (w === null) !== (davor[i] === null) ? [i] : [])) : [];
    return { k, werte, art: !davor ? 'neu' : anders.length ? 'anders' : 'gleich', anders };
  });
  vorher.forEach(({ k, werte }, i) => {
    if (!da.has(k)) {
      const davor = i ? zeilen.findIndex(z => z.k === vorher[i - 1].k) : -1;
      zeilen.splice(davor + 1, 0, { k, werte, art: 'weg', anders: [] });
    }
  });
  return zeilen.map(({ k, ...rest }) => rest);
}
