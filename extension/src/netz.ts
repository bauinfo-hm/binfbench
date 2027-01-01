/**
 * Abrufe mit Frist. Ein Server, der nicht antwortet, darf das Laden nicht endlos aufhalten.
 * Was man zu einem Server wissen muss (Anmeldung, VPN), steht in kurse.json unter „hinweise“.
 */
export interface IHinweis {
  /** So heißt der Server in Meldungen */
  name?: string;
  /** Schritte auf der Anmeldeseite */
  anmelden?: string[];
  /** Was zu tun ist, wenn die Anmeldung abgelehnt wird, und wer hilft */
  abgelehnt?: { text: string; link: { text: string; url: string } };
  /** Was zu tun ist, wenn der Server nicht antwortet */
  nichtErreichbar?: string;
  /** Vorübergehende Einschränkung, verschwindet nach dem Tag „bis“ (JJJJ-MM-TT) von selbst */
  aktuell?: { bis: string; text: string };
  links?: { text: string; url: string }[];
}

let hinweise: Record<string, IHinweis> = {};
export function hinweiseSetzen(neu: Record<string, IHinweis>): void {
  hinweise = neu;
}
export const hinweis = (host: string): IHinweis => hinweise[host] ?? {};
export const servername = (host: string): string => hinweis(host).name ?? host;

/** Ein Server antwortet nicht oder der Browser kommt nicht hin. */
export class NichtErreichbar extends Error {
  readonly absaetze: string[];
  constructor(readonly host: string) {
    const { aktuell, nichtErreichbar } = hinweis(host);
    const absaetze = navigator.onLine
      ? [
          `${host === location.host ? 'Die BINF Bench' : hinweis(host).name ? `Das ${servername(host)}` : host} antwortet nicht.`,
          aktuell && new Date() < new Date(`${aktuell.bis}T23:59:59`) ? aktuell.text : '',
          nichtErreichbar ?? 'Prüfe deine Internetverbindung und versuch es in ein paar Minuten noch einmal.'
        ].filter(Boolean)
      : ['Du bist gerade offline. Verbinde dich mit dem Internet und versuch es noch einmal.'];
    super(absaetze.join(' '));
    this.absaetze = absaetze;
  }
}

let zuletzt = 0;
/** Wann zuletzt etwas aus dem Netz ankam */
export const letzteAntwort = (): number => zuletzt;

/** Wie fetch. Kommt nach der Frist keine Antwort, gilt der Server als nicht erreichbar. */
export async function anfragen(url: string, init: RequestInit = {}, frist = 12_000): Promise<Response> {
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), frist);
  try {
    return await fetch(url, { ...init, signal: abbruch.signal });
  } catch {
    throw new NichtErreichbar(new URL(url).host);
  } finally {
    clearTimeout(uhr);
    zuletzt = Date.now();
  }
}

/** Liest eine Antwort ganz. Eine langsame Leitung ist in Ordnung, eine stehende nicht. */
export async function inhalt(antwort: Response, frist = 20_000): Promise<Uint8Array<ArrayBuffer>> {
  const leser = antwort.body?.getReader();
  const teile: Uint8Array<ArrayBuffer>[] = [];
  while (leser) {
    let uhr = 0;
    const stillstand = new Promise<never>((_, fehler) => {
      uhr = window.setTimeout(() => fehler(new Error('Stillstand')), frist);
    });
    try {
      const { done, value } = await Promise.race([leser.read(), stillstand]);
      if (done) {
        break;
      }
      teile.push(value);
      zuletzt = Date.now();
    } catch {
      void leser.cancel().catch(() => undefined);
      throw new NichtErreichbar(new URL(antwort.url || location.href).host);
    } finally {
      clearTimeout(uhr);
    }
  }
  return new Uint8Array(await new Blob(teile).arrayBuffer());
}

/** Absätze, Schritte und Links für einen Dialog */
export function bauen(absaetze: string[], schritte: string[] = [], links: IHinweis['links'] = []): HTMLElement {
  const wurzel = document.createElement('div');
  wurzel.className = 'binf-hinweis';
  const neu = (art: string, text: string, wohin: HTMLElement) => {
    const e = document.createElement(art);
    e.textContent = text.replace(/-(?=\w)/g, '-\u2060'); // „hm-abcd12ef“ nicht am Strich umbrechen
    wohin.append(e);
    return e;
  };
  if (schritte.length) {
    neu('p', absaetze[0], wurzel);
    const ol = neu('ol', '', wurzel);
    schritte.forEach(s => neu('li', s, ol));
    absaetze = absaetze.slice(1);
  }
  absaetze.forEach(a => neu('p', a, wurzel));
  if (links.length) {
    const ul = neu('ul', '', wurzel);
    for (const { text, url } of links) {
      const a = neu('a', text, neu('li', '', ul)) as HTMLAnchorElement;
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener';
    }
  }
  return wurzel;
}
