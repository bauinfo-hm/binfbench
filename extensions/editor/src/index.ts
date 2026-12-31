import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ICommandPalette, InputDialog, Notification } from '@jupyterlab/apputils';
import type { CodeEditor } from '@jupyterlab/codeeditor';
import { EditorExtensionRegistry, IEditorExtensionRegistry } from '@jupyterlab/codemirror';
import { ICompletionProviderManager } from '@jupyterlab/completer';
import { IEditorTracker } from '@jupyterlab/fileeditor';
import { INotebookTracker, NotebookPanel } from '@jupyterlab/notebook';
import { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import { LabIcon } from '@jupyterlab/ui-components';

import { aufraeumen } from './aufraeumen';
import { Werkbank } from './debugger';
import { IBereich, IOrt, Sprachdienst } from './dienst';
import { Dokumente } from './dokumente';
import { ansicht, EditorHilfen } from './editor';
import { Vorschlaege } from './vorschlaege';

const ID = 'binfbench-editor';

/** Dasselbe Zeichen wie auf dem Knopf „Variablen“ (extension/src/symbole.ts) */
const variablenIcon = new LabIcon({
  name: 'binfbench:variablen',
  svgstr:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" viewBox="0 0 24 24"><path class="jp-icon3" fill="none" stroke="#616161" stroke-width="2.2" d="M3 8l7 8M10 8l-7 8M14 10h7M14 14h7"/></svg>'
});

const plugin: JupyterFrontEndPlugin<void> = {
  id: `${ID}:plugin`,
  description: 'Vorschläge, Hinweise, Aufräumen und Debugger, alles im Browser',
  autoStart: true,
  requires: [IEditorExtensionRegistry, IRenderMimeRegistry],
  optional: [ICompletionProviderManager, INotebookTracker, IEditorTracker, ICommandPalette],
  activate: (
    app: JupyterFrontEnd,
    editoren: IEditorExtensionRegistry,
    rendermime: IRenderMimeRegistry,
    vorschlaege: ICompletionProviderManager | null,
    notebooks: INotebookTracker | null,
    dateien: IEditorTracker | null,
    palette: ICommandPalette | null
  ) => {
    const { commands, shell } = app;
    const dienst = new Sprachdienst();
    const dokumente = new Dokumente(dienst, app.serviceManager.contents, notebooks, dateien);
    const hilfen = new EditorHilfen(dokumente, dienst, rendermime);

    editoren.addExtension({
      name: ID,
      factory: ({ model }) =>
        (model as any).type === 'markdown' || (model as any).type === 'raw'
          ? null
          : EditorExtensionRegistry.createImmutableExtension(hilfen.erweiterung(model))
    });
    vorschlaege?.registerProvider(new Vorschlaege(dokumente, dienst, rendermime));

    const befehl = (name: string, label: string, caption: string, execute: () => unknown) => {
      commands.addCommand(`${ID}:${name}`, {
        label, caption, execute,
        describedBy: { args: { type: 'object', properties: {} } }
      });
      palette?.addItem({ command: `${ID}:${name}`, category: 'BINF Bench' });
    };
    const info = (text: string) => Notification.info(text, { autoClose: 5000 });

    /** Der Editor, in dem gerade der Cursor steht */
    const hier = (): { modell: CodeEditor.IModel; stelle: number } | null => {
      const modell =
        shell.currentWidget instanceof NotebookPanel
          ? notebooks?.activeCell?.model
          : dateien?.currentWidget?.content.model;
      const view = modell && ansicht(modell);
      return view ? { modell, stelle: view.state.selection.main.head } : null;
    };

    // ---- Zur Definition springen -------------------------------------------------
    hilfen.springen = async (modell, stelle) => {
      const [ziel] = (await dokumente.fragen<{ uri: string; range: IBereich }[]>(modell, 'definition', stelle)) ?? [];
      const fund = ziel && dokumente.finden(ziel.uri);
      if (!fund) {
        info(ziel ? 'Das gehört zu Python oder zu einem Paket. Zeig mit der Maus darauf, um die Erklärung zu sehen.'
          : 'Dazu habe ich keine Stelle gefunden, an der es angelegt wird.');
        return;
      }
      shell.activateById(fund.panel.id);
      if (fund.panel instanceof NotebookPanel) {
        const { content } = fund.panel;
        const nummer = content.widgets.findIndex(w => w.model === fund.modell);
        content.activeCellIndex = nummer;
        await content.scrollToItem(nummer, 'smart');
        content.mode = 'edit';
      }
      const view = ansicht(fund.modell);
      if (view) {
        view.dispatch({
          selection: { anchor: ort(view.state.doc, ziel.range.start), head: ort(view.state.doc, ziel.range.end) },
          scrollIntoView: true
        });
        view.focus();
      }
    };
    befehl('definition', 'Zur Definition springen', 'Zeigt die Stelle, an der dieser Name angelegt wird (Strg+Klick)', () => {
      const h = hier();
      return h && hilfen.springen(h.modell, h.stelle);
    });

    // ---- Umbenennen ----------------------------------------------------------------
    befehl('umbenennen', 'Überall umbenennen …', 'Ändert den Namen an allen Stellen im Notebook', async () => {
      const h = hier();
      const wort = h && ansicht(h.modell)?.state.wordAt(h.stelle);
      if (!h || !wort) {
        info('Setz den Cursor zuerst auf den Namen, den du ändern willst.');
        return;
      }
      const alt = h.modell.sharedModel.getSource().slice(wort.from, wort.to);
      const { button, value } = await InputDialog.getText({
        title: `„${alt}“ überall umbenennen`,
        label: 'Neuer Name',
        text: alt,
        okLabel: 'Umbenennen'
      });
      const neu = value?.trim();
      if (!button.accept || !neu || neu === alt) {
        return;
      }
      if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(neu)) {
        info('Ein Name darf nur Buchstaben, Ziffern und _ enthalten und nicht mit einer Ziffer beginnen.');
        return;
      }
      const antwort = await dokumente.fragen(h.modell, 'rename', h.stelle, { newName: neu });
      const stellen = (antwort?.documentChanges ?? []).map((a: any) => ({ fund: dokumente.finden(a.textDocument.uri), edits: a.edits }));
      if (!stellen.length || stellen.some((s: any) => !s.fund)) {
        info(`„${alt}“ lässt sich hier nicht umbenennen. Es gehört wahrscheinlich zu Python oder zu einem Paket.`);
        return;
      }
      let anzahl = 0;
      for (const { fund, edits } of stellen) {
        const text = fund.modell.sharedModel;
        const zeilen = text.getSource().split('\n');
        const wo = ({ line, character }: IOrt) => zeilen.slice(0, line).join('\n').length + (line ? 1 : 0) + character;
        const aenderungen = edits.map((e: any) => [wo(e.range.start), wo(e.range.end), e.newText]);
        aenderungen.sort((a: number[], b: number[]) => b[0] - a[0]);
        text.transact(() => aenderungen.forEach(([von, bis, neu]: any) => text.updateSource(von, bis, neu)));
        anzahl += edits.length;
      }
      info(`An ${anzahl} ${anzahl === 1 ? 'Stelle' : 'Stellen'} geändert.`);
    });

    // ---- Aufräumen -------------------------------------------------------------------
    befehl('aufraeumen', 'Code aufräumen', 'Bringt Abstände, Einrückungen und lange Zeilen in eine gut lesbare Form', async () => {
      const notebook = shell.currentWidget instanceof NotebookPanel ? shell.currentWidget.content : null;
      const datei = dateien?.currentWidget?.context.path.endsWith('.py') ? dateien.currentWidget.content.model : null;
      const modelle = notebook ? [...notebook.model!.cells].filter(z => z.type === 'code') : datei ? [datei] : [];
      let geaendert = 0;
      const kaputt: number[] = [];
      for (const [i, modell] of modelle.entries()) {
        const vorher = modell.sharedModel.getSource();
        const neu = await aufraeumen(vorher);
        if (neu === null) {
          kaputt.push(i + 1);
        } else if (neu !== vorher.trimEnd()) {
          ersetzen(modell, neu);
          geaendert++;
        }
      }
      if (kaputt.length) {
        Notification.warning(
          notebook
            ? `Codezelle ${kaputt.join(', ')} enthält noch einen Schreibfehler und blieb deshalb, wie sie war.`
            : 'Die Datei enthält noch einen Schreibfehler und blieb deshalb, wie sie war.',
          { autoClose: 8000 }
        );
      } else {
        info(geaendert ? 'Code aufgeräumt. Mit Strg+Z machst du es rückgängig.' : 'Der Code ist schon aufgeräumt.');
      }
    });
    for (const selector of ['.jp-Notebook', '.jp-FileEditor']) {
      commands.addKeyBinding({ command: `${ID}:aufraeumen`, keys: ['Shift Alt F'], selector });
      commands.addKeyBinding({ command: `${ID}:umbenennen`, keys: ['F2'], selector });
    }

    // ---- Variablen und Debugger ---------------------------------------------------------
    if (notebooks) {
      const zeigen = () => {
        // In der Notebook-Ansicht würde ein zweites Aktivieren die Leiste wieder schließen.
        if (!werkbank.isVisible) {
          shell.activateById(werkbank.id);
        }
      };
      const werkbank: Werkbank = new Werkbank(notebooks, zeigen);
      werkbank.title.icon = variablenIcon;
      werkbank.title.caption = 'Variablen und Debugger';
      shell.add(werkbank, 'right', { rank: 100 });
      befehl('debuggen', 'Debuggen', 'Führt die gewählte Zelle Zeile für Zeile aus', () => werkbank.debuggen());
      befehl('variablen', 'Variablen anzeigen', 'Zeigt alle Variablen mit ihrem Wert', zeigen);
    }
  }
};

function ort(doc: { lines: number; length: number; line(n: number): { from: number; to: number } }, o: IOrt): number {
  return o.line < doc.lines ? Math.min(doc.line(o.line + 1).from + o.character, doc.line(o.line + 1).to) : doc.length;
}

/** Ersetzt nur den Teil, der sich unterscheidet. Cursor und Haltepunkte bleiben so möglichst an ihrem Platz. */
function ersetzen(modell: CodeEditor.IModel, neu: string): void {
  const text = modell.sharedModel;
  const alt = text.getSource();
  let von = 0;
  while (von < alt.length && von < neu.length && alt[von] === neu[von]) {
    von++;
  }
  let hinten = 0;
  while (hinten < alt.length - von && hinten < neu.length - von && alt[alt.length - 1 - hinten] === neu[neu.length - 1 - hinten]) {
    hinten++;
  }
  text.updateSource(von, alt.length - hinten, neu.slice(von, neu.length - hinten));
}

export default plugin;
