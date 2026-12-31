import { PageConfig } from '@jupyterlab/coreutils';
import type { AccountInfo, IPublicClientApplication } from '@azure/msal-browser';

/** App-ID und Mandant stehen in jupyter-lite.json. Beide sind nicht geheim. */
const APP = PageConfig.getOption('binfOnedriveApp');
const MANDANT = PageConfig.getOption('binfOnedriveMandant') || 'organizations';
const RECHTE = [PageConfig.getOption('binfOnedriveRecht') || 'Files.ReadWrite.AppFolder'];
const MERKER = 'binfbench-konto';

/** Ohne App-ID gibt es die Anmeldung nicht. */
export const kannAnmelden = (): boolean => !!APP;

/** Microsoft verlangt, dass die Person sich (wieder) selbst anmeldet. */
export class AnmeldungNoetig extends Error {}

export interface IKonto {
  id: string;
  name: string;
  adresse: string;
}
const alsKonto = (a: AccountInfo): IKonto => ({ id: a.homeAccountId, name: a.name || a.username, adresse: a.username });

/** Das zuletzt verbundene Konto, auch wenn die Anmeldung inzwischen abgelaufen ist. */
export function gemerktesKonto(): IKonto | null {
  try {
    return JSON.parse(localStorage.getItem(MERKER) ?? 'null');
  } catch {
    return null;
  }
}

let msal: Promise<IPublicClientApplication> | null = null;
let konto: AccountInfo | null = null;

function starten(): Promise<IPublicClientApplication> {
  msal ??= (async () => {
    const { createStandardPublicClientApplication } = await import('@azure/msal-browser');
    const app = await createStandardPublicClientApplication({
      auth: {
        clientId: APP,
        authority: `https://login.microsoftonline.com/${MANDANT}`,
        redirectUri: new URL('anmelden.html', PageConfig.getBaseUrl()).href
      },
      cache: { cacheLocation: 'localStorage' },
      // Kennwort und zweiter Faktor dauern leicht länger als die vorgegebene Minute.
      system: { popupBridgeTimeout: 10 * 60_000 }
    });
    const antwort = await app.handleRedirectPromise().catch(fehler => {
      console.warn('Anmeldung nicht abgeschlossen', fehler);
      return null;
    });
    if (antwort?.account) {
      uebernehmen(antwort.account);
    }
    return app;
  })();
  msal.catch(() => (msal = null));
  return msal;
}

function uebernehmen(neu: AccountInfo): IKonto {
  konto = neu;
  localStorage.setItem(MERKER, JSON.stringify(alsKonto(neu)));
  return alsKonto(neu);
}

/** Vorab laden, damit das Anmeldefenster direkt beim Klick aufgeht und der Browser es nicht blockiert. */
export const vorbereiten = (): Promise<unknown> => starten();

/** Meldet ohne Rückfrage wieder an, wenn die Person auf diesem Gerät schon verbunden war. */
export async function stillAnmelden(): Promise<IKonto | null> {
  const app = await starten();
  const gemerkt = gemerktesKonto();
  if (konto || !gemerkt) {
    return konto && alsKonto(konto);
  }
  const bekannt = app.getAllAccounts().find(a => a.homeAccountId === gemerkt.id);
  if (bekannt) {
    return uebernehmen(bekannt);
  }
  try {
    const antwort = await app.ssoSilent({ scopes: RECHTE, loginHint: gemerkt.adresse });
    return antwort.account.homeAccountId === gemerkt.id ? uebernehmen(antwort.account) : null;
  } catch {
    return null;
  }
}

/** Öffnet das Anmeldefenster von Microsoft. Nur nach einem Klick aufrufen. */
export async function anmelden(vorWeiterleitung: () => Promise<void>, wieder: boolean): Promise<IKonto> {
  const app = await starten();
  const hinweis = wieder ? gemerktesKonto()?.adresse : undefined;
  const anfrage = hinweis ? { scopes: RECHTE, loginHint: hinweis } : { scopes: RECHTE, prompt: 'select_account' };
  try {
    // Ob jemand das Fenster von Hand schließt, verrät der Browser nicht. Ein neuer Klick ersetzt deshalb den alten Versuch.
    return uebernehmen((await app.loginPopup({ ...anfrage, overrideInteractionInProgress: true })).account);
  } catch (fehler) {
    const code = (fehler as { errorCode?: string }).errorCode;
    if (code === 'popup_window_error' || code === 'empty_window_error') {
      // Fenster blockiert: die ganze Seite geht kurz zu Microsoft und kommt zurück.
      await vorWeiterleitung();
      await app.loginRedirect(anfrage);
      return new Promise(() => undefined);
    }
    const text = (fehler as Error).message;
    if (['user_cancelled', 'timed_out', 'interaction_in_progress_cancelled'].includes(code ?? '') || text.includes('AADSTS65004')) {
      throw new DOMException('Anmeldung abgebrochen', 'AbortError');
    }
    if (/AADSTS(65001|90094|90095|700016)/.test(text)) {
      throw new Error(`Die IT der Hochschule muss die BINF Bench erst freigeben. Meldung von Microsoft: ${text}`);
    }
    if (/AADSTS(50020|50034|90072)/.test(text)) {
      throw new Error('Dieses Konto gehört nicht zur Hochschule. Nimm dein HM-Konto, nicht ein privates Microsoft-Konto.');
    }
    throw fehler;
  }
}

export async function schluessel(erneuern = false): Promise<string> {
  const app = await starten();
  if (!konto) {
    throw new AnmeldungNoetig('Bitte melde dich wieder an.');
  }
  try {
    return (await app.acquireTokenSilent({ scopes: RECHTE, account: konto, forceRefresh: erneuern })).accessToken;
  } catch (fehler) {
    if (!navigator.onLine) {
      throw new TypeError('offline');
    }
    const { InteractionRequiredAuthError, BrowserAuthError } = await import('@azure/msal-browser');
    if (fehler instanceof InteractionRequiredAuthError || (fehler instanceof BrowserAuthError && !/network|failed_to_fetch/.test(fehler.errorCode))) {
      throw new AnmeldungNoetig('Bitte melde dich wieder an.');
    }
    // Netzfehler von MSAL so melden wie fetch es täte, damit der Abgleich es später noch einmal versucht.
    throw new TypeError((fehler as Error).message);
  }
}

/** Trennt nur die BINF Bench. Andere Microsoft-Seiten in diesem Browser bleiben angemeldet. */
export async function abmelden(): Promise<void> {
  const app = await starten();
  await app.clearCache(konto ? { account: konto } : undefined);
  konto = null;
  localStorage.removeItem(MERKER);
}
