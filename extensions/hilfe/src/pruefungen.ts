import type { JupyterFrontEnd } from '@jupyterlab/application';
import { PageConfig, URLExt } from '@jupyterlab/coreutils';
import type { INotebookTracker } from '@jupyterlab/notebook';

import { server } from './erkennen';
import { kursdaten, servername } from './kursdaten';

export interface ISchritt {
  text: string;
  /** Einzelne Handgriffe dazu */
  readonly liste?: string[];
  /** Knopf, der einen Befehl ausführt. Er erscheint nur, wenn es den Befehl gibt. */
  knopf?: { text: string; befehl: string };
  links?: { text: string; url: string }[];
}
export interface IBefund {
  /** hinweis: kein Fehler, aber gut zu wissen */
  stand: 'gut' | 'problem' | 'hinweis';
  text: string;
  /** Was bei diesem Befund hilft. Diese Schritte kommen vor den allgemeinen des Themas. */
  schritte?: ISchritt[];
}
export interface IUmfeld {
  app: JupyterFrontEnd;
  notebooks: INotebookTracker;
  meldung: string;
}
export interface IPruefung {
  name: string;
  laufen(umfeld: IUmfeld): Promise<IBefund>;
}

const FRIST = 8000;
const MB = 1024 * 1024;
const gut = (text: string): IBefund => ({ stand: 'gut', text });
const hinweis = (text: string, ...schritte: ISchritt[]): IBefund => ({ stand: 'hinweis', text, schritte });
const problem = (text: string, ...schritte: ISchritt[]): IBefund => ({ stand: 'problem', text, schritte });

/** Antwortet ein Server überhaupt? Was er antwortet, darf der Browser nicht lesen, das genügt hier. */
const erreichbar = (adresse: string): Promise<boolean> =>
  fetch(adresse, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(FRIST) }).then(() => true, () => false);

const eigeneSeite = (): Promise<boolean> =>
  fetch(URLExt.join(PageConfig.getBaseUrl(), `kurse.json?pruefung=${Date.now()}`), { cache: 'no-store', signal: AbortSignal.timeout(FRIST) })
    .then(a => a.ok, () => false);

const lesen = (schluessel: string): any => {
  try {
    return JSON.parse(localStorage.getItem(schluessel) ?? 'null');
  } catch {
    return null;
  }
};

/** Was in kurse.json zu einem nicht erreichbaren Server steht */
function serverHilfe(host: string): ISchritt[] {
  const { aktuell, nichtErreichbar, links = [] } = kursdaten().hinweise[host] ?? {};
  const text = [aktuell && new Date() < new Date(`${aktuell.bis}T23:59:59`) ? aktuell.text : '', nichtErreichbar].filter(Boolean).join(' ');
  return text
    ? [{ text, links }]
    : [{ text: 'Versuch es in ein paar Minuten noch einmal. Stimmt die Adresse? Ein Werbeblocker oder das Netz einer Firma kann den Server auch sperren.' }];
}

export const PRUEFUNGEN = {
  netz: {
    name: 'Internetverbindung',
    laufen: async () => {
      const da = navigator.onLine && (await eigeneSeite());
      return da
        ? gut('Die Internetverbindung steht.')
        : problem(
            navigator.onLine ? 'Die Seite der BINF Bench antwortet gerade nicht.' : 'Dein Gerät hat gerade keine Internetverbindung.',
            { text: 'Öffne zum Test eine andere Webseite. Kommt dort auch nichts, prüf WLAN oder Kabel. Im Hotel, im Zug oder in der Bibliothek musst du dich im WLAN oft erst anmelden.' },
            { text: 'Du kannst inzwischen weiterarbeiten. Was schon geladen ist, läuft ohne Internet, und deine Dateien liegen im Browser. Lade die Seite aber nicht neu, bis die Verbindung wieder da ist.' }
          );
    }
  },
  browser: {
    name: 'Browser',
    laufen: async () => {
      const fehlt = [
        typeof WebAssembly === 'object', typeof BigInt64Array === 'function', 'serviceWorker' in navigator, 'locks' in navigator,
        'findLast' in Array.prototype, CSS.supports('selector(:has(a))')
      ].some(da => !da);
      if (fehlt) {
        return problem('Dein Browser ist zu alt oder schaltet Funktionen ab, die Python hier braucht.', {
          text: 'Aktualisiere deinen Browser, oder nimm die neueste Fassung von Chrome, Edge, Firefox oder Safari. Sichere vorher deine Dateien, denn jeder Browser hat seinen eigenen Speicher.',
          knopf: { text: 'Dateien sichern', befehl: 'binfbench:sichern' }
        });
      }
      return window.self === window.top
        ? gut('Dein Browser kann alles, was Python hier braucht.')
        : problem('Die BINF Bench läuft eingebettet in einer anderen Seite. Browser trennen dort den Speicher ab, und Dateien können verloren gehen.', {
            text: 'Öffne die BINF Bench in einem eigenen Tab.', knopf: { text: 'In eigenem Tab öffnen', befehl: 'binfbench:ordner' }
          });
    }
  },
  speicher: {
    name: 'Speicher im Browser',
    laufen: async () => {
      try {
        await schreibprobe();
      } catch (fehler) {
        return /quota/i.test((fehler as Error)?.name ?? '')
          ? speicherVoll()
          : problem('Der Browser lässt hier nichts speichern.', {
              text: 'Benutzt du ein privates Fenster? Dort geht der Speicher nicht oder ist nach dem Schließen weg. Öffne die BINF Bench in einem normalen Fenster. Lade vorher herunter, was du behalten willst.',
              knopf: { text: 'Dateien sichern', befehl: 'binfbench:sichern' }
            });
      }
      const { usage = 0, quota = 0 } = (await navigator.storage?.estimate?.()) ?? {};
      return quota && quota - usage < 100 * MB ? speicherVoll() : gut('Es ist genug Platz da, und Speichern geht.');
    }
  },
  kurs: {
    name: 'Server mit dem Kursmaterial',
    laufen: async ({ meldung }) => {
      const genannt = server(meldung);
      const hosts = genannt ? [genannt] : [...new Set(kursdaten().kurse.map(k => new URL(k.repo).host))];
      const stand = await Promise.all(hosts.map(h => erreichbar(`https://${h}/favicon.ico`)));
      const weg = hosts.filter((_, i) => !stand[i]);
      if (!weg.length) {
        return gut(`${hosts.map(servername).join(' und ')} ${hosts.length > 1 ? 'sind' : 'ist'} erreichbar.`);
      }
      return problem(
        `${weg.map(servername).join(' und ')} ${weg.length > 1 ? 'sind' : 'ist'} von hier aus nicht erreichbar.`,
        ...weg.flatMap(serverHilfe)
      );
    }
  },
  anmeldung: {
    name: 'Anmeldung am LRZ-GitLab',
    laufen: async () =>
      lesen('binfbench-gitlab')?.['gitlab.lrz.de']
        ? gut('Du bist in diesem Browser angemeldet.')
        : hinweis('Du bist in diesem Browser nicht angemeldet. Für Kurse, die nur für die Hochschule sind, brauchst du das.')
  },
  python: {
    name: 'Python',
    laufen: async ({ notebooks }) => {
      const kontext = notebooks.currentWidget?.sessionContext;
      const kernel = kontext?.session?.kernel;
      if (!notebooks.currentWidget) {
        return hinweis('Es ist kein Notebook offen. Python startet erst mit einem Notebook.');
      }
      const NEUSTART: ISchritt = {
        text: 'Starte Python neu. Dein Code bleibt, nur die Variablen sind danach leer. Führ die Zellen dann von oben noch einmal aus.',
        knopf: { text: 'Python neu starten', befehl: 'notebook:restart-kernel' }
      };
      if (!kernel || ['unknown', 'starting', 'restarting', 'autorestarting'].includes(kernel.status)) {
        return problem('Python ist noch nicht gestartet.', {
          text: 'Beim ersten Mal lädt der Browser Python herunter. Bei langsamer Verbindung dauert das einige Minuten, danach geht es schneller. Oben am Notebook siehst du, wann Python bereit ist.'
        }, NEUSTART);
      }
      if (kernel.status === 'dead') {
        return problem('Python ist beendet.', NEUSTART);
      }
      if (kernel.hasPendingInput) {
        return hinweis('Python wartet auf eine Eingabe von dir.', {
          text: 'Such unter der laufenden Zelle nach einem Eingabefeld, tipp etwas ein und drück Enter. Führst du den Code gerade schrittweise aus, geht es mit dem nächsten Schritt weiter.'
        });
      }
      if (kernel.status === 'busy') {
        return hinweis('Python rechnet gerade.');
      }
      const antwort = kernel.requestExecute({ code: 'pass', silent: true, store_history: false });
      const da = await Promise.race([
        antwort.done.then(() => true, () => false), new Promise<false>(fertig => setTimeout(() => fertig(false), FRIST))
      ]);
      return da ? gut('Python läuft und antwortet.') : problem('Python antwortet nicht.', NEUSTART);
    }
  },
  pakete: {
    name: 'Server mit den Paketen',
    laufen: async () => {
      const [pypi, cdn] = await Promise.all([erreichbar('https://pypi.org/favicon.ico'), erreichbar('https://cdn.jsdelivr.net/robots.txt')]);
      return pypi && cdn
        ? gut('Die Server, von denen Pakete kommen, sind erreichbar.')
        : problem(`${[!pypi && 'pypi.org', !cdn && 'cdn.jsdelivr.net'].filter(Boolean).join(' und ')} ist von hier aus nicht erreichbar.`, {
            text: 'Schalte Werbeblocker oder Tracking-Schutz für diese Seite probeweise aus, oder nimm ein anderes Netz, zum Beispiel den Hotspot deines Handys. Pakete wie numpy, pandas und matplotlib sind schon dabei und brauchen diese Server nicht.'
          });
    }
  },
  ki: {
    name: 'Verbindung zur KI',
    laufen: async () => {
      const VERBINDEN: ISchritt = {
        text: 'Öffne „KI fragen“, trenne die KI dort und verbinde sie neu. Kopier den Schlüssel dabei vollständig und ohne Leerzeichen.',
        knopf: { text: '„KI fragen“ öffnen', befehl: 'binfbench-ki:fragen' }
      };
      const zugang = lesen('binfbench-ki-zugang');
      if (!zugang?.url) {
        return hinweis('In diesem Browser ist noch keine KI verbunden.', {
          text: 'Öffne „KI fragen“ und stell eine Frage. Beim ersten Mal hilft dir ein Fenster beim Verbinden. Dort geht es auch ohne Schlüssel weiter.',
          knopf: { text: '„KI fragen“ öffnen', befehl: 'binfbench-ki:fragen' }
        });
      }
      // Dieselbe Abfrage wie beim Verbinden. Der Schlüssel geht nur an den Anbieter, zu dem er gehört.
      const status = await fetch(`${zugang.url}/models`, {
        headers: { Authorization: `Bearer ${zugang.schluessel}` }, signal: AbortSignal.timeout(FRIST)
      }).then(a => a.status, () => 0);
      switch (true) {
        case status === 0:
          return problem('Der Anbieter der KI antwortet nicht.', { text: 'Warte ein paar Minuten und frag noch einmal. Prüf bei einem eigenen Anbieter auch die Adresse.' });
        case status === 401 || status === 403:
          return problem('Der Anbieter nimmt den Schlüssel nicht an. Vielleicht ist er abgelaufen.', VERBINDEN);
        case status === 429:
          return problem('Dein Kontingent beim Anbieter ist gerade aufgebraucht.', { text: 'Warte etwas, je nach Anbieter eine Stunde oder bis morgen, und frag dann noch einmal.' });
        case status >= 400:
          return problem(`Der Anbieter hat gerade selbst ein Problem (Fehler ${status}).`, { text: 'Das liegt nicht an dir. Versuch es später noch einmal.' });
        default:
          return gut('Der Anbieter antwortet und nimmt den Schlüssel an.');
      }
    }
  },
  onedrive: {
    name: 'Microsoft-Server',
    laufen: async () => {
      const da = await Promise.all(['https://login.microsoftonline.com/favicon.ico', 'https://graph.microsoft.com/v1.0/'].map(erreichbar));
      return da.every(Boolean)
        ? gut('Anmeldung und OneDrive bei Microsoft sind erreichbar.')
        : problem('Microsoft ist von hier aus nicht erreichbar.', { text: 'Schalte Werbeblocker oder Tracking-Schutz für diese Seite probeweise aus und versuch es noch einmal. Deine Dateien liegen solange weiter in diesem Browser.' });
    }
  }
} satisfies Record<string, IPruefung>;

export type PruefungsId = keyof typeof PRUEFUNGEN;

function speicherVoll(): IBefund {
  return problem(
    'Der Speicher, den der Browser dieser Seite gibt, ist fast voll.',
    { text: 'Sichere zuerst deine Dateien. Dann kann beim Aufräumen nichts verloren gehen.', knopf: { text: 'Dateien sichern', befehl: 'binfbench:sichern' } },
    { text: 'Lösch links in der Dateiliste große Dateien, die du nicht mehr brauchst, zum Beispiel Punktwolken oder alte Kopien.' },
    { text: 'Ist auch die Festplatte deines Geräts fast voll, schaff dort Platz. Davon hängt ab, wie viel der Browser speichern darf.' }
  );
}

/** Schreibt kurz etwas in eine eigene Datenbank und löscht sie wieder. */
function schreibprobe(): Promise<void> {
  const NAME = 'binfbench-schreibprobe';
  return new Promise((fertig, schief) => {
    const uhr = setTimeout(() => schief(new Error('Zeit abgelaufen')), FRIST);
    const anfrage = indexedDB.open(NAME);
    anfrage.onerror = () => schief(anfrage.error);
    anfrage.onupgradeneeded = () => anfrage.result.createObjectStore('probe');
    anfrage.onsuccess = () => {
      const db = anfrage.result;
      const vorgang = db.transaction('probe', 'readwrite');
      vorgang.objectStore('probe').put(new Uint8Array(1024), 'probe');
      vorgang.onabort = vorgang.onerror = () => {
        db.close();
        schief(vorgang.error);
      };
      vorgang.oncomplete = () => {
        clearTimeout(uhr);
        db.close();
        indexedDB.deleteDatabase(NAME);
        fertig();
      };
    };
  });
}
