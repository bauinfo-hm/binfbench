import type { Contents } from '@jupyterlab/services';
import { PageConfig, URLExt } from '@jupyterlab/coreutils';

import { appsSetzen } from './gitlab';
import { finden } from './git';
import { hinweiseSetzen } from './netz';

/** Ein Eintrag aus kurse.json. Die Liste pflegen die Lehrenden im Repo der BINF Bench. */
export interface IKurs {
  id: string;
  name: string;
  beschreibung: string;
  repo: string;
  /** Wer den Kurs hält, für welche Fächer er ist und wer ihn nutzen darf. Alles darf fehlen. */
  von?: string;
  fach?: string;
  zugang?: string;
  /** Datei, die sich nach dem Laden öffnet */
  start?: string;
}

/** Ein Eintrag aus workshops/workshops.json, soweit ihn die Startansicht braucht */
export interface IWorkshop {
  id: string;
  name: string;
  beschreibung: string;
  ordner: string;
  start: string;
  von?: string;
  fach?: string;
  hinweis?: string;
  lehrende?: string;
}

export const workshops = (): Promise<IWorkshop[]> =>
  fetch(URLExt.join(PageConfig.getBaseUrl(), 'workshop/workshops.json'), { cache: 'no-cache' }).then(a => a.json()).then(a => a.workshops).catch(() => []);

let liste: Promise<IKurs[]> | null = null;

export function kurse(): Promise<IKurs[]> {
  return (liste ??= fetch(URLExt.join(PageConfig.getBaseUrl(), 'kurse.json'), { cache: 'no-cache', signal: AbortSignal.timeout(12_000) })
    .then(a => (a.ok ? a.json() : { kurse: [] }))
    .then(({ kurse, anmeldung, hinweise }) => {
      appsSetzen(anmeldung ?? {});
      hinweiseSetzen(hinweise ?? {});
      return kurse;
    })
    .catch(() => {
      liste = null; // ohne Netz später noch einmal versuchen
      return [];
    }));
}

/** Ist der Kurs auf diesem Gerät schon geladen? */
export async function geladen(contents: Contents.IManager, kurs: IKurs): Promise<boolean> {
  return (await finden(contents, kurs.repo)).length > 0;
}
