import { ILayoutRestorer, type JupyterFrontEnd, type JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ICommandPalette, InputDialog, showErrorMessage, WidgetTracker } from '@jupyterlab/apputils';
import { CodeEditorWrapper, IEditorServices } from '@jupyterlab/codeeditor';
import type { CodeMirrorEditor } from '@jupyterlab/codemirror';
import { PathExt } from '@jupyterlab/coreutils';
import { IDocumentManager } from '@jupyterlab/docmanager';
import { ABCWidgetFactory, DocumentRegistry, DocumentWidget } from '@jupyterlab/docregistry';
import { IDefaultFileBrowser } from '@jupyterlab/filebrowser';
import { INotebookTracker } from '@jupyterlab/notebook';
import { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import { LabIcon } from '@jupyterlab/ui-components';

import { Arbeitsplatz, DB_DATEI, freierPfad } from './arbeitsplatz.ts';
import { Datenbank } from './datenbank.ts';
import { SqlEditor } from './editor.ts';
import { sqlLektionen } from './lektion.ts';
import { kopfzeile } from './texte.ts';

const ID = 'binfbench-sql';
const datenbankIcon = new LabIcon({
  name: 'binfbench:datenbank',
  svgstr:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" viewBox="0 0 24 24"><g class="jp-icon3" fill="none" stroke="#616161" stroke-width="2"><ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v13c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-13M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/></g></svg>'
});

type Dokument = DocumentWidget<Arbeitsplatz>;

class Fabrik extends ABCWidgetFactory<Dokument> {
  constructor(optionen: DocumentRegistry.IWidgetFactoryOptions<Dokument>, private bauen: (context: DocumentRegistry.Context) => Arbeitsplatz) {
    super(optionen);
  }

  protected createNewWidget(context: DocumentRegistry.Context): Dokument {
    const widget = new DocumentWidget({ content: this.bauen(context), context });
    widget.toolbar.hide();
    widget.title.icon = datenbankIcon;
    return widget;
  }
}

const plugin: JupyterFrontEndPlugin<void> = {
  id: `${ID}:plugin`,
  description: 'SQL als eigenes Dokument und eine Ansicht für SQLite-Datenbanken',
  autoStart: true,
  requires: [IDocumentManager, IEditorServices],
  optional: [ICommandPalette, IDefaultFileBrowser, ILayoutRestorer, INotebookTracker, IRenderMimeRegistry],
  activate: (
    app: JupyterFrontEnd,
    docs: IDocumentManager,
    dienste: IEditorServices,
    palette: ICommandPalette | null,
    dateien: IDefaultFileBrowser | null,
    restorer: ILayoutRestorer | null,
    notebooks: INotebookTracker | null,
    mime: IRenderMimeRegistry | null
  ) => {
    if (notebooks && mime) {
      sqlLektionen(app, docs, notebooks, mime, datenbankIcon);
    }
    const { commands, docRegistry, shell } = app;

    /** Legt ein SQL-Dokument an und öffnet es. Mit Datenbank steht sie schon in der ersten Zeile. */
    const neu = async (datenbank?: string): Promise<void> => {
      const pfad = datenbank
        ? `${datenbank.slice(0, -PathExt.extname(datenbank).length)}.sql`
        : PathExt.join(dateien?.model.path ?? '', 'Abfragen.sql');
      const vorhanden = datenbank && (await docs.services.contents.get(pfad, { content: false }).catch(() => null));
      const ziel = vorhanden ? pfad : await freierPfad(docs, pfad);
      if (!vorhanden) {
        const content = datenbank ? kopfzeile('', PathExt.basename(datenbank)).insert : '';
        await docs.services.contents.save(ziel, { type: 'file', format: 'text', name: PathExt.basename(ziel), path: ziel, content });
      }
      await commands.execute('docmanager:open', { path: ziel });
    };

    /** Fragt nach dem Namen und legt die Datei im geöffneten Ordner an. */
    const anlegen = async (art: 'sql' | 'db'): Promise<void> => {
      const { button, value } = await InputDialog.getText({
        title: art === 'sql' ? 'Neue SQL-Datei' : 'Neue Datenbank',
        label: art === 'sql' ? 'Name der Datei, in der du SQL schreibst' : 'Name der Datei, in der die Tabellen liegen',
        text: art === 'sql' ? 'Abfragen.sql' : 'Datenbank.db',
        selectionRange: art === 'sql' ? 8 : 9,
        okLabel: 'Anlegen',
        cancelLabel: 'Abbrechen'
      });
      const eingabe = value?.trim().replace(/[\\/:]/g, '_');
      if (!button.accept || !eingabe) {
        return;
      }
      const passt = art === 'sql' ? /\.sql$/i : DB_DATEI;
      const pfad = await freierPfad(docs, PathExt.join(dateien?.model.path ?? '', passt.test(eingabe) ? eingabe : `${eingabe}.${art}`));
      if (art === 'sql') {
        await docs.services.contents.save(pfad, { type: 'file', format: 'text', name: PathExt.basename(pfad), path: pfad, content: '' });
      } else {
        const db = Datenbank.holen(docs.services.contents, pfad);
        await db.anlegen().finally(() => db.freigeben());
      }
      await commands.execute('docmanager:open', { path: pfad });
    };

    const mitEditor = (context: DocumentRegistry.Context): Arbeitsplatz => {
      const wrapper = new CodeEditorWrapper({
        model: context.model as unknown as DocumentRegistry.ICodeModel,
        factory: dienste.factoryService.newDocumentEditor,
        editorOptions: { config: { lineNumbers: true, lineWrap: true, autoClosingBrackets: true, scrollPastEnd: false } }
      });
      wrapper.addClass('binf-sql-editor');
      const sql = new SqlEditor((wrapper.editor as CodeMirrorEditor).editor, { ausfuehren: weiter => void platz.ausfuehren(weiter) });
      const platz = new Arbeitsplatz({ docs, context, sqlOeffnen: neu, editor: { widget: wrapper, sql: () => sql } });
      return platz;
    };
    const ohneEditor = (context: DocumentRegistry.Context) => new Arbeitsplatz({ docs, context, sqlOeffnen: neu });

    docRegistry.addFileType({ name: 'sql', displayName: 'SQL', extensions: ['.sql'], mimeTypes: ['text/plain'], icon: datenbankIcon });
    docRegistry.addFileType({
      name: 'sqlite', displayName: 'Datenbank', extensions: ['.db', '.db3', '.sqlite', '.sqlite3'],
      mimeTypes: ['application/vnd.sqlite3'], fileFormat: 'base64', icon: datenbankIcon
    });
    // So heißt die Datei in den meisten Anleitungen zu TinyDB. Andere JSON-Dateien gehen über „Öffnen mit“.
    docRegistry.addFileType({
      name: 'tinydb', displayName: 'TinyDB', extensions: [], pattern: '^(.*[_-])?(tiny)?db\\.json$', mimeTypes: ['application/json'], fileFormat: 'text', icon: datenbankIcon
    });

    const offene = new WidgetTracker<Dokument>({ namespace: ID });
    const fabriken = [
      new Fabrik({ name: 'SQL', label: 'SQL mit Datenbank', modelName: 'text', fileTypes: ['sql'], defaultFor: ['sql'] }, mitEditor),
      new Fabrik({ name: 'Datenbank', label: 'Datenbank', modelName: 'base64', fileTypes: ['sqlite'], defaultFor: ['sqlite'], readOnly: true }, ohneEditor),
      new Fabrik({ name: 'TinyDB', label: 'TinyDB als Tabellen', modelName: 'text', fileTypes: ['tinydb', 'json'], defaultFor: ['tinydb'], readOnly: true }, ohneEditor)
    ];
    const fabrikVon = new WeakMap<Dokument, string>();
    for (const fabrik of fabriken) {
      docRegistry.addWidgetFactory(fabrik);
      fabrik.widgetCreated.connect((_, widget) => {
        fabrikVon.set(widget, fabrik.name);
        widget.context.pathChanged.connect(() => void offene.save(widget));
        void offene.add(widget);
      });
    }
    // Nach dem Neuladen der Seite sind die Tabs wieder da.
    void restorer?.restore(offene, {
      command: 'docmanager:open',
      args: w => ({ path: w.context.path, factory: fabrikVon.get(w)! }),
      name: w => `${fabrikVon.get(w)}:${w.context.path}`
    });
    /** Das SQL-Dokument, das vorn liegt */
    const vorne = (): Arbeitsplatz | null => {
      const w = shell.currentWidget;
      return w instanceof DocumentWidget && w.content instanceof Arbeitsplatz && w.content.hatEditor ? w.content : null;
    };

    const args = { type: 'object', properties: {} } as const;
    commands.addCommand(`${ID}:neu`, {
      label: 'Neue SQL-Datei',
      caption: 'SQL schreiben und mit einer Datenbank arbeiten',
      icon: datenbankIcon,
      describedBy: { args },
      execute: () => neu().catch(fehler => showErrorMessage('Neue SQL-Datei', fehler))
    });
    // Rechtsklick in der Dateiliste, direkt unter „Neues Notebook“
    ([['sql', 'Neue SQL-Datei'], ['db', 'Neue Datenbank']] as const).forEach(([art, label], i) => {
      const command = `${ID}:neu-${art}`;
      commands.addCommand(command, {
        label,
        icon: datenbankIcon,
        describedBy: { args },
        execute: () => anlegen(art).catch(fehler => showErrorMessage(label, fehler))
      });
      app.contextMenu.addItem({ command, selector: '.jp-DirListing-content', rank: 52.1 + i / 10 });
      palette?.addItem({ command, category: 'BINF Bench' });
    });
    commands.addCommand(`${ID}:ausfuehren`, {
      label: 'SQL-Anweisung ausführen',
      describedBy: { args },
      isEnabled: () => !!vorne(),
      execute: () => vorne()?.ausfuehren(true)
    });
    shell.currentChanged?.connect(() => commands.notifyCommandChanged(`${ID}:ausfuehren`));
    palette?.addItem({ command: `${ID}:ausfuehren`, category: 'BINF Bench' });
  }
};

export default plugin;
