import { ILayoutRestorer, type JupyterFrontEnd, type JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ICommandPalette } from '@jupyterlab/apputils';
import { INotebookTracker } from '@jupyterlab/notebook';
import { IRenderMimeRegistry } from '@jupyterlab/rendermime';

import { Leiste } from './leiste';

const BEFEHL = 'binfbench-ki:fragen';

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench-ki:plugin',
  description: 'Seitenleiste mit KI-Hilfe zum Lernen und Programmieren',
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
    const leiste = new Leiste(notebooks, rendermime);
    app.shell.add(leiste, 'right', { rank: 100 });
    restorer?.add(leiste, leiste.id);
    app.commands.addCommand(BEFEHL, {
      label: 'KI-Hilfe',
      caption: 'Seitenleiste öffnen: Code verstehen, Tipps bekommen oder gemeinsam programmieren',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: () => app.shell.activateById(leiste.id)
    });
    palette?.addItem({ command: BEFEHL, category: 'BINF Bench' });
  }
};

export default plugin;
