import type { JupyterFrontEnd } from '@jupyterlab/application';
import { Dialog, Notification } from '@jupyterlab/apputils';
import type { INotebookTracker, NotebookPanel } from '@jupyterlab/notebook';

import { knopf } from './bau';
import { erkennen } from './erkennen';
import { beiWechsel, istAn } from './schalter';

type Hilfe = (thema: string | null, meldung: string) => void;
const KNOPF = 'Fehlersuche';
const SEKUNDE = 1000;
const START_ZU_LANG = 90 * SEKUNDE;
const LADEN_ZU_LANG = 45 * SEKUNDE;
const RECHNET_LANG = 120 * SEKUNDE;
const MB = 1024 * 1024;

/** Hängt an jede Fehlermeldung der BINF Bench den Weg zur Fehlersuche, egal welcher Teil sie zeigt. */
export function anMeldungen(hilfe: Hilfe): void {
  const { manager } = Notification;
  const mitHilfe = (meldung: string, art: string | undefined, aktionen: Notification.IAction[] = [], immer = false): Notification.IAction[] => {
    const andere = aktionen.filter(a => a.label !== KNOPF);
    if (!istAn()) {
      return andere;
    }
    const thema = erkennen(meldung);
    if (andere.length < aktionen.length && !immer && art !== 'success' && art !== 'info') {
      return aktionen;
    }
    return art === 'error' || immer || (art === 'warning' && thema) ? [...andere, { label: KNOPF, callback: () => hilfe(thema, meldung) }] : andere;
  };

  // Die Meldung bekommt den Knopf, bevor sie erscheint. Nachträglich ergänzt ginge er bei der ersten Meldung verloren.
  const zeigen = manager.notify.bind(manager);
  manager.notify = (meldung, art, optionen) =>
    zeigen(meldung, art, art === 'error' || art === 'warning' ? { ...optionen, actions: mitHilfe(meldung, art, optionen.actions) } : optionen);
  const aendern = manager.update.bind(manager);
  manager.update = args => {
    const alt = manager.notifications.find(n => n.id === args.id);
    return aendern(alt ? { ...args, actions: mitHilfe(args.message ?? alt.message, args.type ?? alt.type, args.actions ?? alt.options.actions) } : args);
  };

  beiWechsel(() => {
    if (!istAn()) {
      manager.notifications.filter(n => n.options.actions?.some(a => a.label === KNOPF)).forEach(n => manager.update({ id: n.id }));
    }
  });

  const uhren = new Map<string, number>();
  manager.changed.connect((_, { type, notification: { id, type: art } }) => {
    clearTimeout(uhren.get(id));
    uhren.delete(id);
    if (type !== 'removed' && art === 'in-progress') {
      // Nichts soll endlos laden, ohne dass jemand einen Ausweg sieht.
      uhren.set(id, window.setTimeout(() => {
        const n = manager.notifications.find(x => x.id === id);
        if (n) {
          aendern({ id, actions: mitHilfe(n.message, n.type, n.options.actions, true) });
        }
      }, LADEN_ZU_LANG));
    }
  });

  // Fehlerfenster haben nur einen Knopf, und der schließt sie.
  Dialog.tracker.widgetAdded.connect((_, fenster) => {
    setTimeout(() => {
      if (!istAn()) {
        return;
      }
      const fuss = fenster.node.querySelector('.jp-Dialog-footer');
      const knoepfe = fuss?.querySelectorAll('button') ?? [];
      if (knoepfe.length !== 1 || !knoepfe[0].classList.contains('jp-mod-reject') || /Abbrechen|Cancel/.test(knoepfe[0].textContent ?? '')) {
        return;
      }
      const text = [...fenster.node.querySelectorAll('.jp-Dialog-header, .jp-Dialog-body')].map(e => e.textContent?.trim()).filter(Boolean).join(': ');
      const k = knopf(KNOPF, () => {
        fenster.reject();
        hilfe(erkennen(text), text);
      }, 'jp-Dialog-button jp-mod-accept jp-mod-styled');
      k.addEventListener('mousedown', e => e.stopPropagation());
      knoepfe[0].after(k);
    });
  });
}

/** Bemerkt Probleme, zu denen sonst niemand etwas sagt. */
export function wache(app: JupyterFrontEnd, notebooks: INotebookTracker, hilfe: Hilfe): void {
  // Ausgeschaltet meldet sich nur noch, was Daten kosten kann.
  const melden = (text: string, art: 'error' | 'warning' | 'info', thema: string, autoClose: number | false = false) =>
    istAn() ? Notification.emit(text, art, { autoClose, actions: [{ label: KNOPF, callback: () => hilfe(thema, text) }] })
      : thema === 'speicher' ? Notification.emit(text, art, { autoClose }) : '';

  let offline = '';
  window.addEventListener('offline', () => {
    offline ||= melden('Keine Internetverbindung. Du kannst weiterarbeiten, nur Kurse, neue Pakete und die KI gehen gerade nicht.', 'warning', 'internet');
  });
  window.addEventListener('online', () => {
    if (offline) {
      Notification.dismiss(offline);
      offline = '';
      Notification.success('Die Internetverbindung ist wieder da.', { autoClose: 4000 });
    }
  });

  // JupyterLab lädt die Anzeige für Meldungen erst bei der ersten. Ohne Internet wäre es dafür zu spät.
  void app.restored.then(() => setTimeout(() => Notification.dismiss(Notification.emit(' ', 'default', { autoClose: 1 })), 3 * SEKUNDE));

  let teilFehlt = false;
  window.addEventListener('unhandledrejection', ({ reason }) => {
    if (!teilFehlt && navigator.onLine && /dynamically imported module|Loading (CSS )?chunk/i.test(String(reason?.message ?? reason))) {
      teilFehlt = true;
      melden('Ein Teil der Seite ließ sich nicht laden. Manche Funktionen gehen deshalb nicht.', 'error', 'internet');
    }
  });

  void app.restored.then(async () => {
    const { usage = 0, quota = 0 } = (await navigator.storage?.estimate?.()) ?? {};
    if (quota && quota - usage < 100 * MB) {
      melden('Der Speicher im Browser ist fast voll. Neue Dateien lassen sich bald nicht mehr speichern.', 'warning', 'speicher');
    }
  }).catch(console.warn);

  const beobachten = (panel: NotebookPanel) => {
    let seit = Date.now();
    let zuvor = '';
    let gemeldet = '';
    const uhr = window.setInterval(() => {
      const kernel = panel.sessionContext.session?.kernel;
      const stand = !kernel || ['unknown', 'starting', 'restarting', 'autorestarting'].includes(kernel.status)
        ? 'startet' : kernel.status === 'busy' && !kernel.hasPendingInput ? 'rechnet' : 'bereit';
      if (stand !== zuvor) {
        if (gemeldet) {
          Notification.dismiss(gemeldet);
          gemeldet = '';
        }
        [zuvor, seit] = [stand, Date.now()];
      } else if (!gemeldet && stand === 'startet' && panel.isVisible && Date.now() - seit > START_ZU_LANG) {
        gemeldet = melden('Python braucht ungewöhnlich lange zum Starten.', 'warning', 'python');
      } else if (!gemeldet && stand === 'rechnet' && Date.now() - seit > RECHNET_LANG) {
        gemeldet = melden(`Python rechnet seit 2 Minuten in „${panel.title.label}“. Bei großen Aufgaben ist das normal.`, 'info', 'haengt', 20 * SEKUNDE);
      }
    }, 2 * SEKUNDE);
    panel.disposed.connect(() => {
      clearInterval(uhr);
      if (gemeldet) {
        Notification.dismiss(gemeldet);
      }
    });
  };
  notebooks.forEach(beobachten);
  notebooks.widgetAdded.connect((_, panel) => beobachten(panel));
}
