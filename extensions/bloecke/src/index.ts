import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ICommandPalette, Notification } from '@jupyterlab/apputils';
import { CodeCell } from '@jupyterlab/cells';
import { INotebookTracker, NotebookActions, type NotebookPanel } from '@jupyterlab/notebook';

const BEFEHL = 'binfbench-bloecke:umschalten';
const MERKMAL = 'binf_bloecke';

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench-bloecke:plugin',
  description: 'Codezellen als Blöcke zusammenbauen, Python läuft daneben mit',
  autoStart: true,
  requires: [INotebookTracker],
  optional: [ICommandPalette],
  activate: (
    app: JupyterFrontEnd,
    notebooks: INotebookTracker,
    palette: ICommandPalette | null
  ) => {
    const oeffnen = async (zelle: CodeCell, panel: NotebookPanel, modus: 'bloecke' | 'beides'): Promise<void> => {
      // Blockly wird erst geladen, wenn jemand die Blöcke wirklich braucht.
      const { BlockAnsicht } = await import('./ansicht.ts');
      await zelle.ready;
      if (zelle.isDisposed || BlockAnsicht.finden(zelle)) {
        return;
      }
      new BlockAnsicht(zelle, panel).zeigen(modus);
    };
    app.commands.addCommand(BEFEHL, {
      label: 'Blöcke',
      caption: 'Codezelle aus Blöcken zusammenbauen und den Python-Code daneben sehen',
      className: 'binf-einfach',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: async () => {
        const panel = notebooks.currentWidget;
        if (!panel) {
          return;
        }
        if (panel.content.activeCell?.model.type !== 'code') {
          NotebookActions.insertBelow(panel.content);
        }
        const zelle = panel.content.activeCell;
        if (!(zelle instanceof CodeCell)) {
          return;
        }
        try {
          const { BlockAnsicht } = await import('./ansicht.ts');
          const offen = BlockAnsicht.finden(zelle);
          await (offen ? offen.zeigen('python') : oeffnen(zelle, panel, 'beides'));
        } catch (fehler) {
          console.error(fehler);
          Notification.error('Die Blöcke konnten nicht geladen werden. Prüf deine Internetverbindung und lade die Seite neu.');
        }
      }
    });
    palette?.addItem({ command: BEFEHL, category: 'BINF Bench' });

    // Zellen, die als Blöcke gespeichert wurden, öffnen sich wieder so. Lehrende können Aufgaben damit vorbereiten.
    const wiederherstellen = (panel: NotebookPanel) => {
      for (const zelle of panel.content.widgets) {
        const modus = zelle.model.getMetadata(MERKMAL)?.modus;
        if (zelle instanceof CodeCell && (modus === 'bloecke' || modus === 'beides')) {
          void oeffnen(zelle, panel, modus).catch(console.error);
        }
      }
    };
    const verfolgen = (panel: NotebookPanel) =>
      void panel.context.ready.then(() => {
        if (!panel.isDisposed) {
          wiederherstellen(panel);
          panel.content.model?.cells.changed.connect(() => setTimeout(() => !panel.isDisposed && wiederherstellen(panel)));
        }
      });
    notebooks.widgetAdded.connect((_, panel) => verfolgen(panel));
    notebooks.forEach(verfolgen);
  }
};

export default plugin;
