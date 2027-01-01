import { ILayoutRestorer, type JupyterFrontEnd, type JupyterFrontEndPlugin } from '@jupyterlab/application';
import { Dialog, ICommandPalette, Notification, showDialog, showErrorMessage, WidgetTracker } from '@jupyterlab/apputils';
import { PathExt } from '@jupyterlab/coreutils';
import { IDocumentManager } from '@jupyterlab/docmanager';
import { ABCWidgetFactory, type DocumentRegistry, DocumentWidget } from '@jupyterlab/docregistry';
import { INotebookTracker, type NotebookPanel } from '@jupyterlab/notebook';
import { LabIcon } from '@jupyterlab/ui-components';
import { Widget } from '@lumino/widgets';

import { Ablauf } from './ablauf.ts';
import { el, knopf } from './bau.ts';
import { LektionSeite } from './bearbeiten.ts';
import { entwurf, type IArbeit, lesen, MERKMAL, notebookAus, schreiben, textAus, verloren, zusammenbauen } from './format.ts';
import { beiWechsel, istDozent, schalten } from './dozent.ts';
import { kannLive, Teilnahme } from './teilnehmen.ts';
import { istSql, notebookAusSql, quelleZu } from './sql.ts';
import { Vorfuehrung } from './vorfuehren.ts';

const ID = 'binfbench-lektion';
const symbol = new LabIcon({
  name: 'binfbench:lektion',
  svgstr: '<svg xmlns="http://www.w3.org/2000/svg" width="16" viewBox="0 0 24 24"><g class="jp-icon3" fill="none" stroke="#616161" stroke-width="2"><path d="M3 4h18v12H3zM12 16v4M8 21l4-3 4 3M10 7.500v5l4-2.500z"/></g></svg>'
});

type Dokument = DocumentWidget<LektionSeite>;
/** Notebook oder SQL-Datei, zu der es eine Lektion geben kann */
type Quelle = DocumentWidget<Widget>;

class Fabrik extends ABCWidgetFactory<Dokument> {
  constructor(optionen: DocumentRegistry.IWidgetFactoryOptions<Dokument>, private bauen: (context: DocumentRegistry.Context) => LektionSeite) {
    super(optionen);
  }
  protected createNewWidget(context: DocumentRegistry.Context): Dokument {
    const widget = new DocumentWidget({ content: this.bauen(context), context });
    widget.toolbar.hide();
    widget.title.icon = symbol;
    return widget;
  }
}

const plugin: JupyterFrontEndPlugin<void> = {
  id: `${ID}:plugin`,
  description: 'Notebooks als geführte Lektion durchgehen und vorführen',
  autoStart: true,
  requires: [IDocumentManager, INotebookTracker],
  optional: [ICommandPalette, ILayoutRestorer],
  activate: (app: JupyterFrontEnd, docs: IDocumentManager, notebooks: INotebookTracker, palette: ICommandPalette | null, restorer: ILayoutRestorer | null) => {
    const { commands, docRegistry, shell } = app;
    const { contents } = docs.services;

    const gibtEs = async (pfad: string): Promise<boolean> => {
      const ordner = await contents.get(PathExt.dirname(pfad), { content: true });
      return (ordner.content as { name: string }[]).some(d => d.name === PathExt.basename(pfad));
    };
    const vorfuehren = (panel: NotebookPanel, zweiBildschirme: boolean) => {
      const ablauf = Ablauf.von(panel);
      if (ablauf) {
        if (ablauf.aus) {
          ablauf.schalten(false);
        }
        void Vorfuehrung.starten(app, ablauf, zweiBildschirme);
      }
    };
    const einrichten = (panel: NotebookPanel) => {
      if (!panel.isDisposed && !Ablauf.von(panel) && panel.context.model.getMetadata(MERKMAL)?.schritte) {
        new Ablauf(app, panel, () => Vorfuehrung.beenden(), zwei => vorfuehren(panel, zwei));
      }
    };

    /** Öffnet das Arbeits-Notebook zur Lektion und legt es beim ersten Mal an. */
    const starten = async (pfad: string, beamer: false | 'eins' | 'zwei'): Promise<void> => {
      const lektion = lesen(textAus(await contents.get(pfad, { content: true, type: 'file', format: 'text' })));
      const quelle = await quelleZu(contents, PathExt.dirname(pfad), lektion);
      const weg = verloren(lektion, quelle);
      if (weg.length && istDozent()) {
        Notification.warning(`${weg.length === 1 ? 'Eine Zelle' : `${weg.length} Zellen`} der Lektion gibt es in „${lektion.notebook}“ nicht mehr (Schritt ${[...new Set(weg.map(w => w.schritt))].join(', ')}). Unter „Bearbeiten“ wählst du sie neu.`, { autoClose: 12000 });
      }
      const neu = zusammenbauen(lektion, quelle, () => crypto.randomUUID().slice(0, 13));
      // Eigene Datei für die Vorführung, damit sie den eigenen Lernstand nicht überschreibt.
      const ziel = pfad.replace(/\.lektion$/, beamer ? '_vorfuehrung.ipynb' : '_meine_lektion.ipynb');
      let anlegen = true;
      if (await gibtEs(ziel)) {
        const alt = notebookAus(await contents.get(ziel, { content: true, type: 'notebook' })).metadata?.[MERKMAL] as IArbeit | undefined;
        const veraltet = !!alt && alt.fassung !== (neu.metadata[MERKMAL] as unknown as IArbeit).fassung;
        const { button } = await showDialog({
          title: beamer ? 'Vorführung fortsetzen?' : 'Lektion fortsetzen?',
          body: veraltet
            ? 'Die Lektion wurde inzwischen geändert. Wenn du neu beginnst, bekommst du die neue Fassung. Dein bisheriger Stand bleibt als Datei daneben.'
            : `Du warst zuletzt bei Schritt ${Math.min((alt?.schritt ?? 0) + 1, lektion.schritte.length)}. Wenn du neu beginnst, bleibt dein bisheriger Stand als Datei daneben.`,
          buttons: [Dialog.cancelButton({ label: 'Abbrechen' }), Dialog.warnButton({ label: 'Neu beginnen' }), Dialog.okButton({ label: 'Fortsetzen' })],
          defaultButton: 2
        });
        if (!button.accept) {
          return;
        }
        anlegen = button.label === 'Neu beginnen';
        if (anlegen) {
          const offen = docs.findWidget(ziel);
          if (offen) {
            await docs.contextForWidget(offen)?.save();
            await docs.closeFile(ziel);
          }
          const zeit = new Date().toLocaleString('sv').replace(/[: ]/g, '-');
          await contents.rename(ziel, ziel.replace(/\.ipynb$/, `_bis_${zeit}.ipynb`));
        }
      }
      if (anlegen) {
        await contents.save(ziel, { type: 'notebook', format: 'json', name: PathExt.basename(ziel), path: ziel, content: neu });
      }
      const panel = (await commands.execute('docmanager:open', { path: ziel, factory: 'Notebook' })) as NotebookPanel;
      await panel.context.ready;
      await panel.revealed;
      einrichten(panel);
      if (beamer) {
        vorfuehren(panel, beamer === 'zwei');
      }
    };
    const sicherStarten = (pfad: string, beamer: false | 'eins' | 'zwei') => starten(pfad, beamer).catch(fehler => {
      console.error(fehler);
      return showErrorMessage('Lektion starten', fehler as Error);
    });

    // ---- Datei -------------------------------------------------------------------------
    docRegistry.addFileType({ name: 'lektion', displayName: 'Lektion', extensions: ['.lektion'], mimeTypes: ['application/json'], fileFormat: 'text', contentType: 'file', icon: symbol });
    const fabrik = new Fabrik({ name: 'Lektion', label: 'Lektion', modelName: 'text', fileTypes: ['lektion'], defaultFor: ['lektion'] },
      context => new LektionSeite(context, contents, beamer => sicherStarten(context.path, beamer)));
    docRegistry.addWidgetFactory(fabrik);
    const offene = new WidgetTracker<Dokument>({ namespace: ID });
    fabrik.widgetCreated.connect((_, widget) => {
      widget.context.pathChanged.connect(() => void offene.save(widget));
      void offene.add(widget);
    });
    void restorer?.restore(offene, { command: 'docmanager:open', args: w => ({ path: w.context.path, factory: 'Lektion' }), name: w => w.context.path });

    // ---- Notebooks -----------------------------------------------------------------------
    /** Gibt es zu einem Notebook eine Lektion, sehen Lehrende das darüber. */
    const hinweis = async (panel: Quelle) => {
      const pfad = panel.context.path.replace(/\.(ipynb|sql)$/i, '.lektion');
      if (!istDozent() || !(await gibtEs(pfad).catch(() => false)) || !istDozent() || panel.isDisposed || Ablauf.von(panel as NotebookPanel) || [...panel.contentHeader.children()].some(w => w.hasClass('binf-lektion-hinweis'))) {
        return;
      }
      const zeile = new Widget();
      zeile.addClass('binf-lektion-kopf');
      zeile.addClass('binf-lektion-hinweis');
      zeile.node.append(el('span', '', istSql(panel.context.path) ? 'Zu dieser SQL-Datei gibt es eine Lektion.' : 'Zu diesem Notebook gibt es eine Lektion.'),
        el('div', 'binf-lektion-rechts', knopf('Lektion öffnen', () => commands.execute('docmanager:open', { path: pfad }))));
      panel.contentHeader.insertWidget(0, zeile);
    };
    const beobachten = (panel: NotebookPanel) => {
      void panel.context.ready.then(() => {
        if (panel.isDisposed) {
          return;
        }
        if (panel.context.model.getMetadata(MERKMAL)) {
          void app.restored.then(() => einrichten(panel));
        } else {
          void hinweis(panel);
        }
      });
    };
    notebooks.forEach(beobachten);
    notebooks.widgetAdded.connect((_, panel) => beobachten(panel));

    const vorne = (): Quelle | null => {
      const panel = notebooks.currentWidget;
      if (panel && panel === shell.currentWidget) {
        return Ablauf.von(panel) ? null : panel;
      }
      const w = shell.currentWidget;
      return w instanceof DocumentWidget && istSql(w.context.path) ? (w as Quelle) : null;
    };
    commands.addCommand(`${ID}:erstellen`, {
      label: () => (vorne() && istSql(vorne()!.context.path) ? 'Lektion zu dieser SQL-Datei …' : 'Lektion zu diesem Notebook …'),
      caption: 'Legt fest, in welchen Schritten man durch die Datei geht, zum Üben und zum Vorführen',
      icon: symbol,
      describedBy: { args: { type: 'object', properties: {} } },
      isVisible: () => istDozent() && !!vorne(),
      isEnabled: () => !!vorne(),
      execute: async () => {
        const panel = vorne()!;
        try {
          if (panel.context.model.dirty) {
            await panel.context.save();
          }
          const sql = istSql(panel.context.path);
          const pfad = panel.context.path.replace(/\.(ipynb|sql)$/i, '.lektion');
          if (!(await gibtEs(pfad))) {
            const vorschlag = entwurf(sql ? notebookAusSql(panel.context.model.toString(), PathExt.basename(panel.context.path)) : (panel.context.model.toJSON() as any), panel.context.path);
            await contents.save(pfad, { type: 'file', format: 'text', name: PathExt.basename(pfad), path: pfad, content: schreiben(vorschlag) });
          }
          const widget = (await commands.execute('docmanager:open', { path: pfad })) as Dokument;
          widget.content.bearbeitenZeigen();
          void hinweis(panel);
        } catch (fehler) {
          await showErrorMessage('Lektion erstellen', fehler as Error);
        }
      }
    });
    let meldung = '-';
    commands.addCommand(`${ID}:dozent`, {
      label: () => (istDozent() ? 'Dozentenmodus ausschalten' : 'Dozentenmodus einschalten'),
      caption: () => (istDozent() ? 'Zeigt die BINF Bench so, wie Studierende sie sehen' : 'Für Lehrende: Lektionen erstellen und vorführen'),
      describedBy: { args: { type: 'object', properties: {} } },
      execute: () => {
        schalten(!istDozent());
        Notification.dismiss(meldung); // sonst stehen „an“ und „aus“ übereinander
        meldung = Notification.info(istDozent()
          ? 'Dozentenmodus ist an. Öffne ein Notebook oder eine SQL-Datei und wähle „Mehr“, „Lektion zu …“, oder öffne eine Lektion.'
          : 'Dozentenmodus ist aus. Du siehst jetzt, was Studierende sehen. Unter „Mehr“ schaltest du ihn wieder ein.', { autoClose: 8000 });
      }
    });
    beiWechsel(() => {
      [`${ID}:erstellen`, `${ID}:dozent`].forEach(id => commands.notifyCommandChanged(id));
      if (!istDozent()) {
        Vorfuehrung.beenden();
      }
      [...shell.widgets('main')].filter((w): w is Quelle => w instanceof DocumentWidget && /\.(ipynb|sql)$/i.test(w.context.path)).forEach(panel => {
        [...panel.contentHeader.children()].filter(w => w.hasClass('binf-lektion-hinweis')).forEach(w => w.dispose());
        void hinweis(panel);
      });
    });
    if (kannLive()) {
      const geaendert = () => [`${ID}:live`, `${ID}:live-zeigen`].forEach(id => commands.notifyCommandChanged(id));
      // Knopf oben in der Leiste, auf dem Handy unten
      commands.addCommand(`${ID}:live-zeigen`, {
        label: 'Live-Runde',
        describedBy: { args: { type: 'object', properties: {} } },
        execute: () => Teilnahme.oeffnen(app, geaendert)
      });
      commands.addCommand(`${ID}:live`, {
        label: () => (Teilnahme.laeuft ? 'Live-Runde verlassen' : 'An einer Live-Runde teilnehmen'),
        caption: 'In der Vorlesung abstimmen und Rückmeldung geben, mit der ID vom Beamer',
        describedBy: { args: { type: 'object', properties: {} } },
        execute: () => (Teilnahme.laeuft ? Teilnahme.verlassen() : Teilnahme.oeffnen(app, geaendert))
      });
      palette?.addItem({ command: `${ID}:live`, category: 'BINF Bench' });
      void app.restored.then(() => Teilnahme.fortsetzen(app, geaendert));
    }
    palette?.addItem({ command: `${ID}:dozent`, category: 'BINF Bench' });
    palette?.addItem({ command: `${ID}:erstellen`, category: 'BINF Bench' });
    shell.currentChanged?.connect(() => {
      commands.notifyCommandChanged(`${ID}:erstellen`);
      const w = vorne();
      if (w && istSql(w.context.path)) {
        void hinweis(w);
      }
    });
  }
};

export default plugin;
