/** Modelle für eine Live-Runde verpacken und wieder auspacken. Der Dienst reicht das Paket ungelesen weiter. */
import { unzipSync, zip } from 'fflate';

import type { Modell } from './lesen.ts';

/** So viel nimmt der Dienst an */
export const HOECHSTENS = 5e6;
const AUSGEPACKT = 400e6;

export async function packen(modelle: Modell[]): Promise<Uint8Array<ArrayBuffer>> {
  const dateien: Record<string, Uint8Array> = { 'ifc.json': new TextEncoder().encode(JSON.stringify(modelle.map(m => m.name))) };
  for (const [i, m] of modelle.entries()) {
    dateien[`${i}.ifc`] = new Uint8Array(await m.datei.arrayBuffer());
  }
  return new Promise((gut, schlecht) => zip(dateien, { level: 9 }, (f, d) => (f ? schlecht(f) : gut(d as Uint8Array<ArrayBuffer>))));
}

/** null, wenn darin keine Modelle liegen, sondern zum Beispiel ein Notebook */
export function auspacken(daten: Uint8Array): { name: string; daten: Blob }[] | null {
  if (daten[0] !== 0x50 || daten[1] !== 0x4b) {
    return null;
  }
  let summe = 0;
  const d = unzipSync(daten, {
    filter: f => {
      summe += f.originalSize;
      return /^(ifc\.json|\d+\.ifc)$/.test(f.name) && summe <= AUSGEPACKT;
    }
  });
  const namen: unknown = d['ifc.json'] && JSON.parse(new TextDecoder().decode(d['ifc.json']));
  return Array.isArray(namen) ? namen.flatMap((n, i) => (d[`${i}.ifc`] ? [{ name: String(n).slice(0, 120), daten: new Blob([d[`${i}.ifc`] as Uint8Array<ArrayBuffer>]) }] : [])) : null;
}
