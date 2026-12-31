import type { JupyterFrontEndPlugin } from '@jupyterlab/application';
import { IServiceWorkerManager } from '@jupyterlite/apputils';

const LEER = {
  dev: 1, nlink: 0, uid: 0, gid: 0, rdev: 0, size: 0, blksize: 4096, blocks: 0, atime: 0, mtime: 0, ctime: 0, timestamp: 0
};
const ERSATZ: Record<string, unknown> = { getattr: LEER, readdir: [], getmode: 0o100777 };

/**
 * Python wartet bei jedem Dateizugriff auf eine Antwort der Seite. Scheitert der Zugriff, antwortet JupyterLite nie
 * und Python hängt für immer, zum Beispiel nach os.remove() bei einer Datei, die noch offen ist.
 */
export const laufwerk: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:laufwerk',
  description: 'Fehlgeschlagene Dateizugriffe lassen Python nicht hängen',
  autoStart: true,
  optional: [IServiceWorkerManager],
  activate: (_app, manager: any) => {
    const laufwerk = manager?._driveContentsProcessor;
    if (!laufwerk) {
      console.warn('Kein Zugriff auf das Laufwerk. Hat sich JupyterLite geändert?');
      return;
    }
    const bisher = laufwerk.processDriveRequest.bind(laufwerk);
    laufwerk.processDriveRequest = async (anfrage: { method: string; path: string }) => {
      try {
        return await bisher(anfrage);
      } catch (fehler) {
        console.debug(`Dateizugriff ${anfrage.method} auf ${anfrage.path} fehlgeschlagen`, fehler);
        return ERSATZ[anfrage.method] ?? null;
      }
    };
  }
};
