/** Liste der Workshops und ihre Dateien. Was jemand geändert hat, wird nie überschrieben. */
import { PageConfig, URLExt } from '@jupyterlab/coreutils';
import type { Contents } from '@jupyterlab/services';

export interface IWorkshop {
  id: string;
  name: string;
  ordner: string;
  start: string;
  dateien: string[];
  /** Notebook nur für den Dozentenmodus */
  lehrende?: string;
}

const MERKER = 'binfbench-workshop-stand';
const adresse = (...teile: string[]) => URLExt.join(PageConfig.getBaseUrl(), 'workshop', ...teile);

let liste: Promise<IWorkshop[]> | null = null;
export const workshops = (): Promise<IWorkshop[]> =>
  (liste ??= fetch(adresse('workshops.json'), { cache: 'no-cache' }).then(a => a.json()).then(a => a.workshops).catch(() => {
    liste = null; // ohne Netz später noch einmal versuchen
    return [];
  }));

async function summe(inhalt: unknown): Promise<string> {
  const roh = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(inhalt)));
  return Array.from(new Uint8Array(roh).slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
}
/** Je Datei: Prüfsumme der ausgelieferten Fassung und die ihrer Ablage hier, denn JupyterLite speichert leicht anders. */
const gemerkt = (): Record<string, { fassung: string; hier: string }> => JSON.parse(localStorage.getItem(MERKER) ?? '{}');

/** Legt die Dateien ab. true heißt: Es gibt eine neue Fassung, die wegen eigener Änderungen nicht eingespielt ist. */
export async function bereitstellen(contents: Contents.IManager, w: IWorkshop, dateien = w.dateien): Promise<boolean> {
  let neuere = false;
  for (const datei of dateien) {
    const pfad = `${w.ordner}/${datei}`;
    const hier = await contents.get(pfad, { content: true }).catch(() => null);
    const antwort = await fetch(adresse('dateien', ...pfad.split('/').map(encodeURIComponent)), { cache: 'no-cache' }).catch(() => null);
    if (!antwort?.ok) {
      if (hier) {
        continue; // ohne Netz mit dem weiterarbeiten, was da ist
      }
      throw new Error(`„${datei}“ lässt sich nicht laden. Prüfe deine Internetverbindung und versuch es noch einmal.`);
    }
    const vorlage = await antwort.json();
    const neu = await summe(vorlage);
    const zuletzt = gemerkt()[pfad];
    const merken = (ablage: string) => localStorage.setItem(MERKER, JSON.stringify({ ...gemerkt(), [pfad]: { fassung: neu, hier: ablage } }));
    if (hier && zuletzt?.hier !== (await summe(hier.content))) {
      if (zuletzt && zuletzt.fassung !== neu) {
        neuere = true;
        merken(zuletzt.hier); // der Hinweis kommt je Fassung nur einmal
      }
      continue;
    }
    if (!hier) {
      await contents.get(w.ordner, { content: false }).catch(() => contents.save(w.ordner, { type: 'directory', name: w.ordner, path: w.ordner }));
    }
    if (!hier || zuletzt?.fassung !== neu) {
      await contents.save(pfad, { name: datei, path: pfad, type: 'notebook', format: 'json', content: vorlage });
      merken(await summe((await contents.get(pfad, { content: true })).content));
    }
  }
  return neuere;
}
