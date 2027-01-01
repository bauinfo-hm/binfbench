/**
 * SQL in Lektionen: Das Arbeitsdokument einer Lektion trägt `binf_sql` in den Metadaten. Seine Zellen sind reines SQL und
 * laufen in derselben Datenbank wie SQL-Dokumente, ohne Python. Die Lektion spricht über den Befehl „binfbench-sql:lektion“
 * mit dieser Seite, siehe extensions/lektion/src/sql.ts.
 */
import type { JupyterFrontEnd } from '@jupyterlab/application';
import { CodeCell, type ICodeCellModel } from '@jupyterlab/cells';
import type { CodeMirrorEditor } from '@jupyterlab/codemirror';
import { PathExt } from '@jupyterlab/coreutils';
import type { IDocumentManager } from '@jupyterlab/docmanager';
import type { INotebookTracker, NotebookPanel } from '@jupyterlab/notebook';
import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import type { LabIcon } from '@jupyterlab/ui-components';
import { Widget } from '@lumino/widgets';

import type { ILauf } from './arbeiter.ts';
import { Bild } from './bild.ts';
import { el } from './bau.ts';
import { Datenbank } from './datenbank.ts';
import { SqlEditor } from './editor.ts';
import { fehlerZeigen, mehrzahl, meldung } from './ergebnis.ts';
import { raster } from './tabelle.ts';
import { teilen } from './teilen.ts';
import { erklaeren, fehlerstelle, type ITabelle, name, type Wert } from './texte.ts';

const MERKMAL = 'binf_sql';
const MIME = 'application/vnd.binf.sql+json';

interface IQuelle {
  /** Name der Datenbank, wie er über den Tabellen steht */
  datenbank: string;
  /** Stand, mit dem die Lektion beginnt, als Base64. Ohne ihn ist sie am Anfang leer. */
  vorlage?: string;
  /** Datei, in der gearbeitet wird. Sie liegt neben dem Dokument. */
  datei?: string;
}
type Feld = string | number | null;
interface IAusgabe {
  ergebnisse: { sql: string; spalten: string[] | null; zeilen: Feld[][]; mehr: boolean; geaendert: number }[];
  fehler?: { text: string; sql: string; mehrere: boolean };
  schema?: ITabelle[];
  /** Die Datenbank ging vorher auf den Stand vor dieser Zelle zurück. */
  zurueck?: boolean;
}

const feld = (w: Wert): Feld => (typeof w === 'bigint' ? (Number.isSafeInteger(Number(w)) ? Number(w) : String(w)) : w instanceof Uint8Array ? `Binärdaten (${w.length} Bytes)` : w);
const bytesAus = (base64: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(base64), z => z.charCodeAt(0));

class Ausgabe extends Widget implements IRenderMime.IRenderer {
  constructor() {
    super();
    this.addClass('binf-sql-zelle');
  }
  async renderModel(model: IRenderMime.IMimeModel): Promise<void> {
    const { ergebnisse = [], fehler, schema = [], zurueck } = (model.data[MIME] ?? {}) as unknown as Partial<IAusgabe>;
    this.node.replaceChildren(
      ...(zurueck ? [el('p', 'binf-sql-zurueck', 'Noch einmal ausgeführt, vom Stand davor aus.')] : []),
      ...ergebnisse.map(e => (e.spalten
        ? el('div', 'binf-sql-block', raster(e.spalten, e.zeilen), el('p', 'binf-sql-anzahl', e.mehr ? `Mehr als ${mehrzahl(e.zeilen.length, 'Zeile', 'Zeilen')}` : e.zeilen.length ? mehrzahl(e.zeilen.length, 'Zeile', 'Zeilen') : 'Keine Zeile passt zu dieser Abfrage.'))
        : el('p', 'binf-sql-ok', meldung(e)))),
      ...(fehler ? [fehlerZeigen(fehler.text, schema, fehler.mehrere ? fehler.sql : null, ergebnisse.length)] : []));
  }
}

/** Ein Dokument mit SQL-Zellen und seine Datenbank */
export class SqlLektion {
  private static alle = new WeakMap<NotebookPanel, SqlLektion>();
  static von(panel: NotebookPanel): SqlLektion | undefined {
    return SqlLektion.alle.get(panel);
  }

  readonly db: Datenbank;
  readonly bild: Bild;
  /** Wird erfüllt, wenn die Datenbank offen ist. true heißt: Sie steht am Anfang, noch ist keine Zelle gelaufen. */
  readonly bereit: Promise<boolean>;
  private editoren = new WeakMap<object, SqlEditor>();
  private nummer = 0;
  private quelle: IQuelle;

  constructor(private panel: NotebookPanel, docs: IDocumentManager, symbol: LabIcon) {
    SqlLektion.alle.set(panel, this);
    const { context, content } = panel;
    this.quelle = { ...(context.model.getMetadata(MERKMAL) as IQuelle) };
    const neu = !this.quelle.datei;
    // Nur ein Dateiname, nie ein Weg in einen anderen Ordner
    this.quelle.datei = PathExt.basename(this.quelle.datei || `${PathExt.basename(context.localPath, '.ipynb')}_arbeit.db`);
    if (neu) {
      context.model.setMetadata(MERKMAL, this.quelle as any);
    }
    panel.addClass('binf-sql-lektion');
    // Der Name im Tab bleibt: Ihn zu ändern, benennt in JupyterLab die Datei um.
    panel.title.icon = symbol;
    this.db = Datenbank.holen(docs.services.contents, PathExt.join(PathExt.dirname(context.localPath), this.quelle.datei));
    this.bild = new Bild(this.db, this.quelle.datenbank || this.quelle.datei, content.node, () => docs.openOrReveal(this.db.pfad));
    this.bereit = this.beginnen(neu);
    const geaendert = () => {
      void this.bild.malen();
      for (const z of content.widgets) {
        z instanceof CodeCell && z.editor && this.editoren.get(z.editor)?.schema(this.db.schema);
      }
    };
    this.db.geaendert.connect(geaendert);
    const ausstatten = () => content.widgets.forEach(z => z instanceof CodeCell && void z.ready.then(() => this.editor(z)));
    ausstatten();
    content.model?.cells.changed.connect(() => setTimeout(() => panel.isDisposed || ausstatten()));
    panel.disposed.connect(() => {
      this.db.geaendert.disconnect(geaendert);
      this.db.freigeben();
    });
  }

  private async beginnen(neu: boolean): Promise<boolean> {
    await this.db.abgleichen();
    const frisch = neu || this.db.neu;
    if (frisch) {
      await this.anfang();
    }
    await this.bild.malen();
    return frisch;
  }

  private editor(zelle: CodeCell): SqlEditor | null {
    const e = zelle.isDisposed ? null : zelle.editor;
    if (!e) {
      return null;
    }
    let sql = this.editoren.get(e);
    if (!sql) {
      sql = new SqlEditor((e as CodeMirrorEditor).editor);
      this.editoren.set(e, sql);
      sql.schema(this.db.schema);
    }
    return sql;
  }

  private anfang(): Promise<void> {
    this.bild.vergessen();
    return this.db.setzen(this.quelle.vorlage ? bytesAus(this.quelle.vorlage) : null);
  }

  /** Zurück auf den Stand, mit dem die Lektion beginnt */
  async zuruecksetzen(): Promise<void> {
    await this.bereit;
    await this.anfang();
  }

  /** Siehe ISqlSeite in extensions/lektion/src/sql.ts */
  vorher: ((zelle: CodeCell) => Promise<boolean>) | null = null;

  /** Rechnet in einer eigenen Datenbank im Speicher, die Datei und die Ansicht bleiben unberührt. */
  async probe(codes: string[], fragen: string[] = []) {
    const db = Datenbank.imSpeicher();
    try {
      await db.setzen(this.quelle.vorlage ? bytesAus(this.quelle.vorlage) : null);
      const tafel = (e: { spalten: string[] | null; zeilen: Wert[][] }) => ({ spalten: e.spalten ?? [], zeilen: e.zeilen.map(z => z.map(feld)) });
      const frage = async (sql: string) => {
        const { ergebnisse, fehler } = await db.ausfuehren(teilen(sql), { still: true, grenze: 5000 });
        const e = ergebnisse.filter(x => x.spalten).at(-1);
        return fehler ? erklaeren(fehler.text, db.schema) : e ? tafel(e) : 'Diese Abfrage liefert kein Ergebnis.';
      };
      let letztes: ReturnType<typeof tafel> | null = null;
      let fehlertext: string | null = null;
      for (const code of codes) {
        const { ergebnisse, fehler } = await db.ausfuehren(teilen(code), { still: true, grenze: 5000 });
        const e = ergebnisse.filter(x => x.spalten).at(-1);
        letztes = e ? tafel(e) : null;
        fehlertext = fehler ? erklaeren(fehler.text, db.schema) : null;
      }
      const tabellen: Record<string, ReturnType<typeof tafel>> = {};
      const antworten: (ReturnType<typeof tafel> | string)[] = [];
      for (const t of db.schema) {
        const e = await frage(`SELECT * FROM ${name(t.name)}`);
        tabellen[t.name] = typeof e === 'string' ? { spalten: t.spalten.map(s => s.name), zeilen: [] } : e;
      }
      for (const f of fragen) {
        antworten.push(f ? await frage(f) : '');
      }
      return { fehler: fehlertext, letztes, tabellen, fragen: antworten };
    } finally {
      db.freigeben();
    }
  }

  /** Führt SQL aus, ohne es irgendwo anzuzeigen. */
  async lauf(code: string, grenze = 1000): Promise<ILauf> {
    await this.bereit;
    const lauf = await this.db.ausfuehren(teilen(code), { still: true, grenze });
    this.bild.vergessen();
    return lauf;
  }

  async zelle(zelle: CodeCell, geplant: () => void): Promise<boolean> {
    const model = zelle.model as ICodeCellModel;
    const code = model.sharedModel.getSource();
    const anweisungen = teilen(code);
    const sql = this.editor(zelle);
    sql?.fehlerWeg();
    model.outputs.clear();
    if (!anweisungen.length) {
      model.executionCount = null;
      return true;
    }
    geplant();
    zelle.setPrompt('*');
    await this.bereit;
    let ausgabe: IAusgabe;
    this.bild.ruhe = true;
    try {
      const zurueck = (await this.vorher?.(zelle)) ?? false;
      await this.bild.merken();
      const { ergebnisse, fehler, schema } = await this.db.ausfuehren(anweisungen);
      ausgabe = {
        ...(zurueck ? { zurueck } : {}),
        ergebnisse: ergebnisse.map(({ sql, spalten, zeilen, mehr, geaendert }) => ({ sql, spalten, zeilen: zeilen.map(z => z.map(feld)), mehr, geaendert })),
        ...(fehler ? { fehler: { text: fehler.text, sql: fehler.sql, mehrere: anweisungen.length > 1 }, schema } : {})
      };
      if (fehler && model.sharedModel.getSource() === code) {
        sql?.fehler(fehler.von + (fehler.stelle ?? fehlerstelle(fehler.text, fehler.sql)));
      }
    } catch (fehler) {
      ausgabe = { ergebnisse: [], fehler: { text: (fehler as Error).message, sql: '', mehrere: false } };
    } finally {
      this.bild.ruhe = false;
    }
    if (zelle.isDisposed) {
      return false;
    }
    await this.bild.malen();
    const nr = ++this.nummer;
    model.trusted = true;
    model.outputs.add({
      output_type: 'execute_result', execution_count: nr, metadata: {},
      data: { [MIME]: ausgabe as any, 'text/plain': ausgabe.fehler?.text ?? ausgabe.ergebnisse.map(e => (e.spalten ? [e.spalten, ...e.zeilen].map(z => z.map(w => w ?? 'NULL').join('\t')).join('\n') : meldung(e))).join('\n\n') }
    });
    model.executionCount = nr;
    return !ausgabe.fehler;
  }
}

export function sqlLektionen(app: JupyterFrontEnd, docs: IDocumentManager, notebooks: INotebookTracker, mime: IRenderMimeRegistry, symbol: LabIcon): void {
  mime.addFactory({ safe: true, mimeTypes: [MIME], defaultRank: 0, createRenderer: () => new Ausgabe() });
  const istSql = (panel: NotebookPanel) => !!panel.context.model?.getMetadata(MERKMAL);
  const beobachten = (panel: NotebookPanel) => {
    const { sessionContext, context } = panel;
    // Diese Dokumente brauchen kein Python. Die Sitzung bleibt deshalb aus, entschieden wird, sobald der Inhalt da ist.
    const starten = sessionContext.initialize.bind(sessionContext);
    sessionContext.initialize = async () => (istSql(panel) ? false : starten());
    void context.ready.then(() => {
      if (!panel.isDisposed && istSql(panel) && !SqlLektion.von(panel)) {
        new SqlLektion(panel, docs, symbol);
      }
    });
  };
  notebooks.forEach(beobachten);
  notebooks.widgetAdded.connect((_, panel) => beobachten(panel));

  // Beide Befehle nehmen und geben Objekte dieser Seite. Sie verbinden die Erweiterungen und stehen in keinem Menü.
  app.commands.addCommand('binfbench-sql:lektion', {
    describedBy: { args: {} },
    execute: args => {
      const panel = args.panel as unknown as NotebookPanel;
      return SqlLektion.von(panel) ?? (istSql(panel) ? new SqlLektion(panel, docs, symbol) : null);
    }
  });
  app.commands.addCommand('binfbench-sql:zelle', {
    describedBy: { args: {} },
    execute: args => {
      const zelle = args.zelle as unknown as CodeCell;
      const panel = notebooks.find(p => p.content.widgets.includes(zelle));
      const lektion = panel && ((app.commands.execute('binfbench-sql:lektion', { panel: panel as any }), SqlLektion.von(panel)));
      return lektion ? lektion.zelle(zelle, args.geplant as unknown as () => void) : false;
    }
  });
}
