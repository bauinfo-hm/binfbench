/** Merkt sich die letzte Arbeit in diesem Browser, damit ein Neuladen nichts kostet. Nur die Seite selbst kommt daran. */
import type { IStand } from './stand.ts';

export interface IArbeit {
  zeit: number;
  modelle: { name: string; quelle: string; daten: Blob }[];
  stand: IStand | null;
  bcf: Uint8Array | null;
  ids: { name: string; text: string } | null;
}
const HOECHSTENS = 200e6;

const laden = (): Promise<IDBDatabase> => new Promise((gut, schlecht) => {
  const a = indexedDB.open('binf-ifc', 1);
  a.onupgradeneeded = () => a.result.createObjectStore('arbeit');
  a.onsuccess = () => gut(a.result);
  a.onerror = () => schlecht(a.error);
});
async function mit<T>(art: IDBTransactionMode, tun: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await laden();
    try {
      return await new Promise<T>((gut, schlecht) => {
        const t = db.transaction('arbeit', art), a = tun(t.objectStore('arbeit'));
        t.oncomplete = () => gut(a.result);
        t.onerror = t.onabort = () => schlecht(t.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return undefined; // gesperrter oder voller Speicher: Dann merkt sich die Seite eben nichts.
  }
}
/** So liegt die Arbeit im Speicher. Die Modelle stehen einzeln daneben, damit sie nicht bei jeder Änderung neu geschrieben werden. */
type Abgelegt = Omit<IArbeit, 'modelle'> & { modelle: { name: string; quelle: string; summe: string }[] };

export async function gemerkt(): Promise<IArbeit | undefined> {
  const a = await mit('readonly', s => s.get('letzte') as IDBRequest<Abgelegt | undefined>);
  const daten = await Promise.all((a?.modelle ?? []).map(m => mit('readonly', s => s.get(m.summe) as IDBRequest<ArrayBuffer | undefined>)));
  return a && daten.every(d => d) ? { ...a, modelle: a.modelle.map((m, i) => ({ ...m, daten: new Blob([daten[i]!]) })) } : undefined;
}
export const vergessen = (): Promise<unknown> => {
  ['binf-ifc-ids-entwurf', 'binf-ifc-preise', 'binf-ifc-spalten'].forEach(x => localStorage.removeItem(x));
  return mit('readwrite', s => s.clear());
};
export async function merken(a: Omit<IArbeit, 'modelle'> & { modelle: (IArbeit['modelle'][number] & { summe: string })[] }): Promise<void> {
  if (a.modelle.reduce((n, m) => n + m.daten.size, 0) > HOECHSTENS) {
    return;
  }
  const da = ((await mit('readonly', s => s.getAllKeys())) ?? []).map(String);
  for (const alt of da.filter(x => x !== 'letzte' && !a.modelle.some(m => m.summe === x))) {
    await mit('readwrite', s => s.delete(alt));
  }
  for (const m of a.modelle.filter(x => !da.includes(x.summe))) {
    // Nicht als Blob: Den nimmt Safari im privaten Fenster nicht an.
    const daten = await m.daten.arrayBuffer();
    await mit('readwrite', s => s.put(daten, m.summe));
  }
  await mit('readwrite', s => s.put({ ...a, modelle: a.modelle.map(({ name, quelle, summe }) => ({ name, quelle, summe })) } satisfies Abgelegt, 'letzte'));
}
