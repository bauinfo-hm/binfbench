import { PageConfig, URLExt } from '@jupyterlab/coreutils';

/** Aufbau siehe kurse.json. Alle Texte zu Anmeldung und VPN stehen nur dort. */
export interface IServer {
  name?: string;
  anmelden?: string[];
  nichtErreichbar?: string;
  aktuell?: { bis: string; text: string };
  links?: { text: string; url: string }[];
}
interface IKursdaten {
  kurse: { id: string; repo: string }[];
  hinweise: Record<string, IServer>;
}

let daten: IKursdaten = { kurse: [], hinweise: {} };

/** Früh laden, denn ohne Internet käme die Datei nicht mehr. */
export async function kursdatenLaden(): Promise<void> {
  const antwort = await fetch(URLExt.join(PageConfig.getBaseUrl(), 'kurse.json'));
  daten = { ...daten, ...(await antwort.json()) };
}
export const kursdaten = (): IKursdaten => daten;

/** Name mit Artikel für den Satzanfang */
export const servername = (host: string): string => {
  const name = daten.hinweise[host]?.name;
  return name ? `Das ${name}` : host;
};
