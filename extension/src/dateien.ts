import { PageConfig, URLExt } from '@jupyterlab/coreutils';
import type { Contents } from '@jupyterlab/services';

import { WORKSHOP } from './bereich';
import { alsFremd } from './vertrauen';

export type Bytes = Uint8Array<ArrayBuffer>;

export interface IEintrag {
  pfad: string;
  geaendert: string;
}

/** Alle Dateien der Arbeitsumgebung, ohne versteckte Dateien. Nur die Herkunft geladener Repos kommt mit. */
export async function auflisten(contents: Contents.IManager, ordner = ''): Promise<IEintrag[]> {
  const modell = await contents.get(ordner, { content: true });
  const ergebnis: IEintrag[] = [];
  for (const kind of (modell.content ?? []) as Contents.IModel[]) {
    if (kind.name.startsWith('.') && kind.name !== '.binf-git.json') {
      continue;
    }
    if (kind.type === 'directory') {
      ergebnis.push(...(await auflisten(contents, kind.path)));
    } else {
      ergebnis.push({ pfad: kind.path, geaendert: kind.last_modified });
    }
  }
  return ergebnis;
}

export async function lesen(contents: Contents.IManager, pfad: string): Promise<Bytes> {
  const modell = await contents.get(pfad, { content: true });
  if (modell.format === 'base64') {
    const roh = atob((modell.content as string).replace(/\s/g, ''));
    return Uint8Array.from(roh, z => z.charCodeAt(0));
  }
  const text =
    typeof modell.content === 'string' ? modell.content : JSON.stringify(modell.content, null, 1);
  return new TextEncoder().encode(text);
}

export async function schreiben(
  contents: Contents.IManager,
  pfad: string,
  daten: Bytes
): Promise<void> {
  const teile = pfad.split('/');
  const name = teile.pop()!;
  let ordner = '';
  for (const teil of teile) {
    ordner = ordner ? `${ordner}/${teil}` : teil;
    try {
      await contents.get(ordner, { content: false });
    } catch {
      await contents.save(ordner, { type: 'directory', name: teil, path: ordner });
    }
  }
  const basis = { name, path: pfad };
  let text: string | null = null;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(daten);
  } catch {
    // Binärdatei
  }
  let notebook: unknown = null;
  if (text !== null && name.endsWith('.ipynb')) {
    try {
      notebook = JSON.parse(text);
    } catch {
      // Beschädigtes Notebook als Text ablegen
    }
  }
  if (notebook) {
    await contents.save(pfad, { ...basis, type: 'notebook', format: 'json', content: alsFremd(notebook) as any });
  } else if (text !== null && !text.includes('\0')) {
    await contents.save(pfad, { ...basis, type: 'file', format: 'text', content: text });
  } else {
    let roh = '';
    for (let i = 0; i < daten.length; i += 0x8000) {
      roh += String.fromCharCode(...daten.subarray(i, i + 0x8000));
    }
    await contents.save(pfad, { ...basis, type: 'file', format: 'base64', content: btoa(roh) });
  }
}

/** Die ausgelieferte Fassung einer Kursdatei oder null, wenn es keine gibt. */
export async function original(pfad: string): Promise<Bytes | null> {
  for (const ordner of WORKSHOP ? ['workshop/dateien', 'files'] : ['files']) {
    try {
      const antwort = await fetch(URLExt.join(PageConfig.getBaseUrl(), ordner, URLExt.encodeParts(pfad)), { cache: 'no-cache' });
      if (antwort.ok) {
        return new Uint8Array(await antwort.arrayBuffer());
      }
    } catch {
      return null;
    }
  }
  return null;
}

/** Vergleicht zwei Dateien. Bei Notebooks zählt der Inhalt, nicht die Einrückung. */
export function gleich(pfad: string, a: Bytes, b: Bytes): boolean {
  if (pfad.endsWith('.ipynb')) {
    try {
      const text = new TextDecoder();
      return (
        JSON.stringify(JSON.parse(text.decode(a))) === JSON.stringify(JSON.parse(text.decode(b)))
      );
    } catch {
      return false;
    }
  }
  return a.length === b.length && a.every((wert, i) => wert === b[i]);
}

/** Nur eigene oder veränderte Dateien; unveränderte Kursdateien liefert der Server. */
export async function istEigen(pfad: string, daten: Bytes): Promise<boolean> {
  const vorlage = await original(pfad);
  return vorlage === null || !gleich(pfad, daten, vorlage);
}

export function zeitstempel(): string {
  const d = new Date();
  const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
}

/** "BINF1/a.ipynb" + "alt" wird zu "BINF1/a_alt.ipynb". */
export function mitZusatz(pfad: string, zusatz: string): string {
  const punkt = pfad.lastIndexOf('.');
  return punkt > pfad.lastIndexOf('/') + 1
    ? `${pfad.slice(0, punkt)}_${zusatz}${pfad.slice(punkt)}`
    : `${pfad}_${zusatz}`;
}
