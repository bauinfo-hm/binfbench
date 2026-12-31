import type { JupyterFrontEndPlugin } from '@jupyterlab/application';
import type { ISessionContext } from '@jupyterlab/apputils';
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

/**
 * JupyterLab verwirft Zellen, die vor dem Start von Python ausgeführt werden.
 * Hier warten sie stattdessen mit [*], bis Python bereit ist.
 */
export const ausfuehren: JupyterFrontEndPlugin<INotebookCellExecutor> = {
  id: 'binfbench:ausfuehren',
  description: 'Führt Zellen erst aus, wenn Python bereit ist',
  autoStart: true,
  provides: INotebookCellExecutor,
  activate: () => ({
    runCell: async optionen => {
      const { cell, sessionContext } = optionen;
      if (cell.model.type === 'code' && sessionContext && !istBereit(sessionContext) && !sessionContext.isTerminating) {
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
      return runCell(optionen);
    }
  })
};
