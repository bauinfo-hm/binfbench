import type { Contents } from '@jupyterlab/services';
import { PageConfig, URLExt } from '@jupyterlab/coreutils';

import { anmeldbar, appsSetzen } from './gitlab';
import { finden, quelle } from './git';
import { hinweiseSetzen, IHinweis } from './netz';
import { paketeSetzen } from './paket';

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
  /** Setzt der Bau, wenn das Material verschlüsselt in kurse/<id>.binf liegt */
  paket?: boolean;
  /** Datei, die sich nach dem Laden öffnet */
  start?: string;
}

let liste: Promise<IKurs[]> | null = null;

export function kurse(): Promise<IKurs[]> {
  return (liste ??= fetch(URLExt.join(PageConfig.getBaseUrl(), 'kurse.json'), { cache: 'no-cache', signal: AbortSignal.timeout(12_000) })
    .then(a => (a.ok ? a.json() : { kurse: [] }))
    .then(({ kurse, anmeldung, hinweise }: { kurse: IKurs[]; anmeldung?: Record<string, string>; hinweise?: Record<string, IHinweis> }) => {
      appsSetzen(anmeldung ?? {});
      hinweiseSetzen(hinweise ?? {});
      paketeSetzen(Object.fromEntries(kurse.filter(k => k.paket).map(k => [quelle(k.repo).url.toLowerCase(), k])));
      return kurse.map(k => {
        const weg = k.paket
          ? 'Du öffnest ihn über den Link in Moodle.'
          : anmeldbar(new URL(k.repo).host) ? 'Beim Laden meldest du dich mit deinem Hochschulkonto an.' : '';
        return { ...k, zugang: [k.zugang, weg].filter(Boolean).join(' ') || undefined };
      });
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
