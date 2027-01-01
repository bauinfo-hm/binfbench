import type { JupyterFrontEndPlugin } from '@jupyterlab/application';
import type { ISessionContext } from '@jupyterlab/apputils';
import { Laufanzeige } from './lauf';
import { INotebookCellExecutor, runCell } from '@jupyterlab/notebook';

const HOECHSTENS = 5 * 60_000;
const wartend = new WeakMap<ISessionContext, Promise<void>>();

const istBereit = (kontext: ISessionContext): boolean => {
  const kernel = kontext.session?.kernel;
  return kontext.isReady && kernel?.connectionStatus === 'connected' && kernel.status !== 'unknown';
};

async function warten(kontext: ISessionContext): Promise<void> {
  const ende = Date.now() + HOECHSTENS;
  while (!istBereit(kontext) && !kontext.isDisposed && Date.now() < ende) {
    await new Promise(r => setTimeout(r, 100));
  }
}

type Optionen = Parameters<INotebookCellExecutor['runCell']>[0];

async function ausfuehrenMitAnzeige(optionen: Optionen, sessionContext: ISessionContext, anzeige: Laufanzeige): Promise<boolean> {
  const { cell } = optionen;
  if (!istBereit(sessionContext) && !sessionContext.isTerminating) {
    anzeige.setzen('python');
    cell.setPrompt('*');
    // Alle Zellen warten auf dasselbe Versprechen, damit die Reihenfolge erhalten bleibt.
    let bereit = wartend.get(sessionContext);
    if (!bereit) {
      bereit = warten(sessionContext).finally(() => wartend.delete(sessionContext));
      wartend.set(sessionContext, bereit);
    }
    await bereit;
    if (cell.isDisposed) {
      return false;
    }
  }
  anzeige.setzen('wartet');
  anzeige.verfolgen(sessionContext.session?.kernel);
  return runCell(optionen);
}

/**
 * JupyterLab verwirft Zellen, die vor dem Start von Python ausgeführt werden.
 * Hier warten sie stattdessen mit [*], bis Python bereit ist.
 */
export const ausfuehren: JupyterFrontEndPlugin<INotebookCellExecutor> = {
  id: 'binfbench:ausfuehren',
  description: 'Führt Zellen erst aus, wenn Python bereit ist',
  autoStart: true,
  provides: INotebookCellExecutor,
  activate: app => ({
    runCell: async optionen => {
      const { cell, sessionContext } = optionen;
      if (cell.model.type !== 'code' || !sessionContext) {
        return runCell(optionen);
      }
      if (optionen.notebook.getMetadata('binf_sql')) {
        // Lektionen in SQL laufen ohne Python in der Datenbank.
        const success = await app.commands.execute('binfbench-sql:zelle', { zelle: cell, geplant: () => optionen.onCellExecutionScheduled({ cell }) } as any);
        optionen.onCellExecuted({ cell, success });
        return success;
      }
      const anzeige = new Laufanzeige(cell, sessionContext);
      try {
        return await ausfuehrenMitAnzeige(optionen, sessionContext, anzeige);
      } finally {
        anzeige.ende();
      }
    }
  })
};
