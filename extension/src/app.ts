import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { Dialog, ICommandPalette, Notification, showDialog } from '@jupyterlab/apputils';
import { PageConfig, URLExt } from '@jupyterlab/coreutils';
import { Widget } from '@lumino/widgets';

import { WORKSHOP } from './bereich';

/** Kommt aus seite/installieren.js, das auch die Startseite benutzt. */
interface IBinfApp {
  installiert(): boolean;
  kannDirekt(): boolean;
  installieren(): Promise<boolean>;
  anleitung(): HTMLElement;
  eigenerSpeicher(): boolean;
}
export const binfApp = (window as unknown as { binfApp?: IBinfApp }).binfApp;

/** Je Datei: Größe, Prüfsumme (leer, wenn sie im Namen steckt), 1 = nicht in der Grundausstattung */
type Dateien = Record<string, [number, string, number]>;
interface IStand {
  version: string;
  dateien: Dateien;
  /** Was die vorige Fassung brauchte. Ein offenes Fenster arbeitet damit vielleicht noch. */
  vorher: string[];
}

const ABLAGE = 'binf-app'; // gelesen von seite/offline.js
const ALLES = 'binfbench-app-alles';
const FERTIG = 'binfbench-app-fertig';

const adresse = (pfad: string) => URLExt.join(PageConfig.getBaseUrl(), pfad);
const schluessel = (pfad: string, summe: string) => adresse(pfad) + (summe ? `?binf=${summe}` : '');
/** In der Roboter-Umgebung muss ihr eigener Teil immer dabei sein: Im WLAN des Roboters gibt es kein Internet. */
const inRobotik = (pfad: string) => WORKSHOP && /^(workshop|roboter|extensions\/binfbench-workshop)\/|\/raspbot-[^/]*\.whl$/.test(pfad);
/** Auf Handys zählt der Speicher, dort kommt nur dazu, was man benutzt oder ausdrücklich lädt. */
const sparsam = () => /Android|iPhone|iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && navigator.platform === 'MacIntel';

/**
 * Bringt die Kopie für den Start ohne Internet auf die Fassung, die gerade online ist.
 * Umgeschaltet wird erst, wenn alles da ist. Bricht es ab, gilt die bisherige Kopie weiter.
 */
async function abgleichen(alles: boolean, melden: (anteil: number) => void = () => undefined): Promise<void> {
  const antwort = await fetch(adresse('app-dateien.json'), { cache: 'no-store' });
  if (!antwort.ok) {
    throw new Error('Die Liste der Dateien fehlt.');
  }
  const neu = (await antwort.json()) as { version: string; dateien: Dateien };
  const kopie = await caches.open(ABLAGE);
  const alt = (await (await kopie.match(adresse('__app__/stand')))?.json()) as IStand | undefined;
  const da = new Set((await kopie.keys()).map(a => a.url));

  const offen = Object.entries(neu.dateien).filter(([pfad, [, summe, spaeter]]) => (alles || !spaeter || inRobotik(pfad)) && !da.has(new URL(schluessel(pfad, summe)).href));
  const gesamt = offen.reduce((n, [, [groesse]]) => n + groesse, 0) || 1;
  let geladen = 0;
  const arbeiter = async () => {
    for (let naechste = offen.shift(); naechste; naechste = offen.shift()) {
      const [pfad, [groesse, summe]] = naechste;
      const datei = await fetch(adresse(pfad), { headers: { 'x-binf-kopie': '1' }, cache: summe ? 'no-cache' : 'default' });
      if (!datei.ok) {
        throw new Error(`${pfad}: ${datei.status}`);
      }
      if (summe) {
        const hash = await crypto.subtle.digest('SHA-256', await datei.clone().arrayBuffer());
        const hex = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
        if (!hex.startsWith(summe)) {
          throw new Error(`${pfad} gehört zu einer anderen Fassung.`); // Gerade wird veröffentlicht, beim nächsten Mal passt es.
        }
      }
      await kopie.put(schluessel(pfad, summe), datei);
      melden((geladen += groesse) / gesamt);
    }
  };
  await Promise.all([arbeiter(), arbeiter(), arbeiter(), arbeiter()]);

  const adressen = (d: Dateien) => Object.entries(d).map(([pfad, [, summe]]) => new URL(schluessel(pfad, summe)).href);
  const vorher = !alt ? [] : alt.version === neu.version ? alt.vorher : adressen(alt.dateien);
  const stand: IStand = { ...neu, vorher };
  await kopie.put(adresse('__app__/stand'), new Response(JSON.stringify(stand)));
  const dienst = (await navigator.serviceWorker.getRegistration())?.active;
  dienst?.postMessage('binf-app-stand');
  // JupyterLite meldet den Service Worker ab, wenn diese Angabe fehlt oder abweicht, und meldet ihn dann neu an.
  // Ohne Internet gelingt das in Safari nicht, und die App bliebe beim Start hängen.
  const einstellungen = await kopie.match(schluessel('jupyter-lite.json', neu.dateien['jupyter-lite.json']?.[1] ?? ''));
  if (dienst && einstellungen) {
    localStorage.setItem(`${dienst.scriptURL}-version`, (await einstellungen.json())['jupyter-config-data'].appVersion);
  }

  const bleibt = new Set([...adressen(neu.dateien), ...vorher]);
  for (const anfrage of await kopie.keys()) {
    if (!bleibt.has(anfrage.url) && !anfrage.url.includes('/__app__/')) {
      await kopie.delete(anfrage);
    }
  }
}

export const appPlugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:app',
  description: 'Als App installieren und ohne Internet starten',
  autoStart: true,
  optional: [ICommandPalette],
  activate: (app: JupyterFrontEnd, palette: ICommandPalette | null) => {
    if (!binfApp) {
      return;
    }
    const { commands } = app;
    const { anleitung, installieren, installiert, kannDirekt } = binfApp;
    const args = { describedBy: { args: { type: 'object', properties: {} } } } as const;

    commands.addCommand('binfbench:app', {
      ...args,
      label: 'Als App installieren',
      isVisible: () => !installiert(),
      execute: async () => {
        if (kannDirekt()) {
          await installieren();
          return;
        }
        await showDialog({ title: 'Als App installieren', body: new Widget({ node: anleitung() }), buttons: [Dialog.okButton({ label: 'Schließen' })] });
      }
    });

    let laeuft: Promise<void> | null = null;
    const einmal = (alles: boolean, melden?: (anteil: number) => void) =>
      (laeuft = (laeuft ?? Promise.resolve()).catch(() => undefined).then(async () => {
        // Nur ein Fenster lädt, die anderen warten und finden dann alles vor.
        await navigator.locks.request('binfbench-app', () => abgleichen(alles, melden));
      }));

    commands.addCommand('binfbench:app-bereit', {
      ...args,
      label: 'Startet diese Umgebung ohne Internet?',
      isVisible: () => false,
      /** 'tab': nicht installiert, 'laedt': es fehlt noch etwas, 'bereit': alles für den Start ohne Internet ist da */
      execute: async () => {
        if (!installiert()) {
          return 'tab';
        }
        const kopie = (await caches.has(ABLAGE)) ? await caches.open(ABLAGE) : null;
        const stand = (await (await kopie?.match(adresse('__app__/stand')))?.json()) as IStand | undefined;
        if (!kopie || !stand) {
          return 'laedt';
        }
        const da = new Set((await kopie.keys()).map(a => a.url));
        return Object.entries(stand.dateien).every(([pfad, [, summe, spaeter]]) => (spaeter && !inRobotik(pfad)) || da.has(new URL(schluessel(pfad, summe)).href)) ? 'bereit' : 'laedt';
      }
    });
    const allesDabei = () => localStorage.getItem(ALLES) === '1';
    commands.addCommand('binfbench:app-alles', {
      ...args,
      label: 'Alle Pakete für unterwegs laden',
      isVisible: () => installiert() && sparsam() && !allesDabei(),
      execute: async () => {
        const text = 'Alle Pakete werden auf dein Gerät geladen';
        const id = Notification.emit(`${text} …`, 'in-progress', { autoClose: false });
        try {
          await einmal(true, anteil => Notification.update({ id, message: `${text}: ${Math.round(anteil * 100)} %` }));
          localStorage.setItem(ALLES, '1');
          Notification.update({ id, type: 'success', message: 'Fertig. Jetzt gehen alle Pakete auch ohne Internet.', autoClose: 6000 });
        } catch (fehler) {
          console.warn(fehler);
          Notification.update({ id, type: 'warning', autoClose: 10_000, message: 'Es ist nicht alles angekommen. Prüf Internet und freien Speicher und versuch es noch einmal. Was schon da ist, bleibt.' });
        }
      }
    });
    for (const command of ['binfbench:app', 'binfbench:app-alles']) {
      palette?.addItem({ command, category: 'BINF Bench' });
    }

    const vorbereiten = async () => {
      if (!navigator.onLine || !('caches' in window) || !navigator.serviceWorker) {
        return;
      }
      await einmal(false);
      if (!localStorage.getItem(FERTIG)) {
        localStorage.setItem(FERTIG, '1');
        Notification.success('Alles eingerichtet. Die App startet ab jetzt auch ohne Internet.', { autoClose: 8000 });
      }
      const sparen = (navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData;
      if (allesDabei() || (!sparsam() && !sparen)) {
        await einmal(true);
      }
    };
    const still = () => void vorbereiten().catch(fehler => console.warn('Kopie für den Start ohne Internet:', fehler));

    void app.restored.then(() => {
      if (installiert()) {
        setTimeout(still, 5000); // Erst soll die App selbst fertig sein.
        window.addEventListener('binf-version', still);
        window.addEventListener('online', still);
      }
      window.addEventListener('appinstalled', () => {
        Notification.success('Die BINF Bench ist installiert. Du findest sie bei deinen anderen Apps.', { autoClose: 8000 });
        still();
      });
    });
  }
};
