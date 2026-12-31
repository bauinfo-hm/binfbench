import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import type { Contents } from '@jupyterlab/services';

/**
 * Welche Notebooks gespeicherte Ausgaben ungeprüft zeigen dürfen.
 *
 * JupyterLab zeigt Ausgaben mit HTML und JavaScript nur dann ungefiltert, wenn die Zelle „trusted“ ist. Auf einem
 * Jupyter-Server entscheidet darüber eine Unterschrift. Hier gibt es keinen Server, und die Angabe in der Datei
 * kann jeder selbst hineinschreiben. Deshalb merkt sich dieser Browser die Prüfsummen der Notebooks, die in ihm
 * gespeichert wurden. Bei allen anderen fällt die Angabe beim Öffnen weg, bis man die Zellen selbst ausführt.
 */
const ABLAGE = 'binfbench-vertraut';
const HOECHSTENS = 3000;

interface INotebook {
  cells: { metadata?: Record<string, unknown> }[];
}
const alsNotebook = (inhalt: unknown): INotebook | null =>
  inhalt && typeof inhalt === 'object' && Array.isArray((inhalt as INotebook).cells) ? (inhalt as INotebook) : null;
const behauptet = (n: INotebook) => n.cells.some(z => z?.metadata?.trusted);

/** Inhalte aus Repos, ZIP-Dateien und Sicherungen. Sie zu speichern macht sie nicht vertrauenswürdig. */
const vonAussen = new WeakSet<object>();
export function alsFremd<T>(inhalt: T): T {
  if (inhalt && typeof inhalt === 'object') {
    vonAussen.add(inhalt);
  }
  return inhalt;
}

async function kennung(n: INotebook): Promise<string> {
  const summe = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(n))));
  return btoa(String.fromCharCode(...summe.slice(0, 18)));
}
function bekannt(): string[] {
  try {
    const liste = JSON.parse(localStorage.getItem(ABLAGE) ?? '[]');
    return Array.isArray(liste) ? liste : [];
  } catch {
    return [];
  }
}
/** Zuletzt Benutztes steht hinten, damit nur Altes herausfällt. */
function merken(neu: string): void {
  try {
    localStorage.setItem(ABLAGE, JSON.stringify([...bekannt().filter(k => k !== neu), neu].slice(-HOECHSTENS)));
  } catch {
    // Speicher voll: Dann zeigt JupyterLab diese Ausgaben nach dem nächsten Öffnen gefiltert.
  }
}

export const vertrauen: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:vertrauen',
  description: 'Fremde Notebooks dürfen beim Öffnen kein JavaScript ausführen',
  autoStart: true,
  // Ohne Wartezeit, damit es vor dem ersten geöffneten Notebook gilt.
  activate: (app: JupyterFrontEnd) => {
    const { contents } = app.serviceManager;
    const [holen, sichern] = [contents.get.bind(contents), contents.save.bind(contents)];

    contents.get = async (pfad: string, optionen?: Contents.IFetchOptions) => {
      const modell = await holen(pfad, optionen);
      const n = alsNotebook(modell.content);
      if (!n || !behauptet(n)) {
        return modell;
      }
      const k = await kennung(n);
      if (bekannt().includes(k)) {
        merken(k);
        return modell;
      }
      const cells = n.cells.map(z => {
        const { trusted, ...metadata } = z.metadata ?? {};
        return { ...z, metadata };
      });
      return { ...modell, content: { ...n, cells } };
    };
    contents.save = async (pfad: string, optionen?: Partial<Contents.IModel>) => {
      const n = alsNotebook(optionen?.content);
      if (n && behauptet(n) && !vonAussen.has(n)) {
        merken(await kennung(n));
      }
      return sichern(pfad, optionen);
    };
  }
};
