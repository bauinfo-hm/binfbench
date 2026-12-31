import { ILayoutRestorer, type JupyterFrontEnd, type JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ICommandPalette } from '@jupyterlab/apputils';
import { INotebookTracker } from '@jupyterlab/notebook';
import { IRenderMimeRegistry } from '@jupyterlab/rendermime';

import { Leiste, symbol } from './leiste';

const BEFEHL = 'binfbench-ki:fragen';

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench-ki:plugin',
  description: 'Seitenleiste „KI fragen“ zum Lernen und gemeinsamen Bauen',
  autoStart: true,
  requires: [INotebookTracker, IRenderMimeRegistry],
  optional: [ICommandPalette, ILayoutRestorer],
  activate: (
    app: JupyterFrontEnd,
    notebooks: INotebookTracker,
    rendermime: IRenderMimeRegistry,
    palette: ICommandPalette | null,
    restorer: ILayoutRestorer | null
  ) => {
    const leiste = new Leiste(app, notebooks, rendermime);
    app.shell.add(leiste, 'right', { rank: 100 });
    restorer?.add(leiste, leiste.id);
    app.commands.addCommand(BEFEHL, {
      label: 'KI fragen',
      caption: 'KI fragen: erklären lassen, Tipp holen, gemeinsam bauen, für die Prüfung üben',
      icon: symbol,
      isToggled: () => leiste.isVisible,
      describedBy: { args: { type: 'object', properties: {} } },
      execute: () => {
        if (leiste.isVisible) {
          (app.shell as unknown as { collapseRight(): void }).collapseRight();
        } else {
          app.shell.activateById(leiste.id);
        }
      }
    });
    leiste.umgeschaltet.connect(() => app.commands.notifyCommandChanged(BEFEHL));
    palette?.addItem({ command: BEFEHL, category: 'BINF Bench' });
  }
};

export default plugin;
