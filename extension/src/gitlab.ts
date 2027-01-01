import { Dialog, showDialog } from '@jupyterlab/apputils';
import { PageConfig, URLExt } from '@jupyterlab/coreutils';
import { Widget } from '@lumino/widgets';

import { anfragen, bauen, hinweis, servername } from './netz';

/**
 * Anmeldung an einem GitLab-Server für nicht öffentliche Kurse, mit OAuth und PKCE.
 * Es gibt keinen geheimen Schlüssel. Die ID der App steht je Server in kurse.json.
 */
interface IZugang {
  token: string;
  erneuern: string;
  ablauf: number;
}
const SPEICHER = 'binfbench-gitlab';
const RUECKWEG = () => URLExt.join(PageConfig.getBaseUrl(), 'anmelden-gitlab.html');

let apps: Record<string, string> = {};
export function appsSetzen(neu: Record<string, string>): void {
  apps = neu;
}

export class AnmeldungNoetig extends Error {
  constructor(readonly host: string, meldung = `Dafür musst du dich am ${servername(host)} anmelden.`) {
    super(meldung);
  }
  /** Fragt nach, was fehlt. Gibt false zurück, wenn jemand abbricht. */
  loesen(): Promise<boolean> {
    return anmelden(this.host);
  }
}

const alle = (): Record<string, IZugang> => {
  try {
    return JSON.parse(localStorage.getItem(SPEICHER) ?? '{}');
  } catch {
    return {};
  }
};
function speichern(host: string, zugang: IZugang | null): void {
  const { [host]: _, ...rest } = alle();
  localStorage.setItem(SPEICHER, JSON.stringify(zugang ? { ...rest, [host]: zugang } : rest));
}
export const angemeldet = (host?: string): boolean => (host ? !!alle()[host] : Object.keys(alle()).length > 0);
export const anmeldbar = (host: string): boolean => !!apps[host];

async function tokenHolen(host: string, felder: Record<string, string>): Promise<IZugang> {
  const antwort = await anfragen(`https://${host}/oauth/token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: apps[host], redirect_uri: RUECKWEG(), ...felder })
  });
  const inhalt = await antwort.json();
  if (!antwort.ok) {
    throw Object.assign(new Error(inhalt.error_description ?? inhalt.error), { abgelehnt: true });
  }
  return {
    token: inhalt.access_token, erneuern: inhalt.refresh_token, ablauf: Date.now() + (inhalt.expires_in ?? 7200) * 1000
  };
}

/** Ein Erneuern macht den alten Schlüssel ungültig. Deshalb darf es über alle Tabs nur einmal zugleich laufen. */
async function gueltigerToken(host: string, veraltet?: string): Promise<string | null> {
  const brauchbar = (z?: IZugang) => !!z && z.token !== veraltet && z.ablauf - Date.now() > 60_000;
  const jetzt = alle()[host];
  if (!apps[host] || !jetzt || brauchbar(jetzt)) {
    return apps[host] ? jetzt?.token ?? null : null;
  }
  return await navigator.locks.request(SPEICHER, async () => {
    const stand = alle()[host];
    if (!stand || brauchbar(stand)) {
      return stand?.token ?? null;
    }
    try {
      const neu = await tokenHolen(host, { grant_type: 'refresh_token', refresh_token: stand.erneuern });
      speichern(host, neu);
      return neu.token;
    } catch (fehler) {
      if ((fehler as any).abgelehnt) {
        speichern(host, null); // abgelaufen oder in GitLab widerrufen
        return null;
      }
      throw fehler;
    }
  });
}

/** Wie anfragen, mit Anmeldung, falls es für diesen Server eine gibt. */
export async function abrufen(url: string): Promise<Response> {
  const { host, protocol } = new URL(url);
  const token = protocol === 'https:' ? await gueltigerToken(host) : null;
  const holen = (t: string | null) =>
    anfragen(url, { cache: 'no-cache', ...(t ? { headers: { Authorization: `Bearer ${t}` } } : {}) });
  const antwort = await holen(token);
  return token && antwort.status === 401 ? holen(await gueltigerToken(host, token)) : antwort;
}

const base64url = (daten: Uint8Array) =>
  btoa(String.fromCharCode(...daten)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const zufall = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** Fragt nach und meldet an. Gibt false zurück, wenn jemand abbricht. */
export async function anmelden(host: string): Promise<boolean> {
  const pruefer = zufall();
  const state = zufall();
  const adresse = new URL(`https://${host}/oauth/authorize`);
  adresse.search = new URLSearchParams({
    client_id: apps[host], redirect_uri: RUECKWEG(), response_type: 'code', scope: 'read_api', state,
    code_challenge: base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pruefer)))),
    code_challenge_method: 'S256'
  }).toString();
  const name = servername(host);
  const { anmelden: schritte, abgelehnt, nichtErreichbar, links = [] } = hinweis(host);

  const frage = await showDialog({
    title: `Am ${name} anmelden`,
    body: new Widget({
      node: bauen(
        [
          schritte ? 'Gleich öffnet sich ein Fenster. So meldest du dich dort an:' : 'Dieser Kurs ist nicht öffentlich. Melde dich mit deinem Konto an.',
          'Die BINF Bench darf danach die Projekte lesen, die du dort siehst, aber nichts verändern. Der Zugang bleibt in diesem Browser. An einem fremden Rechner meldest du dich am Ende unter „Mehr“ wieder ab.'
        ],
        schritte
      )
    }),
    buttons: [Dialog.cancelButton({ label: 'Ohne Anmeldung weiter' }), Dialog.okButton({ label: 'Anmelden' })]
  });
  if (!frage.button.accept) {
    return false;
  }
  const kanal = new BroadcastChannel(SPEICHER);
  const warten = new Dialog({
    title: 'Anmeldung läuft',
    body: new Widget({
      node: bauen(
        [
          `Melde dich im neuen Fenster am ${name} an. Danach geht es hier von selbst weiter.`,
          ...(abgelehnt ? [`Anmeldung abgelehnt? ${abgelehnt.text}`] : []),
          `Bleibt das Fenster leer? ${nichtErreichbar ?? 'Dann brich hier ab und versuch es später noch einmal.'}`
        ],
        schritte,
        abgelehnt ? [abgelehnt.link, ...links] : links
      )
    }),
    buttons: [Dialog.cancelButton({ label: 'Abbrechen' })]
  });
  try {
    if (!window.open(adresse.href, '_blank', 'popup,width=560,height=720')) {
      throw new Error('Dein Browser hat das Anmeldefenster blockiert. Erlaube Pop-ups für diese Seite und versuch es noch einmal.');
    }
    const code = await new Promise<string | null>((fertig, fehler) => {
      kanal.onmessage = ({ data }) => {
        if (data.state === state) {
          data.code ? fertig(data.code) : fehler(new Error('Die Anmeldung wurde abgelehnt.'));
        }
      };
      void warten.launch().then(() => fertig(null));
    });
    if (!code) {
      return false;
    }
    speichern(host, await tokenHolen(host, { grant_type: 'authorization_code', code, code_verifier: pruefer }));
    return true;
  } finally {
    kanal.close();
    warten.dispose();
  }
}

export async function abmelden(): Promise<void> {
  for (const [host, { token, erneuern }] of Object.entries(alle())) {
    speichern(host, null);
    for (const wert of [erneuern, token]) {
      await anfragen(`https://${host}/oauth/revoke`, {
        method: 'POST', body: new URLSearchParams({ client_id: apps[host] ?? '', token: wert })
      }).catch(() => undefined);
    }
  }
}

/** Führt etwas aus und fragt nur dann nach der Anmeldung, wenn es ohne nicht geht. */
export async function mitAnmeldung<T>(tun: () => Promise<T>): Promise<T> {
  try {
    return await tun();
  } catch (fehler) {
    if (fehler instanceof AnmeldungNoetig && (await fehler.loesen())) {
      return tun();
    }
    throw fehler;
  }
}
