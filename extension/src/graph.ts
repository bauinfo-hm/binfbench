import type { Bytes } from './dateien';
import { schluessel } from './konto';

/** Der eigene Ordner der BINF Bench im OneDrive. Mehr sieht die App nicht. */
const WURZEL = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';
const FELDER = '$select=id,name,size,cTag,eTag,folder,file,lastModifiedDateTime&$top=200';

export interface IFern {
  ctag: string;
  etag: string;
  geaendert: string;
}

export class GraphFehler extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    text: string
  ) {
    super(text);
  }
}
/** Im OneDrive liegt inzwischen etwas anderes als erwartet. */
export class Veraltet extends Error {}

const adresse = (pfad: string) => `${WURZEL}:/${pfad.split('/').map(encodeURIComponent).join('/')}`;
const alsFern = (e: any): IFern => ({ ctag: e.cTag ?? e.eTag, etag: e.eTag, geaendert: e.lastModifiedDateTime });

async function anfrage(methode: string, url: string, body?: BodyInit, kopf: Record<string, string> = {}): Promise<Response> {
  for (let versuch = 0, erneuern = false; ; versuch++) {
    const antwort = await fetch(url, {
      method: methode,
      body,
      cache: 'no-store',
      headers: { ...kopf, Authorization: `Bearer ${await schluessel(erneuern)}` }
    });
    if (antwort.ok) {
      return antwort;
    }
    if (antwort.status === 401 && !erneuern) {
      erneuern = true;
      continue;
    }
    if ([429, 502, 503, 504].includes(antwort.status) && versuch < 3) {
      const warten = Number(antwort.headers.get('Retry-After')) || 2 ** versuch * 2;
      await new Promise(r => setTimeout(r, Math.min(warten, 120) * 1000));
      continue;
    }
    const fehler = (await antwort.json().catch(() => null))?.error;
    throw new GraphFehler(antwort.status, fehler?.code ?? '', fehler?.message ?? `Fehler ${antwort.status}`);
  }
}
const fehlt = (fehler: unknown): null => {
  if (fehler instanceof GraphFehler && fehler.status === 404) {
    return null;
  }
  throw fehler;
};

export async function ordnerAdresse(): Promise<string> {
  return (await (await anfrage('GET', WURZEL)).json()).webUrl;
}

/** Alle Dateien im OneDrive-Ordner. Der erste Zugriff legt ihn an. */
export async function fernListe(): Promise<Map<string, IFern>> {
  const alle = new Map<string, IFern>();
  await anfrage('GET', WURZEL);
  const offen = [''];
  for (let ordner = offen.shift(); ordner !== undefined; ordner = offen.shift()) {
    let url: string | undefined = `${ordner ? `${adresse(ordner)}:` : WURZEL}/children?${FELDER}`;
    while (url) {
      const seite: any = await (await anfrage('GET', url)).json();
      for (const e of seite.value) {
        const pfad = ordner ? `${ordner}/${e.name}` : e.name;
        if (e.folder) {
          offen.push(pfad);
        } else if (e.file) {
          alle.set(pfad, alsFern(e));
        }
      }
      url = seite['@odata.nextLink'];
    }
  }
  return alle;
}

const eintrag = (pfad: string): Promise<any> => anfrage('GET', adresse(pfad)).then(a => a.json(), fehlt);

export async function herunterladen(pfad: string): Promise<{ daten: Bytes; fern: IFern }> {
  // „/content“ leitet weiter, und das verbieten Browser bei angemeldeten Anfragen. Deshalb die fertige Adresse.
  const e = await eintrag(pfad);
  if (!e) {
    throw new Veraltet(pfad);
  }
  const antwort = await fetch(e['@microsoft.graph.downloadUrl'], { cache: 'no-store' });
  if (!antwort.ok) {
    throw new GraphFehler(antwort.status, '', `${pfad} ließ sich nicht herunterladen.`);
  }
  return { daten: new Uint8Array(await antwort.arrayBuffer()), fern: alsFern(e) };
}

/**
 * Prüft, ob im OneDrive noch der erwartete Stand liegt. OneDrive prüft mit If-Match noch einmal selbst,
 * und überschriebene Fassungen stehen dort zusätzlich im Versionsverlauf.
 */
async function nochGleich(pfad: string, ctag: string): Promise<string> {
  const e = await eintrag(pfad);
  if (!e || alsFern(e).ctag !== ctag) {
    throw new Veraltet(pfad);
  }
  return e.eTag;
}
const beiKonflikt = (pfad: string) => (fehler: unknown): never => {
  throw fehler instanceof GraphFehler && [404, 409, 412].includes(fehler.status) ? new Veraltet(pfad) : fehler;
};

/** erwartet: Stand, der ersetzt werden darf. null: Die Datei darf es noch nicht geben. 'egal': immer schreiben. */
export async function hochladen(pfad: string, daten: Bytes, erwartet: string | null | 'egal'): Promise<IFern> {
  const kopf: Record<string, string> = { 'Content-Type': 'application/octet-stream' };
  if (erwartet !== null && erwartet !== 'egal') {
    kopf['If-Match'] = await nochGleich(pfad, erwartet);
  }
  const verhalten = erwartet === null ? 'fail' : 'replace';
  const url = `${adresse(pfad)}:/content?@microsoft.graph.conflictBehavior=${verhalten}`;
  const senden = () => anfrage('PUT', url, daten, kopf);
  const antwort = await senden()
    .catch(async fehler => {
      if (fehlt(fehler) === null && pfad.includes('/') && !kopf['If-Match']) {
        await ordnerAnlegen(pfad.split('/').slice(0, -1));
        return senden();
      }
      throw fehler;
    })
    .catch(beiKonflikt(pfad));
  return alsFern(await antwort.json());
}

async function ordnerAnlegen(teile: string[]): Promise<void> {
  for (let n = 0; n < teile.length; n++) {
    const eltern = n ? `${adresse(teile.slice(0, n).join('/'))}:` : WURZEL;
    const body = JSON.stringify({ name: teile[n], folder: {}, '@microsoft.graph.conflictBehavior': 'fail' });
    await anfrage('POST', `${eltern}/children`, body, { 'Content-Type': 'application/json' }).catch(fehler => {
      if (!(fehler instanceof GraphFehler && fehler.status === 409)) {
        throw fehler;
      }
    });
  }
}

/** Verschiebt die Datei in den OneDrive-Papierkorb. */
export async function entfernen(pfad: string, erwartet: string): Promise<void> {
  const etag = await nochGleich(pfad, erwartet);
  await anfrage('DELETE', adresse(pfad), undefined, { 'If-Match': etag }).catch(beiKonflikt(pfad));
}
