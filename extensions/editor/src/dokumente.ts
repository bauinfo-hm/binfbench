/** Hält den Sprachdienst auf dem Stand der offenen Notebooks und Python-Dateien. */
import type { CodeEditor } from '@jupyterlab/codeeditor';
import type { IDocumentWidget } from '@jupyterlab/docregistry';
import type { FileEditor, IEditorTracker } from '@jupyterlab/fileeditor';
import type { INotebookTracker, NotebookPanel } from '@jupyterlab/notebook';
import type { Contents } from '@jupyterlab/services';

import type { Sprachdienst } from './dienst';

type Modell = CodeEditor.IModel;

interface IDokument {
  uri: string;
  notebook: boolean;
  version: number;
  teile(): { uri: string; modell: Modell }[];
  /** Was der Sprachdienst zuletzt bekommen hat */
  stand: Map<string, string> | null;
  panel: NotebookPanel | IDocumentWidget<FileEditor>;
}

const uriPfad = (pfad: string) => pfad.split('/').map(encodeURIComponent).join('/');
const text = (m: Modell) => m.sharedModel.getSource();

export class Dokumente {
  private liste = new Set<IDokument>();
  private uris = new WeakMap<Modell, { uri: string; dokument: IDokument }>();
  private ordner = new Set<string>();
  private uhr = 0;
  private losgehen!: () => void;
  /** Der Sprachdienst braucht rund 300 MB. Er soll Python beim Start nicht ausbremsen und kommt deshalb danach. */
  private los = new Promise<void>(fertig => (this.losgehen = fertig));

  constructor(
    private dienst: Sprachdienst,
    private contents: Contents.IManager,
    notebooks: INotebookTracker | null,
    dateien: IEditorTracker | null
  ) {
    notebooks?.widgetAdded.connect((_, panel) => void this.notebook(panel));
    notebooks?.forEach(panel => void this.notebook(panel));
    dateien?.widgetAdded.connect((_, w) => void this.datei(w));
    dateien?.forEach(w => void this.datei(w));
    contents.fileChanged.connect((_, { type, newValue }) => {
      if (type === 'save' && newValue?.path?.endsWith('.py')) {
        void this.eigeneModule(newValue.path, true);
      }
    });
  }

  uri(modell: Modell): string | null {
    return this.uris.get(modell)?.uri ?? null;
  }

  /** Findet Editor-Modell und Fenster zu einer Adresse des Sprachdienstes. */
  finden(uri: string): { modell: Modell; panel: IDokument['panel'] } | null {
    for (const dokument of this.liste) {
      const teil = dokument.teile().find(t => t.uri === uri);
      if (teil) {
        return { modell: teil.modell, panel: dokument.panel };
      }
    }
    return null;
  }

  /** Stellt eine Frage zu einer Stelle im Editor. Vorher bekommt der Dienst den aktuellen Text. */
  async fragen<T = any>(modell: Modell, was: string, stelle: number, dazu: object = {}): Promise<T | null> {
    const quelle = text(modell).slice(0, stelle);
    this.losgehen();
    await this.dienst.bereit();
    const eintrag = this.uris.get(modell);
    if (!eintrag) {
      return null;
    }
    await this.dienst.pakete(eintrag.dokument.teile().map(t => text(t.modell)).join('\n'));
    // Beim Warten kann weitergetippt worden sein, dann ist die Frage überholt.
    if (!text(modell).startsWith(quelle)) {
      return null;
    }
    this.abgleichen(eintrag.dokument);
    const zeile = quelle.split('\n').length - 1;
    return this.dienst.fragen<T>(`textDocument/${was}`, {
      textDocument: { uri: eintrag.uri },
      position: { line: zeile, character: stelle - (quelle.lastIndexOf('\n') + 1) },
      ...dazu
    });
  }

  private async notebook(panel: NotebookPanel): Promise<void> {
    await panel.context.ready;
    const modell = panel.content.model;
    if (!modell || modell.getMetadata('binf_sql')) {
      return; // Schon wieder geschlossen. SQL versteht der Sprachdienst nicht.
    }
    const pfad = uriPfad(panel.context.path);
    this.anmelden({
      uri: `file:///projekt/${pfad}`,
      notebook: true,
      version: 1,
      stand: null,
      panel,
      teile: () =>
        [...modell.cells]
          .filter(z => z.type === 'code')
          .map(z => ({ uri: `vscode-notebook-cell:/projekt/${pfad}#${z.id}`, modell: z }))
    }, modell.contentChanged);
  }

  private async datei(w: IDocumentWidget<FileEditor>): Promise<void> {
    await w.context.ready;
    if (w.context.path.endsWith('.py')) {
      const uri = `file:///projekt/${uriPfad(w.context.path)}`;
      this.anmelden(
        { uri, notebook: false, version: 1, stand: null, panel: w, teile: () => [{ uri, modell: w.content.model }] },
        w.context.model.contentChanged
      );
    }
  }

  private anmelden(dokument: IDokument, geaendert: NotebookPanel['content']['modelContentChanged'] | any): void {
    this.liste.add(dokument);
    this.merken(dokument);
    this.beobachten(dokument);
    const bald = () => {
      this.merken(dokument);
      clearTimeout(this.uhr);
      this.uhr = window.setTimeout(() => void this.los.then(() => this.dienst.bereit()).then(() => this.liste.forEach(d => this.abgleichen(d))), 250);
    };
    geaendert.connect(bald);
    dokument.panel.disposed.connect(() => {
      this.liste.delete(dokument);
      this.schliessen(dokument);
    });
    void this.eigeneModule((dokument.panel.context as any).path);
    bald();
  }

  /** Startet den Sprachdienst, sobald Python bereit ist. Auf Handys und Tablets erst, wenn sich der Code ändert. */
  private beobachten(d: IDokument): void {
    const code = () => d.teile().map(t => text(t.modell)).join('\n');
    const anfang = code();
    const { panel } = d;
    const beiAenderung = () => {
      if (code() !== anfang) {
        panel.context.model.contentChanged.disconnect(beiAenderung);
        this.losgehen();
      }
    };
    panel.context.model.contentChanged.connect(beiAenderung);
    if (matchMedia('(pointer: coarse)').matches) {
      return;
    }
    if (!d.notebook) {
      this.losgehen();
      return;
    }
    const { sessionContext } = panel as NotebookPanel;
    const beiStatus = () => {
      if (sessionContext.session?.kernel?.status === 'idle') {
        sessionContext.statusChanged.disconnect(beiStatus);
        this.losgehen();
      }
    };
    sessionContext.statusChanged.connect(beiStatus);
    beiStatus();
  }

  private merken(dokument: IDokument): void {
    for (const { uri, modell } of dokument.teile()) {
      this.uris.set(modell, { uri, dokument });
    }
  }

  private abgleichen(d: IDokument): void {
    const teile = d.teile().map(t => [t.uri, text(t.modell)] as const);
    const neu = new Map(teile);
    void this.dienst.pakete([...neu.values()].join('\n'));
    const alt = d.stand;
    d.stand = neu;
    if (!alt || [...alt.keys()].join() !== [...neu.keys()].join()) {
      // Zellen kamen dazu, fielen weg oder wurden verschoben: neu anmelden ist am einfachsten.
      if (alt) {
        this.schliessen(d, alt);
      }
      const dokumente = teile.map(([uri, t]) => ({ uri, languageId: 'python', version: ++d.version, text: t }));
      if (d.notebook) {
        this.dienst.melden('notebookDocument/didOpen', {
          notebookDocument: {
            uri: d.uri,
            notebookType: 'jupyter-notebook',
            version: ++d.version,
            cells: teile.map(([uri]) => ({ kind: 2, document: uri }))
          },
          cellTextDocuments: dokumente
        });
      } else {
        this.dienst.melden('textDocument/didOpen', { textDocument: dokumente[0] });
      }
      return;
    }
    const anders = teile.filter(([uri, t]) => alt.get(uri) !== t);
    if (!anders.length) {
      return;
    }
    const textContent = anders.map(([uri, t]) => ({ document: { uri, version: ++d.version }, changes: [{ text: t }] }));
    if (d.notebook) {
      this.dienst.melden('notebookDocument/didChange', {
        notebookDocument: { uri: d.uri, version: ++d.version },
        change: { cells: { textContent } }
      });
    } else {
      this.dienst.melden('textDocument/didChange', {
        textDocument: textContent[0].document,
        contentChanges: textContent[0].changes
      });
    }
  }

  private schliessen(d: IDokument, stand = d.stand): void {
    if (!stand) {
      return;
    }
    if (d.notebook) {
      this.dienst.melden('notebookDocument/didClose', {
        notebookDocument: { uri: d.uri },
        cellTextDocuments: [...stand.keys()].map(uri => ({ uri }))
      });
    } else {
      this.dienst.melden('textDocument/didClose', { textDocument: { uri: d.uri } });
    }
  }

  /** Python-Dateien neben dem Notebook, damit „import meine_datei“ Vorschläge liefert. */
  private async eigeneModule(pfad: string, neu = false): Promise<void> {
    const ordner = pfad.split('/').slice(0, -1).join('/');
    if (this.ordner.has(ordner) && !neu) {
      return;
    }
    this.ordner.add(ordner);
    await this.los;
    await this.dienst.bereit();
    const { content } = await this.contents.get(ordner, { content: true });
    const dateien: Record<string, string> = {};
    for (const eintrag of content as Contents.IModel[]) {
      if (eintrag.type !== 'directory' && eintrag.name.endsWith('.py')) {
        const { content } = await this.contents.get(eintrag.path, { type: 'file', format: 'text' });
        dateien[`/projekt/${eintrag.path}`] = String(content);
      }
    }
    if (Object.keys(dateien).length) {
      this.dienst.dateien(dateien);
    }
  }
}
