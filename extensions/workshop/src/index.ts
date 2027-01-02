import { ILabShell, type JupyterFrontEnd, type JupyterFrontEndPlugin } from '@jupyterlab/application';
import { Notification, showErrorMessage } from '@jupyterlab/apputils';
import { PathExt } from '@jupyterlab/coreutils';
import { INotebookTracker, NotebookActions, type NotebookPanel } from '@jupyterlab/notebook';
import { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import type { Kernel } from '@jupyterlab/services';

import { type IErgebnis, istErgebnis, MIME, ZIEL } from './fahrt';
import { karten } from './karte';
import { bereitstellen, type IWorkshop, workshops } from './material';
import { Parcours } from './parcours';
import { Roboter } from './roboter';
import { Startleisten } from './startleiste';

const NUMMER = 'meine_strecke.txt'; // liest pakete/raspbot

/**
 * Gibt es nur in der Workshop-Umgebung (workshop/index.html). Der Bau nimmt diese Erweiterung aus der gemeinsamen
 * Konfiguration heraus, damit sich an der Programmierumgebung nichts ändert.
 */
const plugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench-workshop:plugin',
  description: 'Workshops auswählen und im Parcours zusehen',
  autoStart: true,
  requires: [ILabShell, INotebookTracker, IRenderMimeRegistry],
  activate: (app: JupyterFrontEnd, shell: ILabShell, notebooks: INotebookTracker, rendermime: IRenderMimeRegistry) => {
    const { commands } = app;
    const contents = app.serviceManager.contents;
    let fenster: Parcours | null = null;
    let roboter: Roboter | null = null;
    let erwartet = false; // nur wer „Auf dem Roboter“ gedrückt hat, darf ihn losfahren lassen
    let panel: NotebookPanel | null = null; // dessen Fahrten zeigt das Fenster
    let frisch = false;
    const geschlossen = new WeakSet<NotebookPanel>();

    /** Auch im Notebook aus einer Live-Runde, das in einem anderen Ordner liegt. Beim Prüfen von Abgaben fährt niemand. */
    const mitParcours = async (p: NotebookPanel) => {
      await p.context.ready;
      return !(await workshops()).some(w => w.lehrende === PathExt.basename(p.context.path))
        && Array.from(p.context.model.cells).some(z => z.type === 'code' && /^\s*(from|import) raspbot\b/m.test(z.sharedModel.getSource()));
    };

    // ---- Fenster ---------------------------------------------------------------------------
    /** Fragt Python nach der Strecke, ohne dass im Notebook etwas erscheint. Ausgeführt wird nur der eigene Simulator. */
    const vorschau = async (p: NotebookPanel) => {
      await p.sessionContext.ready;
      const kernel = p.sessionContext.session?.kernel;
      if (!kernel || !fenster || fenster.rechnet) {
        return;
      }
      const lauf = kernel.requestExecute({ code: 'import raspbot\nraspbot.strecke_zeigen()\ndel raspbot', store_history: false, silent: false }, true);
      let da = false;
      lauf.onIOPub = ({ header, content }) => {
        const daten = header.msg_type === 'display_data' && (content as any).data?.[MIME];
        if (istErgebnis(daten)) {
          da = true;
          frisch = false;
          fenster?.zeigen(daten, 0, false);
        }
      };
      await lauf.done.catch(() => undefined);
      if (!da) {
        fenster?.hinweis('Führe eine Zelle mit fahren(run) aus, dann siehst du hier die Fahrt.');
      }
    };
    const nummerMerken = async (nummer: string) => {
      if (!panel) {
        return;
      }
      const path = PathExt.join(PathExt.dirname(panel.context.path), NUMMER);
      await contents.save(path, { type: 'file', format: 'text', name: NUMMER, path, content: nummer });
      await vorschau(panel);
    };
    /** Der echte Roboter hat sein eigenes Fenster. Es liegt als Reiter neben dem Parcours. */
    const roboterZeigen = (neben: string, wie: 'tab-after' | 'split-right') => {
      if (!roboter) {
        const neu = new Roboter(async () => commands.hasCommand('binfbench:app-bereit') ? commands.execute('binfbench:app-bereit') : 'tab');
        roboter = neu;
        neu.title.closable = true;
        neu.gewechselt.connect(() => leisten.malen());
        neu.disposed.connect(() => {
          roboter = null;
          leisten.malen();
        });
        leisten.malen();
        shell.add(neu, 'main', { ref: neben, mode: wie, activate: false });
      }
      return roboter;
    };
    const oeffnen = async (p: NotebookPanel, nachVorn = false) => {
      panel = p;
      if (!fenster) {
        const neu = new Parcours(nummerMerken);
        fenster = neu;
        neu.disposed.connect(() => {
          fenster = null;
          panel && geschlossen.add(panel);
        });
        const klein = document.body.classList.contains('binf-klein');
        if (!klein && innerWidth < 1600) {
          shell.collapseLeft(); // sonst bleibt auf dem Notebook für keins von beiden genug Platz
        }
        shell.add(neu, 'main', { ref: p.id, mode: klein ? 'tab-after' : 'split-right', activate: false });
        roboterZeigen(neu.id, 'tab-after');
        const nummer = await contents.get(PathExt.join(PathExt.dirname(p.context.path), NUMMER), { content: false }).catch(() => null);
        neu.nummerBekannt(!!nummer);
        void vorschau(p);
      }
      if (nachVorn) {
        geschlossen.delete(p);
        shell.activateById(fenster.id);
      }
    };
    const roboterOeffnen = (): Roboter | null => {
      const p = notebooks.currentWidget;
      if (!fenster && !p) {
        return null;
      }
      const klein = document.body.classList.contains('binf-klein');
      const r = roboterZeigen(fenster?.id ?? p!.id, fenster || klein ? 'tab-after' : 'split-right');
      shell.activateById(r.id);
      return r;
    };
    commands.addCommand('binfbench-workshop:roboter', {
      label: 'Echten Roboter zeigen',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: () => void roboterOeffnen()
    });
    // ---- Knöpfe an der Zelle ---------------------------------------------------------------------
    const leisten: Startleisten = new Startleisten({
      stand: () => roboter?.stand ?? { zustand: 'getrennt', name: 'Roboter' },
      stopp: () => void roboter?.halt(),
      verbinden: () => {
        const r = roboterOeffnen();
        r?.stand.zustand === 'getrennt' && r.gleichVerbinden();
      },
      /** Bestellt in Python das Ziel für genau diese Zelle und führt sie dann ganz normal aus. */
      starten: async (p, zelle, wohin) => {
        const kernel = p.sessionContext.session?.kernel;
        if (!kernel) {
          return void Notification.info('Python startet noch. Versuch es gleich noch einmal.');
        }
        const klein = document.body.classList.contains('binf-klein');
        if (wohin === 'parcours') {
          await oeffnen(p, !klein); // auf dem Handy bleibt das Notebook vorn, das Ergebnis steht unter der Zelle
        } else {
          panel = p;
          klein || roboterOeffnen();
        }
        const bestellen = (was: string) => kernel.requestExecute({ code: `__import__("raspbot.wohin", fromlist=["_"]).naechste(${was})`, store_history: false, silent: true }, true);
        erwartet = wohin === 'roboter';
        try {
          // Ein Text in JSON ist auch in Python ein gültiger Text.
          bestellen(`"${wohin}", ${JSON.stringify(zelle.model.sharedModel.getSource())}`);
          p.content.deselectAll();
          p.content.activeCellIndex = p.content.widgets.indexOf(zelle);
          await NotebookActions.run(p.content, p.sessionContext);
        } finally {
          erwartet = false;
          kernel.isDisposed || (await bestellen('None').done.catch(() => undefined));
        }
      }
    });
    // Wer im Parcours klickt, arbeitet weiter an seinem Notebook: „Speichern“ und „Variablen“ meinen das Notebook. Deshalb
    // erfährt JupyterLab nicht, dass der Fokus dorthin gewandert ist.
    window.addEventListener('focus', e => {
      if (e.target instanceof Node && (fenster?.node.contains(e.target) || roboter?.node.contains(e.target))) {
        e.stopImmediatePropagation();
      }
    }, true);
    commands.addCommand('binfbench-workshop:parcours', {
      label: 'Parcours zeigen',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: () => notebooks.currentWidget && oeffnen(notebooks.currentWidget, true)
    });

    rendermime.addFactory(karten({
      gerechnet: (e: IErgebnis) => {
        if (frisch) {
          frisch = false;
          fenster?.zeigen(e, 0, e.art !== 'test');
        }
      },
      ansehen: (e, nr) => {
        const p = notebooks.currentWidget;
        void (p ? oeffnen(p, true) : Promise.resolve()).then(() => fenster?.zeigen(e, nr, true));
      }
    }));

    // ---- Verbindung zu Python ------------------------------------------------------------------
    const verbunden = new WeakSet<Kernel.IKernelConnection>();
    const verbinden = (p: NotebookPanel) => {
      const kernel = p.sessionContext.session?.kernel;
      if (!kernel || verbunden.has(kernel)) {
        return;
      }
      verbunden.add(kernel);
      kernel.registerCommTarget(ZIEL, leitung => {
        leitung.onMsg = ({ content }) => {
          const d = content.data as any;
          if (d.art === 'ende') {
            frisch = true;
          } else if (p !== panel) {
            return;
          } else if (d.art === 'roboter') {
            erwartet && void roboter?.fahren(d.name, d.code);
            erwartet = false;
          } else if (d.art === 'start') {
            fenster?.start(d.name, d.welt, d.nr, d.von);
          } else if (d.art === 'bilder') {
            fenster?.dazu(d.bilder);
          }
        };
      });
      kernel.statusChanged.connect((_, stand) => {
        if (stand === 'restarting' || stand === 'dead') {
          fenster?.abgebrochen();
        }
      });
    };
    notebooks.widgetAdded.connect((_, p) => {
      void Promise.all([workshops().catch(() => []), p.context.ready]).then(([w]) => p.isDisposed || w.some(x => x.lehrende === PathExt.basename(p.context.path)) || leisten.anbringen(p));
      p.sessionContext.kernelChanged.connect(() => verbinden(p));
      void p.sessionContext.ready.then(() => verbinden(p));
      void Promise.all([app.restored, p.revealed]).then(async () => {
        if (!p.isDisposed && (await mitParcours(p)) && !geschlossen.has(p)) {
          await oeffnen(p);
        }
      });
      p.disposed.connect(() => {
        if (p === panel) {
          panel = null;
          fenster?.dispose();
        }
      });
    });
    notebooks.currentChanged.connect((_, p) => {
      if (p && p !== panel && fenster) {
        void mitParcours(p).then(ja => ja && (panel = p));
      }
    });

    // ---- Workshop öffnen -------------------------------------------------------------------------
    const laden = async (w: IWorkshop, datei = w.start) => {
      try {
        if (await bereitstellen(contents, w, datei === w.start ? w.dateien : [datei])) {
          Notification.info(`Zu „${w.name}“ gibt es eine neue Fassung. Deine Arbeit bleibt unverändert. Mit „Mehr“ und „Diese Aufgabe zurücksetzen“ holst du die neue, dein Stand bleibt als Kopie.`, { autoClose: false });
        }
        await commands.execute('docmanager:open', { path: `${w.ordner}/${datei}` });
        await commands.execute('filebrowser:go-to-path', { path: w.ordner, dontShowBrowser: true }).catch(() => undefined);
      } catch (fehler) {
        void showErrorMessage(`${w.name} ist noch nicht geladen`, fehler as Error);
      }
    };
    const args = { type: 'object', properties: { id: { type: 'string' } } } as const;
    commands.addCommand('binfbench-workshop:oeffnen', {
      label: 'Workshop öffnen',
      describedBy: { args },
      execute: async ({ id }) => {
        const w = (await workshops()).find(x => x.id === id);
        return w ? laden(w) : void Notification.error(`Den Workshop „${id}“ gibt es hier nicht. Wähle auf der Startseite einen aus.`, { autoClose: false });
      }
    });
    commands.addCommand('binfbench-workshop:lehrende', {
      label: 'Unterlagen für Lehrende öffnen',
      describedBy: { args },
      execute: async ({ id }) => {
        const w = (await workshops()).find(x => x.id === id);
        return w?.lehrende ? laden(w, w.lehrende) : undefined;
      }
    });
    void app.restored.then(() => {
      const id = new URLSearchParams(location.search).get('workshop');
      return id ? commands.execute('binfbench-workshop:oeffnen', { id }) : undefined;
    });
  }
};

export default plugin;
