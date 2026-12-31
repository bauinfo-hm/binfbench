import { Dialog, Notification, showDialog } from '@jupyterlab/apputils';
import { PathExt } from '@jupyterlab/coreutils';
import type { IDocumentManager } from '@jupyterlab/docmanager';
import type { DocumentRegistry } from '@jupyterlab/docregistry';
import { FileDialog } from '@jupyterlab/filebrowser';
import { CommandRegistry } from '@lumino/commands';
import type { Message } from '@lumino/messaging';
import { BoxLayout, Menu, SplitPanel, Widget } from '@lumino/widgets';

import type { IErgebnis, ILauf } from './arbeiter.ts';
import { beschriften, el, knopf } from './bau.ts';
import { BEISPIEL, BEISPIEL_ABFRAGEN } from './beispiel.ts';
import { csvAlsSQL, csvLesen, csvSchreiben, dekodieren } from './csv.ts';
import { ABGEBROCHEN, Datenbank } from './datenbank.ts';
import { diagramm } from './diagramm.ts';
import type { SqlEditor } from './editor.ts';
import { dokumentText, ergebnisText, IFuerKI, ohneWerte, schemaText, zeilenText } from './ki.ts';
import { raster } from './tabelle.ts';
import { teilen } from './teilen.ts';
import { ausEingabe, datenbankAus, erklaeren, fehlerstelle, ITabelle, kopfzeile, literal, name, vorlagen, Wert, zahl } from './texte.ts';

export const DB_DATEI = /\.(db|db3|sqlite|sqlite3)$/i;
const SEITE = 100;
type Reiter = 'ergebnis' | 'tabelle' | 'beziehungen';

export interface IOptionen {
  docs: IDocumentManager;
  context: DocumentRegistry.Context;
  /** Fehlt, wenn die Datenbankdatei selbst geöffnet ist */
  editor?: { widget: Widget; sql: () => SqlEditor };
  sqlOeffnen: (datenbank: string) => Promise<void>;
}

export async function freierPfad(docs: IDocumentManager, pfad: string): Promise<string> {
  const endung = PathExt.extname(pfad);
  const stamm = pfad.slice(0, pfad.length - endung.length);
  for (let n = 1; ; n++) {
    const versuch = n === 1 ? pfad : `${stamm}_${n}${endung}`;
    try {
      await docs.services.contents.get(versuch, { content: false });
    } catch {
      return versuch;
    }
  }
}

const mehrzahl = (n: number, einzahl: string, viele: string) => `${zahl(n)} ${n === 1 ? einzahl : viele}`;

/** SQL-Dokument oder Datenbankdatei: links die Tabellen, rechts SQL und darunter das Ergebnis */
export class Arbeitsplatz extends Widget {
  private db: Datenbank | null = null;
  private reiter: Reiter;
  private ergebnisse: Node[] = [];
  private letzterLauf: Pick<ILauf, 'ergebnisse' | 'fehler'> | null = null;
  private tabelle: string | null = null;
  private seite = 0;
  private sortiert: { spalte: number; ab: boolean } | undefined;
  private zuletztSql: string | null = null;
  private durchgang = 0;
  private liste = el('div', 'binf-sql-liste');
  private stand = el('p', 'binf-sql-stand');
  private seitenleiste = new Widget({ node: el('aside', 'binf-sql-tabellen') });
  private ausgabe = new Widget({ node: el('section', 'binf-sql-ausgabe') });
  private reiterLeiste = el('div', 'binf-sql-reiter');
  private flaeche = el('div', 'binf-sql-flaeche');
  private wahl = el('select');
  private startKnopf: HTMLButtonElement | null = null;
  private zurueck: HTMLButtonElement;
  private zugeklappt = new Set<string>();
  private warten = 0;

  constructor(private optionen: IOptionen) {
    super();
    const { editor, context } = optionen;
    this.addClass('binf-sql');
    this.reiter = editor ? 'ergebnis' : 'tabelle';

    // ---- Knöpfe ------------------------------------------------------------------------
    const leiste = new Widget({ node: el('div', 'binf-notebookleiste binf-sql-leiste') });
    const trenner = () => el('span', 'binf-trenner');
    const tabellenKnopf = knopf('Tabellen', 'Liste der Tabellen zeigen oder schließen', () => this.toggleClass('binf-sql-mit-liste'), 'binf-sql-schmal', 'tabelle');
    this.zurueck = knopf('Rückgängig', '', () => this.zuruecknehmen(), '', 'zurueck');
    const csv = knopf('CSV einlesen', 'Macht aus einer CSV-Datei eine neue Tabelle', () => this.csvEinlesen(), '', 'einlesen');
    const vorlagenKnopf = knopf('Vorlagen', 'Fertige Anweisungen zum Anpassen einfügen', () => this.vorlagenZeigen(vorlagenKnopf), '', 'vorlage');
    vorlagenKnopf.setAttribute('aria-haspopup', 'menu');
    const rechts = el('div', 'binf-rechts');
    if (editor) {
      this.startKnopf = knopf('Ausführen', 'Führt die Anweisung am Cursor aus (Umschalt+Enter)', () =>
        this.db?.laeuft ? this.db.abbrechen() : this.ausfuehren(true), 'binf-haupt', 'ausfuehren');
      leiste.node.append(
        this.startKnopf,
        knopf('Alle ausführen', 'Führt alle Anweisungen von oben nach unten aus', () => this.alle(), '', 'alle'),
        trenner(),
        vorlagenKnopf,
        csv,
        tabellenKnopf
      );
      const feld = el('label', 'binf-sql-wahl', el('span', '', 'Datenbank'), this.wahl);
      this.wahl.addEventListener('change', () => void this.gewaehlt(this.wahl.value));
      this.wahl.addEventListener('pointerdown', () => void this.wahlFuellen());
      rechts.append(feld, this.zurueck);
    } else {
      leiste.node.append(
        knopf('SQL schreiben', 'Öffnet eine SQL-Datei zu dieser Datenbank', () => optionen.sqlOeffnen(this.db!.pfad), 'binf-haupt', 'code'),
        trenner(),
        csv,
        knopf('In Python nutzen', 'Kopiert Code, der diese Datenbank in einem Notebook öffnet', () => this.pythonKopieren(), '', 'notebook'),
        tabellenKnopf
      );
      rechts.append(this.zurueck);
    }
    leiste.node.append(rechts);

    // ---- Aufteilung --------------------------------------------------------------------
    this.seitenleiste.node.append(el('h2', '', 'Tabellen'), this.liste, this.stand);
    this.stand.setAttribute('role', 'status');
    this.reiterLeiste.setAttribute('role', 'tablist');
    this.ausgabe.node.append(this.reiterLeiste, this.flaeche);
    const mitte = new SplitPanel({ orientation: 'horizontal', spacing: 1 });
    mitte.addWidget(this.seitenleiste);
    if (editor) {
      const rechtsTeil = new SplitPanel({ orientation: 'vertical', spacing: 5 });
      rechtsTeil.addWidget(editor.widget);
      rechtsTeil.addWidget(this.ausgabe);
      rechtsTeil.setRelativeSizes([45, 55]);
      mitte.addWidget(rechtsTeil);
    } else {
      mitte.addWidget(this.ausgabe);
    }
    mitte.setRelativeSizes([22, 78]);
    const layout = (this.layout = new BoxLayout({ spacing: 0 }));
    layout.addWidget(leiste);
    layout.addWidget(mitte);
    BoxLayout.setStretch(leiste, 0);
    BoxLayout.setStretch(mitte, 1);

    context.pathChanged.connect(() => editor && this.verbindenAusText(), this);
    if (editor) {
      void context.ready.then(() => {
        if (this.isDisposed) {
          return;
        }
        this.verbindenAusText();
        context.model.contentChanged.connect(() => {
          clearTimeout(this.warten);
          this.warten = window.setTimeout(() => this.isDisposed || this.verbindenAusText(), 600);
        }, this);
      });
    } else {
      this.verbinden(context.localPath);
    }
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    clearTimeout(this.warten);
    this.trennen();
    super.dispose();
  }

  protected onAfterShow(msg: Message): void {
    super.onAfterShow(msg);
    void this.db?.abgleichen();
  }

  // ---- Verbindung zur Datenbank ----------------------------------------------------------
  private get ordner(): string {
    return PathExt.dirname(this.optionen.context.localPath);
  }

  private verbindenAusText(): void {
    const angabe = datenbankAus(this.optionen.context.model.toString());
    this.verbinden(angabe && PathExt.normalize(PathExt.join(this.ordner, angabe.replaceAll('\\', '/'))));
  }

  private trennen(): void {
    if (this.db) {
      this.db.geaendert.disconnect(this.auffrischen, this);
      this.db.freigeben();
      this.db = null;
    }
  }

  private verbinden(pfad: string | null): void {
    if (pfad && pfad === this.db?.pfad) {
      return;
    }
    this.trennen();
    this.ergebnisse = [];
    this.letzterLauf = null;
    this.tabelle = null;
    this.zuletztSql = null;
    if (pfad && !/^\.\.(\/|$)/.test(pfad)) {
      this.db = Datenbank.holen(this.optionen.docs.services.contents, pfad);
      this.db.geaendert.connect(this.auffrischen, this);
      void this.db.abgleichen();
    }
    void this.wahlFuellen();
    this.auffrischen();
  }

  private async dateienSuchen(): Promise<string[]> {
    const { contents } = this.optionen.docs.services;
    const funde: string[] = [];
    const ansehen = async (ordner: string, tief: boolean): Promise<void> => {
      const { content } = await contents.get(ordner, { content: true });
      for (const datei of content as { name: string; path: string; type: string }[]) {
        if (datei.type !== 'directory' && DB_DATEI.test(datei.name)) {
          funde.push(datei.path);
        } else if (datei.type === 'directory' && tief && !datei.name.startsWith('.')) {
          await ansehen(datei.path, false).catch(() => undefined);
        }
      }
    };
    await ansehen(this.ordner, true).catch(console.error);
    return funde;
  }

  private relativ(pfad: string): string {
    return PathExt.relative(this.ordner, pfad);
  }

  private async wahlFuellen(): Promise<string[]> {
    const funde = await this.dateienSuchen();
    const jetzt = this.db?.pfad;
    const eintrag = (wert: string, text: string) => new Option(text, wert, false, wert === (jetzt ?? ''));
    this.wahl.replaceChildren(
      ...(jetzt ? [] : [eintrag('', 'auswählen …')]),
      ...[...new Set([...(jetzt ? [jetzt] : []), ...funde])].map(p => eintrag(p, this.relativ(p))),
      new Option('Andere Datei …', '*datei'),
      new Option('Neue leere Datenbank', '*neu')
    );
    return funde;
  }

  private async gewaehlt(wert: string): Promise<void> {
    try {
      if (wert === '*neu') {
        await this.neueDatenbank();
      } else if (wert === '*datei') {
        const { value } = await FileDialog.getOpenFiles({
          manager: this.optionen.docs, title: 'Datenbank auswählen',
          filter: m => (DB_DATEI.test(m.name) || m.name.endsWith('.json') ? { score: 1 } : null)
        });
        if (value?.[0]?.path && value[0].type !== 'directory') {
          await this.eintragen(value[0].path);
        }
      } else if (wert) {
        await this.eintragen(wert);
      }
    } finally {
      void this.wahlFuellen();
    }
  }

  /** Schreibt die Datenbank in die erste Zeile des Dokuments, damit die Verbindung mit der Datei wandert. */
  private async eintragen(pfad: string): Promise<void> {
    const sql = this.optionen.editor!.sql();
    sql.ersetzen(kopfzeile(sql.text, this.relativ(pfad)));
    this.verbinden(pfad);
    await this.optionen.context.save();
  }

  private async neueDatenbank(beispiel = false): Promise<void> {
    const { docs, context, editor } = this.optionen;
    const stamm = beispiel ? 'Baustellen' : PathExt.basename(context.localPath, '.sql');
    const pfad = await freierPfad(docs, PathExt.join(this.ordner, `${stamm}.db`));
    const db = Datenbank.holen(docs.services.contents, pfad);
    try {
      await db.anlegen(beispiel ? BEISPIEL : '');
      if (beispiel && !teilen(editor!.sql().text).length) {
        const sql = editor!.sql();
        sql.ersetzen({ from: 0, to: sql.text.length, insert: BEISPIEL_ABFRAGEN });
        sql.weiter(0);
      }
      await this.eintragen(pfad);
    } catch (fehler) {
      this.melden(fehler);
    } finally {
      db.freigeben();
    }
  }

  get hatEditor(): boolean {
    return !!this.optionen.editor;
  }

  // ---- Ausführen -------------------------------------------------------------------------
  ausfuehren(weiter: boolean): Promise<void> {
    const sql = this.optionen.editor!.sql();
    const auswahl = sql.auswahl();
    return this.starten(auswahl).then(gut => {
      if (gut && weiter && auswahl.length) {
        sql.weiter(auswahl.at(-1)!.bis);
      }
    });
  }

  private async alle(): Promise<void> {
    await this.starten(teilen(this.optionen.editor!.sql().text));
  }

  private async starten(anweisungen: { sql: string; von: number }[]): Promise<boolean> {
    const db = this.db;
    this.reiter = 'ergebnis';
    if (!db || !anweisungen.length || db.laeuft) {
      if (db && !db.laeuft) {
        this.ergebnisse = [el('p', 'binf-sql-hinweis', 'Hier steht noch keine Anweisung. „Vorlagen“ fügt eine zum Anpassen ein.')];
      }
      this.zeichnen();
      return false;
    }
    const sql = this.optionen.editor!.sql();
    sql.fehlerWeg();
    this.letzterLauf = null;
    const uhr = window.setTimeout(() => {
      if (db.laeuft) {
        beschriften(this.startKnopf!, 'Abbrechen', 'anhalten');
        this.ergebnisse = [el('p', 'binf-sql-hinweis', 'Die Datenbank rechnet …')];
        this.zeichnen();
      }
    }, 400);
    let gut = false;
    try {
      const { ergebnisse, fehler } = (this.letzterLauf = await db.ausfuehren(anweisungen));
      this.ergebnisse = ergebnisse.map(e => this.ergebnisZeigen(e, anweisungen.length > 1));
      if (fehler) {
        this.ergebnisse.push(this.fehlerZeigen(fehler.text, anweisungen.length > 1 ? fehler.sql : null, ergebnisse.length));
        // Der Text kann sich inzwischen geändert haben, dann stimmt die Stelle nicht mehr.
        if (sql.text.slice(fehler.von, fehler.von + fehler.sql.length) === fehler.sql) {
          sql.fehler(fehler.von + (fehler.stelle ?? fehlerstelle(fehler.text, fehler.sql)));
        }
      }
      gut = !fehler;
    } catch (fehler) {
      const text = (fehler as Error).message;
      this.ergebnisse = [text === ABGEBROCHEN ? el('p', 'binf-sql-hinweis', text) : this.fehlerZeigen(text, null, 0)];
    } finally {
      clearTimeout(uhr);
      if (!this.isDisposed) {
        beschriften(this.startKnopf!, 'Ausführen', 'ausfuehren');
        this.reiter = 'ergebnis';
        this.zeichnen();
        this.flaeche.scrollTop = gut ? 0 : this.flaeche.scrollHeight;
      }
    }
    return gut;
  }

  // ---- KI fragen ---------------------------------------------------------------------------
  get fuerKI(): IFuerKI {
    const sql = () => this.optionen.editor!.sql();
    const anweisung = (nummer: number, alt?: string) => {
      const a = teilen(sql().text)[nummer - 1];
      if (!a || (alt !== undefined && a.sql !== alt)) {
        throw new Error(a ? 'Das Dokument hat sich inzwischen geändert. Lies es neu.' : `Die Anweisung ${nummer} gibt es nicht.`);
      }
      return a;
    };
    return {
      schreibbar: this.hatEditor,
      abschrift: () => {
        const { db, letzterLauf: lauf } = this;
        const teile = [
          !db
            ? 'Es ist noch keine Datenbank ausgewählt.'
            : db.problem
              ? `Die Datenbank ${PathExt.basename(db.pfad)} lässt sich nicht öffnen.`
              : `## Tabellen in ${PathExt.basename(db.pfad)}${db.nurLesen ? ' (TinyDB-Datei, hier nur zum Lesen)' : ''}\n${schemaText(db.schema)}`
        ];
        if (db?.transaktion) {
          teile.push('Eine Transaktion ist offen und noch nicht mit COMMIT gespeichert.');
        }
        if (this.hatEditor) {
          teile.push(`## SQL-Dokument\n${dokumentText(sql().text, sql().auswahl()[0]?.von ?? -1)}`);
          const letztes = lauf?.ergebnisse.at(-1);
          if (lauf?.fehler) {
            const { sql: stelle, text } = lauf.fehler;
            teile.push(`## Letzte Fehlermeldung\nBei: ${ohneWerte(stelle, 3)}\nSQLite: ${text}\nErklärung in der Oberfläche: ${erklaeren(text, db?.schema ?? [])}`);
          } else if (letztes) {
            teile.push(`## Letztes Ergebnis\nVon: ${ohneWerte(letztes.sql)}\n${letztes.spalten ? ergebnisText(letztes) : this.meldung(letztes)}`);
          }
        } else if (this.tabelle) {
          teile.push(`Geöffnet ist gerade: ${this.reiter === 'beziehungen' ? 'das Diagramm der Beziehungen' : `die Tabelle ${this.tabelle}`}.`);
        }
        return teile.join('\n\n');
      },
      sqlOeffnen: () => (this.db ? this.optionen.sqlOeffnen(this.db.pfad) : Promise.resolve()),
      anweisung: nummer => anweisung(nummer).sql,
      einfuegen: (neu, nach) => {
        const alle = teilen(sql().text);
        const stelle = (nach ? anweisung(nach) : alle.at(-1))?.bis ?? sql().text.length;
        sql().einfuegen(neu.trim(), stelle, false);
        const von = sql().auswahl()[0]?.von;
        return teilen(sql().text).findIndex(a => a.von === von) + 1;
      },
      aendern: (nummer, alt, neu) => {
        const { von, bis } = anweisung(nummer, alt);
        sql().ersetzen({ from: von, to: bis, insert: neu.trim() });
      },
      ausfuehren: async (nummer, alt) => {
        const a = anweisung(nummer, alt);
        if (!this.db || this.db.laeuft) {
          throw new Error(this.db ? 'Die Datenbank rechnet noch.' : 'Es ist noch keine Datenbank ausgewählt. Das geht oben rechts bei „Datenbank“.');
        }
        sql().weiter(a.von);
        await this.starten([a]);
        const lauf = this.letzterLauf;
        if (!lauf) {
          return 'Die Abfrage wurde abgebrochen.';
        }
        if (lauf.fehler) {
          return `Fehlermeldung: ${lauf.fehler.text}`;
        }
        const e = lauf.ergebnisse.at(-1);
        return !e ? 'Ausgeführt.' : e.spalten ? ergebnisText(e) : this.meldung(e);
      },
      ergebnisZeilen: () => {
        const e = this.letzterLauf?.ergebnisse.at(-1);
        if (!e?.spalten) {
          throw new Error('Es gibt gerade kein Ergebnis mit Zeilen.');
        }
        return zeilenText(e);
      }
    };
  }

  private ergebnisZeigen(e: IErgebnis, mitSql: boolean): HTMLElement {
    const block = el('div', 'binf-sql-block');
    if (mitSql) {
      block.append(el('code', 'binf-sql-zitat', e.sql));
    }
    if (e.spalten) {
      const n = e.zeilen.length;
      const fuss = el('div', 'binf-sql-fuss', el('span', '', e.mehr ? `Mehr als ${zahl(n)} Zeilen, hier stehen die ersten ${zahl(n)}.` : n ? mehrzahl(n, 'Zeile', 'Zeilen') : 'Keine Zeile passt zu dieser Abfrage.'));
      if (n) {
        fuss.append(knopf('Als CSV', 'Ergebnis für Excel herunterladen', () => this.alsCsv(e)));
      }
      block.append(raster(e.spalten, e.zeilen), fuss);
    } else {
      block.append(el('p', 'binf-sql-ok', this.meldung(e)));
    }
    return block;
  }

  private meldung({ sql, geaendert: n }: IErgebnis): string {
    const worte = sql.replace(/--.*|\/\*[\s\S]*?\*\//g, ' ').trim().split(/\s+/);
    const art = worte[0].toUpperCase();
    const ohneWhere = !/\bWHERE\b/i.test(sql) && n > 1 ? ' Ohne WHERE gilt das für alle Zeilen. „Rückgängig“ holt den alten Stand zurück.' : '';
    switch (art) {
      case 'INSERT':
      case 'REPLACE':
        return `${mehrzahl(n, 'Zeile', 'Zeilen')} eingefügt.`;
      case 'UPDATE':
        return n ? `${mehrzahl(n, 'Zeile', 'Zeilen')} geändert.${ohneWhere}` : 'Nichts geändert, denn keine Zeile passt zur Bedingung.';
      case 'DELETE':
        return n ? `${mehrzahl(n, 'Zeile', 'Zeilen')} gelöscht.${ohneWhere}` : 'Nichts gelöscht, denn keine Zeile passt zur Bedingung.';
      case 'BEGIN':
        return 'Transaktion begonnen. Gespeichert wird erst mit COMMIT, ROLLBACK verwirft alles seit hier.';
      case 'COMMIT':
      case 'END':
        return 'Transaktion abgeschlossen und gespeichert.';
      case 'ROLLBACK':
        return 'Alle Änderungen der Transaktion sind verworfen.';
      case 'CREATE':
      case 'DROP':
      case 'ALTER': {
        const was = /\b(TABLE|VIEW|INDEX|TRIGGER)\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?("[^"]+"|[^\s(;]+)/i.exec(sql);
        const arten: Record<string, string> = { TABLE: 'Tabelle', VIEW: 'Ansicht', INDEX: 'Index', TRIGGER: 'Trigger' };
        return was ? `${arten[was[1].toUpperCase()]} ${was[2].replaceAll('"', '')} ${art === 'CREATE' ? 'angelegt' : art === 'DROP' ? 'gelöscht' : 'geändert'}.` : 'Ausgeführt.';
      }
      default:
        return 'Ausgeführt.';
    }
  }

  private fehlerZeigen(text: string, sql: string | null, davor: number): HTMLElement {
    const block = el('div', 'binf-sql-block binf-sql-fehler');
    block.setAttribute('role', 'alert');
    if (sql) {
      block.append(el('code', 'binf-sql-zitat', sql));
    }
    const erklaert = erklaeren(text, this.db?.schema ?? []);
    block.append(el('p', '', erklaert));
    const roh = text.replace(/^(SQLITE_\w+: )?(sqlite3 result code \d+: )?/, '');
    if (roh !== erklaert) {
      block.append(el('small', '', `Meldung von SQLite: ${roh}`));
    }
    if (davor) {
      block.append(el('p', '', davor === 1 ? 'Die Anweisung davor wurde ausgeführt.' : `Die ${davor} Anweisungen davor wurden ausgeführt.`));
    }
    return block;
  }

  private melden(fehler: unknown): void {
    console.error(fehler);
    Notification.error(erklaeren((fehler as Error).message, this.db?.schema ?? []), { autoClose: 10_000 });
  }

  /** Führt eine Änderung aus, die jemand per Klick ausgelöst hat, und zeigt das SQL dazu. */
  private async klick(anweisungen: string[], zeigen = anweisungen.join('\n')): Promise<boolean> {
    try {
      const vorher = this.zuletztSql;
      this.zuletztSql = zeigen;
      const { fehler } = await this.db!.ausfuehren(anweisungen.map(sql => ({ sql, von: 0 })), { zusammen: true });
      if (fehler) {
        this.zuletztSql = vorher;
        throw new Error(fehler.text);
      }
      return true;
    } catch (fehler) {
      this.melden(fehler);
      return false;
    }
  }

  private async zuruecknehmen(): Promise<void> {
    if (this.db?.letzteAenderung && !this.db.laeuft) {
      this.zuletztSql = null;
      await this.db.rueckgaengig().then(
        () => Notification.info('Letzte Änderung zurückgenommen.', { autoClose: 4000 }),
        fehler => this.melden(fehler)
      );
    }
  }

  // ---- Vorlagen, CSV, Python ---------------------------------------------------------------
  private vorlagenZeigen(knopf: HTMLElement): void {
    const commands = new CommandRegistry();
    const menue = new Menu({ commands });
    menue.addClass('binf-mehr');
    vorlagen(this.db?.schema ?? []).forEach(({ titel, hilfe, sql }, i) => {
      commands.addCommand(`v${i}`, { label: `${titel} (${hilfe})`, execute: () => this.optionen.editor!.sql().einfuegen(sql) });
      menue.addItem({ command: `v${i}` });
    });
    const { left, bottom } = knopf.getBoundingClientRect();
    menue.open(left, bottom);
  }

  private async csvEinlesen(): Promise<void> {
    if (!this.db) {
      this.reiter = 'ergebnis';
      this.zeichnen();
      return;
    }
    const antwort = await showDialog({
      title: 'CSV einlesen',
      body: 'Aus der Datei wird eine neue Tabelle. Die erste Zeile muss die Spaltennamen enthalten.',
      buttons: [Dialog.cancelButton({ label: 'Abbrechen' }), Dialog.okButton({ label: 'Von diesem Rechner' }), Dialog.okButton({ label: 'Aus meinen Dateien' })]
    });
    let datei: { name: string; daten: Uint8Array } | null = null;
    try {
      if (antwort.button.label === 'Von diesem Rechner') {
        const feld = el('input');
        feld.type = 'file';
        feld.accept = '.csv,.tsv,.txt';
        const wahl = await new Promise<File | null>(fertig => {
          feld.addEventListener('change', () => fertig(feld.files?.[0] ?? null));
          feld.addEventListener('cancel', () => fertig(null));
          feld.click();
        });
        datei = wahl && { name: wahl.name, daten: new Uint8Array(await wahl.arrayBuffer()) };
      } else if (antwort.button.label === 'Aus meinen Dateien') {
        const { value } = await FileDialog.getOpenFiles({
          manager: this.optionen.docs, title: 'CSV-Datei auswählen',
          filter: m => (/\.(csv|tsv|txt)$/i.test(m.name) ? { score: 1 } : null)
        });
        if (value?.[0] && value[0].type !== 'directory') {
          const m = await this.optionen.docs.services.contents.get(value[0].path, { content: true });
          datei = {
            name: m.name,
            daten: m.format === 'base64' ? Uint8Array.from(atob(m.content), z => z.charCodeAt(0)) : new TextEncoder().encode(m.content)
          };
        }
      }
      if (!datei) {
        return;
      }
      const inhalt = csvLesen(dekodieren(datei.daten));
      const basis = datei.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^(\d)/, '_$1') || 'tabelle';
      let tabelle = basis;
      for (let n = 2; this.db.schema.some(t => t.name.toLowerCase() === tabelle.toLowerCase()); n++) {
        tabelle = `${basis}_${n}`;
      }
      const sql = csvAlsSQL(tabelle, inhalt);
      if (await this.klick(sql, sql[0])) {
        this.tabelleOeffnen(tabelle, false);
        Notification.success(`Tabelle „${tabelle}“ mit ${mehrzahl(inhalt.zeilen.length, 'Zeile', 'Zeilen')} angelegt.`, { autoClose: 5000 });
      }
    } catch (fehler) {
      this.melden(fehler);
    }
  }

  private async alsCsv(e: IErgebnis): Promise<void> {
    let { spalten, zeilen } = e;
    if (e.mehr && /^\s*(SELECT|WITH|VALUES)\b/i.test(e.sql)) {
      const { ergebnisse } = await this.db!.ausfuehren([{ sql: e.sql, von: 0 }], { grenze: 1_000_000, still: true });
      zeilen = ergebnisse[0]?.zeilen ?? zeilen;
    }
    const url = URL.createObjectURL(new Blob([csvSchreiben(spalten!, zeilen)], { type: 'text/csv' }));
    const a = el('a');
    a.href = url;
    a.download = `${this.reiter === 'tabelle' ? this.tabelle : 'ergebnis'}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  private async kopieren(text: string, meldung: string): Promise<void> {
    await navigator.clipboard.writeText(text).then(
      () => Notification.success(meldung, { autoClose: 5000 }),
      () => showDialog({ title: 'Zum Kopieren', body: new Widget({ node: el('pre', '', text) }), buttons: [Dialog.okButton()] })
    );
  }

  private pythonKopieren(): Promise<void> {
    const datei = JSON.stringify(PathExt.basename(this.db!.pfad));
    const tabelle = this.tabelle ?? this.db!.schema[0]?.name ?? 'tabelle';
    const code = this.db!.nurLesen
      ? `from tinydb import TinyDB\n\ndb = TinyDB(${datei})\ndb.table(${JSON.stringify(tabelle)}).all()`
      : `import sqlite3\nimport pandas as pd\n\nverbindung = sqlite3.connect(${datei})\ndaten = pd.read_sql(${JSON.stringify(`SELECT * FROM ${name(tabelle)}`)}, verbindung)\ndaten`;
    return this.kopieren(code, 'Python-Code kopiert. Füge ihn in ein Notebook im selben Ordner ein.');
  }

  // ---- Anzeige -------------------------------------------------------------------------------
  private auffrischen(): void {
    if (this.isDisposed) {
      return;
    }
    const db = this.db;
    if (this.optionen.editor && this.optionen.context.isReady) {
      this.optionen.editor.sql().schema(db?.schema ?? []);
    }
    if (this.tabelle && !db?.schema.some(t => t.name === this.tabelle)) {
      this.tabelle = null;
    }
    this.toggleClass('binf-sql-nur-lesen', !!db?.nurLesen);
    this.zurueck.disabled = !db?.letzteAenderung || db.transaktion;
    this.zurueck.title = db?.letzteAenderung ? `Nimmt zurück: ${db.letzteAenderung.slice(0, 200)}` : 'Es gibt noch nichts zurückzunehmen';
    this.listeZeichnen();
    this.zeichnen();
  }

  private listeZeichnen(): void {
    const db = this.db;
    this.liste.replaceChildren(
      ...(db?.schema ?? []).map(t => {
        const oeffnen = knopf('', `Zeilen von „${t.name}“ zeigen`, () => this.tabelleOeffnen(t.name));
        oeffnen.append(el('strong', '', t.name), el('span', '', t.ansicht ? 'Ansicht' : t.zeilen === null ? '' : zahl(t.zeilen)));
        if (t.name === this.tabelle && this.reiter === 'tabelle') {
          oeffnen.setAttribute('aria-current', 'true');
        }
        const spalten = el('ul');
        for (const s of t.spalten) {
          const verweis = t.verweise.find(v => v.von.toLowerCase() === s.name.toLowerCase());
          const zeile = el('li', '', el('span', '', s.name), el('small', '', s.typ));
          if (s.schluessel) {
            const pk = el('abbr', '', 'PK');
            pk.title = 'Primärschlüssel: kennzeichnet jede Zeile eindeutig';
            zeile.append(pk);
          }
          if (verweis) {
            const fk = el('abbr', 'fremd', `→ ${verweis.tabelle}`);
            fk.title = `Fremdschlüssel: verweist auf die Tabelle ${verweis.tabelle}`;
            zeile.append(fk);
          }
          spalten.append(zeile);
        }
        const offen = !this.zugeklappt.has(t.name);
        spalten.hidden = !offen;
        const klappen = knopf(offen ? '▾' : '▸', 'Spalten zeigen oder verbergen', () => {
          spalten.hidden = !spalten.hidden;
          klappen.textContent = spalten.hidden ? '▸' : '▾';
          klappen.setAttribute('aria-expanded', String(!spalten.hidden));
          this.zugeklappt[spalten.hidden ? 'add' : 'delete'](t.name);
        }, 'klappen');
        klappen.setAttribute('aria-expanded', String(offen));
        klappen.setAttribute('aria-label', `Spalten von ${t.name}`);
        return el('div', '', el('div', 'kopf', klappen, oeffnen), spalten);
      })
    );
    const datei = db && PathExt.basename(db.pfad);
    this.stand.className = `binf-sql-stand${db?.problem ? ' problem' : db?.transaktion ? ' offen' : ''}`;
    this.stand.textContent = !db
      ? 'Noch keine Datenbank ausgewählt.'
      : db.problem
        ? `${datei} lässt sich nicht öffnen. ${erklaeren(db.problem, [])}`
        : db.nurLesen
          ? `${datei} ist eine TinyDB-Datei. Du siehst sie hier als Tabellen, ändern geht in Python.`
          : db.neu
            ? `${datei} gibt es noch nicht. Die Datei entsteht mit deiner ersten Änderung.`
            : db.transaktion
              ? 'Transaktion offen, noch nicht gespeichert. COMMIT speichert, ROLLBACK verwirft.'
              : db.schema.length
                ? `Gespeichert in ${datei}`
                : `${datei} ist noch leer. Lege mit CREATE TABLE eine Tabelle an oder lies eine CSV-Datei ein.`;
  }

  tabelleOeffnen(tabelle: string, sqlZuruecksetzen = true): void {
    if (this.tabelle !== tabelle) {
      this.seite = 0;
      this.sortiert = undefined;
      if (sqlZuruecksetzen) {
        this.zuletztSql = null;
      }
    }
    this.tabelle = tabelle;
    this.reiter = 'tabelle';
    this.removeClass('binf-sql-mit-liste');
    this.listeZeichnen();
    this.zeichnen();
  }

  private zeichnen(): void {
    const reiter: [Reiter, string][] = [
      ...(this.optionen.editor ? [['ergebnis', 'Ergebnis'] as [Reiter, string]] : []),
      ['tabelle', this.tabelle ? `Tabelle ${this.tabelle}` : 'Tabelle'],
      ['beziehungen', 'Beziehungen']
    ];
    this.reiterLeiste.replaceChildren(
      ...reiter.map(([id, text]) => {
        const k = knopf(text, '', () => {
          this.reiter = id;
          this.listeZeichnen();
          this.zeichnen();
        });
        k.setAttribute('role', 'tab');
        k.ariaSelected = String(id === this.reiter);
        return k;
      })
    );
    const nummer = ++this.durchgang;
    const zeigen = (...inhalt: (Node | string)[]) => {
      if (nummer === this.durchgang && !this.isDisposed) {
        this.flaeche.replaceChildren(...inhalt);
      }
    };
    const hinweis = (text: string) => zeigen(el('p', 'binf-sql-hinweis', text));
    if (!this.db) {
      void this.auswahlZeigen(zeigen);
    } else if (this.db.problem) {
      zeigen(this.fehlerZeigen(this.db.problem, null, 0));
    } else if (this.reiter === 'ergebnis') {
      this.ergebnisse.length ? zeigen(...this.ergebnisse) : hinweis('Hier erscheint das Ergebnis. Klicke oben in eine Anweisung und drücke Umschalt+Enter.');
    } else if (!this.db.schema.length) {
      hinweis('In dieser Datenbank gibt es noch keine Tabelle.');
    } else if (this.reiter === 'beziehungen') {
      const ohne = this.db.schema.every(t => !t.verweise.length);
      zeigen(
        el('p', 'binf-sql-hinweis', ohne
          ? 'Diese Tabellen haben noch keine Beziehungen. Eine Beziehung entsteht, wenn du beim Anlegen FOREIGN KEY angibst.'
          : 'Ein Pfeil führt vom Fremdschlüssel (FK) zur Zeile, die er meint.'),
        el('div', 'binf-sql-diagramm', diagramm(this.db.schema, t => this.tabelleOeffnen(t)))
      );
    } else {
      this.tabelle ??= this.db.schema[0].name;
      this.reiterLeiste.querySelector('[aria-selected=true]')!.textContent = `Tabelle ${this.tabelle}`;
      void this.tabelleZeigen(this.db.schema.find(t => t.name === this.tabelle)!, zeigen);
    }
  }

  private async auswahlZeigen(zeigen: (...inhalt: Node[]) => void): Promise<void> {
    const funde = await this.dateienSuchen();
    const karte = (titel: string, hilfe: string, tun: () => unknown) => {
      const k = knopf('', '', tun);
      k.append(el('strong', '', titel), el('span', '', hilfe));
      return k;
    };
    zeigen(
      el('div', 'binf-sql-start',
        el('h2', '', 'Mit welcher Datenbank möchtest du arbeiten?'),
        el('div', '',
          ...funde.map(p => karte(this.relativ(p), 'Vorhandene Datenbank öffnen.', () => this.eintragen(p))),
          karte('Beispiel ausprobieren', 'Projekte, Firmen und Aufträge mit fertigen Abfragen.', () => this.neueDatenbank(true)),
          karte('Neue leere Datenbank', 'Du legst die Tabellen selbst an.', () => this.neueDatenbank()),
          karte('Andere Datei', 'Eine Datenbank aus einem anderen Ordner.', () => this.gewaehlt('*datei'))
        ))
    );
  }

  private async tabelleZeigen(t: ITabelle, zeigen: (...inhalt: Node[]) => void): Promise<void> {
    const db = this.db!;
    const mitRowid = !t.ansicht && t.rowid && !t.spalten.some(s => s.schluessel);
    const seiten = Math.max(1, Math.ceil((t.zeilen ?? 0) / SEITE));
    this.seite = Math.min(this.seite, seiten - 1);
    const sortieren = this.sortiert && t.spalten[this.sortiert.spalte] ? `\nORDER BY ${name(t.spalten[this.sortiert.spalte].name)}${this.sortiert.ab ? ' DESC' : ''}` : '';
    const rest = `FROM ${name(t.name)}${sortieren}\nLIMIT ${SEITE}${this.seite ? ` OFFSET ${this.seite * SEITE}` : ''};`;
    let e: IErgebnis;
    try {
      const { ergebnisse, fehler } = await db.ausfuehren([{ sql: `SELECT ${mitRowid ? 'rowid, *' : '*'} ${rest}`, von: 0 }], { still: true });
      if (fehler) {
        throw new Error(fehler.text);
      }
      e = ergebnisse[0];
    } catch (fehler) {
      zeigen(this.fehlerZeigen((fehler as Error).message, null, 0));
      return;
    }
    const schluessel = mitRowid ? e.zeilen.map(z => z[0]) : [];
    const zeilen = mitRowid ? e.zeilen.map(z => z.slice(1)) : e.zeilen;
    const aenderbar = !t.ansicht && !db.nurLesen;
    const wo = (z: number) =>
      mitRowid
        ? `rowid = ${literal(schluessel[z])}`
        : t.spalten.flatMap((s, i) => (s.schluessel ? [`${name(s.name)} ${zeilen[z][i] === null ? 'IS' : '='} ${literal(zeilen[z][i])}`] : [])).join(' AND ');

    let gewaehlt = -1;
    const loeschen = knopf('Zeile löschen', 'Löscht die markierte Zeile', () =>
      gewaehlt >= 0 && this.klick([`DELETE FROM ${name(t.name)}\nWHERE ${wo(gewaehlt)};`]));
    loeschen.disabled = true;
    const gitter = raster(t.spalten.map(s => s.name), zeilen, {
      typen: t.spalten.map(s => `${s.typ}${s.schluessel ? ' PK' : ''}`),
      sortiert: this.sortiert,
      sortieren: spalte => {
        this.sortiert = { spalte, ab: this.sortiert?.spalte === spalte && !this.sortiert.ab };
        this.zuletztSql = null;
        this.zeichnen();
      },
      ...(aenderbar && {
        aenderbar: (s: number) => !t.spalten[s].berechnet,
        aendern: (z: number, s: number, eingabe: string) =>
          this.klick([`UPDATE ${name(t.name)}\nSET ${name(t.spalten[s].name)} = ${literal(ausEingabe(eingabe, t.spalten[s]))}\nWHERE ${wo(z)};`]),
        waehlen: (z: number) => {
          gewaehlt = z;
          loeschen.disabled = false;
        }
      })
    });

    const blaettern = (um: number) => {
      const k = knopf(um < 0 ? '‹' : '›', um < 0 ? 'Vorige Zeilen' : 'Nächste Zeilen', () => {
        this.seite += um;
        this.zuletztSql = null;
        this.zeichnen();
      });
      k.setAttribute('aria-label', k.title);
      k.disabled = this.seite + um < 0 || this.seite + um >= seiten;
      return k;
    };
    const ab = this.seite * SEITE;
    const leiste = el('div', 'binf-sql-fuss', el('span', '', seiten > 1 ? `${zahl(ab + 1)} bis ${zahl(ab + zeilen.length)} von ${zahl(t.zeilen!)} Zeilen` : mehrzahl(t.zeilen ?? 0, 'Zeile', 'Zeilen')));
    if (seiten > 1) {
      leiste.append(blaettern(-1), blaettern(1));
    }
    if (aenderbar) {
      leiste.append(knopf('Zeile hinzufügen', 'Fügt eine neue Zeile ein', () => this.zeileHinzufuegen(t, gitter)), loeschen);
    }
    leiste.append(knopf('Als CSV', 'Tabelle für Excel herunterladen', () =>
      this.alsCsv({ ...e, spalten: t.spalten.map(s => s.name), zeilen, mehr: seiten > 1, sql: `SELECT * FROM ${name(t.name)}${sortieren};` })));

    // Jeder Klick hat ein Gegenstück in SQL. Hier steht es zum Nachlesen und Übernehmen.
    const text = this.zuletztSql ?? `SELECT * ${rest}`;
    const { editor } = this.optionen;
    const sql = el('div', 'binf-sql-dazu', el('span', '', 'In SQL:'), el('code', '', text.length > 600 ? `${text.slice(0, 600)} …` : text),
      editor
        ? knopf('Übernehmen', 'Fügt diese Anweisung in deine SQL-Datei ein', () => editor.sql().einfuegen(text))
        : knopf('Kopieren', 'Kopiert diese Anweisung', () => this.kopieren(text, 'SQL kopiert.')));
    const tipp = aenderbar && zeilen.length ? [el('p', 'binf-sql-tipp', 'Ein Doppelklick ändert einen Wert. Ein leeres Feld wird zu NULL.')] : [];
    zeigen(sql, leiste, gitter, ...tipp);
  }

  private zeileHinzufuegen(t: ITabelle, gitter: HTMLElement): void {
    const koerper = gitter.querySelector('tbody')!;
    const vorhanden = koerper.querySelector<HTMLInputElement>('.neu input');
    if (vorhanden) {
      vorhanden.focus();
      return;
    }
    const zeile = el('tr', 'neu');
    const felder = t.spalten.map(s => {
      const feld = el('input');
      const automatisch = s.berechnet || (s.schluessel === 1 && /^INTEGER$/i.test(s.typ)) || s.standard !== null;
      feld.placeholder = automatisch ? 'automatisch' : /DATE$/i.test(s.typ) ? 'JJJJ-MM-TT' : s.pflicht ? 'nötig' : 'NULL';
      feld.setAttribute('aria-label', s.name);
      feld.disabled = s.berechnet;
      zeile.append(el('td', '', feld));
      return feld;
    });
    const speichern = async () => {
      const da = t.spalten.map((s, i) => ({ s, text: felder[i].value })).filter(({ text }) => text !== '');
      await this.klick([
        da.length
          ? `INSERT INTO ${name(t.name)} (${da.map(({ s }) => name(s.name)).join(', ')})\nVALUES (${da.map(({ s, text }) => literal(ausEingabe(text, s))).join(', ')});`
          : `INSERT INTO ${name(t.name)} DEFAULT VALUES;`
      ]);
    };
    const knoepfe = el('tr', 'neu', el('td', '', knopf('Speichern', 'Fügt die Zeile ein (Enter)', speichern, 'binf-sql-haupt'), knopf('Abbrechen', '', () => {
      zeile.remove();
      knoepfe.remove();
    })));
    (knoepfe.firstChild as HTMLTableCellElement).colSpan = t.spalten.length;
    zeile.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        void speichern();
      }
    });
    koerper.append(zeile, knoepfe);
    knoepfe.scrollIntoView({ block: 'nearest' });
    (felder.find(f => f.placeholder !== 'automatisch') ?? felder[0]).focus();
  }
}
