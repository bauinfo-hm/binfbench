/** Geht ein Arbeits-Notebook Schritt für Schritt durch. Alle Werkzeuge der BINF Bench wirken weiter auf dieselben Zellen. */
import type { JupyterFrontEnd } from '@jupyterlab/application';
import { Dialog, Notification, showDialog } from '@jupyterlab/apputils';
import { PathExt } from '@jupyterlab/coreutils';
import { type Cell, CodeCell } from '@jupyterlab/cells';
import { NotebookActions, type NotebookPanel } from '@jupyterlab/notebook';
import type { KernelMessage } from '@jupyterlab/services';
import { BoxLayout, Widget } from '@lumino/widgets';

import { el, knopf, satz, symbol } from './bau.ts';
import { beiWechsel, istDozent } from './dozent.ts';
import { type Art, artName, type IAnsicht, type IArbeit, type IArbeitsschritt, MERKMAL, modelleVon, type Stufe, stufen } from './format.ts';
import { vornMarkieren, zeileAn, zeileHolen, zeileInsBild, zeileZeigen } from './marke.ts';
import { Anwendungsfenster } from './anwendung.ts';
import { auswahlPruefen, modellHolen, Modellfenster, VORGABE } from './modell.ts';
import { ersetzen, fuellen, inhalt, type IOffen, istLeer, lueckeFinden } from './luecken.ts';
import { gefuellte, auskommentieren, type ICode, type IOrt, type IStand, type IVorn, type Basis, einkommentieren, ginge, mischen, nummerieren, schluessel, unterschied } from './stand.ts';
import { abweichung, aendert, DATENBANK, type ISqlSeite, kennung, sortiert, tabellenAbweichung } from './sql.ts';
import { fehlerzeile, type IUebung, gleich, ordnen, werte } from './uebungen.ts';

const MARKE = '\u2063binf-pruefung:';
/** Piktogramm zu jeder Art von Schritt */
export const SYMBOLE: Record<Art, string> = {
  erklaeren: 'erklaeren', vorhersagen: 'vorhersagen', nachvollziehen: 'schritt', werte: 'tabelle', ordnen: 'ordnen', fehler: 'fehler', gemeinsam: 'gemeinsam', veraendern: 'veraendern', loesen: 'loesen'
};
export const FRAGEN: Partial<Record<Art, string>> = {
  vorhersagen: 'Was gibt dieser Code aus?',
  werte: 'Was steht nach jeder Zeile in den Variablen?',
  ordnen: 'Bring die Zeilen in die richtige Reihenfolge. Die Einrückung stimmt schon.',
  fehler: 'In welcher Zeile steckt der Fehler?'
};
const BUCHSTABEN = 'ABCDEFGHIJ';

interface IErgebnis {
  ausdruck: string;
  gut: boolean;
  wert: string;
  hinweis: string;
}

export class Ablauf {
  private static alle = new WeakMap<NotebookPanel, Ablauf>();
  static von(panel: NotebookPanel): Ablauf | undefined {
    return Ablauf.alle.get(panel);
  }

  readonly kopf = new Widget();
  readonly fuss = new Widget();
  /** Wird nach jeder Änderung gerufen, zum Beispiel für das Notizfenster */
  beiWechsel: (() => void) | null = null;
  vorfuehren = false;
  /** Wird nach jeder Änderung in irgendeiner Lektion gerufen */
  static beiJedem: (() => void) | null = null;
  private arbeit: IArbeit;
  private stufe = 0;
  private nachgeholt: Promise<unknown> = Promise.resolve();
  private tipps = 0;
  private ergebnisse: IErgebnis[] | null = null;
  private meldung = '';
  private uebung: IUebung | null = null;
  /** Bis wann die Studierenden arbeiten, 0 heißt aus */
  private bis = 0;
  private dauer = 0;
  private takt = 0;
  /** Eingeblendeter Hinweis der Lehrperson */
  einwurf = -1;
  private beschaeftigt = false;
  /** Zellen, die das laufende Python schon kennt */
  private gelaufen = new Set<string>();
  /** Code früherer Schritte läuft beim Öffnen nur von selbst nach, wenn das Notebook aus diesem Browser stammt. */
  private erlaubt = false;
  private gefragt = false;
  /** Lektionen in SQL haben statt Python eine Datenbank. */
  private readonly istSql: boolean;
  private sql: ISqlSeite | null = null;
  private sqlBereit: Promise<void> = Promise.resolve();
  private modellfenster: Modellfenster | null = null;
  private anwendungen = new Map<string, Anwendungsfenster>();
  /** Was im Fenster gerade gezeigt wird: Schritt und ob aufgelöst ist */
  private seitenstand = '';
  private gesuchtOffen = false;
  private innen = el('div', 'binf-lektion-innen');

  constructor(private app: JupyterFrontEnd, readonly panel: NotebookPanel, private beenden: () => void, private vorfuehrenStarten: (zweiBildschirme: boolean) => void) {
    Ablauf.alle.set(panel, this);
    this.arbeit = structuredClone(panel.context.model.getMetadata(MERKMAL));
    this.arbeit.schritt = Math.max(0, Math.min(this.arbeit.schritt, this.arbeit.schritte.length));
    this.istSql = !!panel.context.model.getMetadata(DATENBANK);
    if (this.istSql) {
      this.sqlBereit = this.verbinden();
    }
    this.kopf.addClass('binf-lektion-kopf');
    this.fuss.addClass('binf-lektion-fuss');
    this.fuss.node.setAttribute('role', 'region');
    this.fuss.node.setAttribute('aria-label', 'Lektion');
    this.fuss.node.append(this.innen);
    panel.contentHeader.insertWidget(0, this.kopf);
    (panel.layout as BoxLayout).addWidget(this.fuss);
    BoxLayout.setStretch(this.fuss, 0);
    panel.addClass('binf-lektion');
    this.erlaubt = [...panel.context.model.cells].some(z => z.trusted);

    // Das Layout kennt nur feste Höhen, der Text darin ist mal lang und mal kurz.
    const messen = new ResizeObserver(() => requestAnimationFrame(() => {
      // Eine große Übung bekommt den Platz, den kurzer Code darüber nicht braucht.
      const zellen = this.zellen().map(z => z.node.getBoundingClientRect());
      const code = zellen.length ? Math.max(70, zellen.at(-1)!.bottom - zellen[0].top + 24) : 70;
      const ganz = panel.node.clientHeight;
      const grenze = Math.max(ganz * 0.55, Math.min(ganz * 0.8, panel.content.node.clientHeight + this.fuss.node.clientHeight - code));
      const hoehe = `${Math.ceil(Math.min(this.innen.scrollHeight + 1, grenze))}px`;
      if (this.fuss.node.style.minHeight !== hoehe) {
        this.fuss.node.style.minHeight = this.fuss.node.style.maxHeight = hoehe;
        panel.fit();
      }
    }));
    messen.observe(this.innen);

    const { sessionContext, content } = panel;
    let verdeckt = false;
    const aktiv = () => {
      // Nach dem Ausführen wählt JupyterLab die nächste Zelle, auch wenn sie zu einem späteren Schritt gehört.
      const zelle = content.activeCell;
      if (!verdeckt && zelle && !this.an(zelle) && !this.aus) {
        verdeckt = true;
        content.activeCellIndex = Math.max(0, content.widgets.indexOf(this.zellen().at(-1)!));
        verdeckt = false;
      }
    };
    content.activeCellChanged.connect(aktiv, this);
    // „Fehler finden“: Man kann auch gleich in die Zeile klicken.
    content.node.addEventListener('click', e => {
      if (this.aus || this.schritt?.art !== 'fehler' || this.stufen[this.stufe]?.art !== 'anfang' || !(e.target as Element).closest('.cm-content')) {
        return;
      }
      let davor = 0;
      for (const zelle of this.code()) {
        const zeile = zelle.node.contains(e.target as Node) && zeileAn(zelle, e.clientX, e.clientY);
        if (zeile && zelle.model.sharedModel.getSource().split('\n')[zeile - 1]?.trim()) {
          this.zeileWaehlen(davor + zeile);
        }
        davor += zelle.model.sharedModel.getSource().split('\n').length;
      }
    });
    const gelaufen = (_: unknown, { notebook, cell, success }: { notebook: unknown; cell: Cell; success: boolean }) => {
      if (notebook === content && !panel.isDisposed) {
        if (success) {
          this.gelaufen.add(cell.model.id);
        }
        this.nachAusfuehren(cell);
      }
    };
    NotebookActions.executed.connect(gelaufen, this);
    sessionContext.statusChanged.connect((_, status) => {
      if (['restarting', 'autorestarting', 'dead', 'terminating'].includes(status)) {
        this.gelaufen.clear();
      } else if (status === 'idle' && !this.gelaufen.size && !this.istSql) {
        this.erlaubt ? this.nachholen() : this.fragen();
      }
    }, this);
    // Wer eine Lücke füllt, sieht in der Referentenansicht gleich, dass sie gefüllt ist.
    let tippt = 0;
    content.model?.contentChanged.connect(() => {
      clearTimeout(tippt);
      if (!this.vorfuehren && Ablauf.vorn) {
        tippt = window.setTimeout(() => {
          if (!panel.isDisposed) {
            this.vornZeigen();
            Ablauf.beiJedem?.();
          }
        }, 400);
      } else if (this.vorfuehren && this.lueckeJetzt >= 0) {
        tippt = window.setTimeout(() => panel.isDisposed || this.beiWechsel?.(), 400);
      }
    }, this);
    content.model?.cells.changed.connect(() => setTimeout(() => panel.isDisposed || this.verdecken()), this);
    panel.disposed.connect(() => {
      messen.disconnect();
      clearInterval(this.takt);
      NotebookActions.executed.disconnect(gelaufen, this);
    });
    const beiDozent = beiWechsel(() => this.zeigen());
    panel.disposed.connect(beiDozent);
    void panel.revealed.then(() => panel.isDisposed || this.zeigen());
  }

  // ---- Fenster neben dem Schritt -------------------------------------------------------------------------

  /** Das Fenster neben dem Schritt, solange er eines hat */
  get fenster(): Modellfenster | Anwendungsfenster | null {
    return this.seitenstand ? (this.schritt?.anwendung ? this.anwendungen.get(this.schritt.anwendung.name)! : this.modellfenster) : null;
  }
  private fensterZeigen(): void {
    const { schritt: s, panel } = this;
    const modelle = s && !this.aus ? modelleVon(s) : [];
    const anwendung = s && !this.aus && !modelle.length ? s.anwendung : undefined;
    const halter = panel.content.node;
    halter.classList.toggle('binf-mit-modell', !!(modelle.length || anwendung));
    if (this.modellfenster) {
      this.modellfenster.node.hidden = !modelle.length;
    }
    this.anwendungen.forEach((f, name) => (f.node.hidden = name !== anwendung?.name));
    if (!s || (!modelle.length && !anwendung)) {
      this.seitenstand = '';
      return;
    }
    const einbauen = <T extends Modellfenster | Anwendungsfenster>(bauen: (holen: (name: string) => Promise<Blob>, knoepfe: HTMLElement[]) => T, text: string, zurueck: () => void): T => {
      const schmal = () => halter.classList.contains('binf-modell-schmal');
      const breite = knopf(schmal() ? 'Breiter' : 'Schmaler', () => {
        halter.classList.toggle('binf-modell-schmal');
        halter.querySelectorAll('.binf-modell-breite').forEach(k => (k.textContent = schmal() ? 'Breiter' : 'Schmaler'));
        this.beiWechsel?.();
      }, 'binf-modell-breite');
      const f = bauen(modellHolen(this.contents, PathExt.dirname(panel.context.path), panel.context.model.sharedModel.metadata), [breite, knopf(text, zurueck, '', 'Alles wieder wie am Anfang dieses Schritts')]);
      f.geaendert = () => this.beiWechsel?.();
      halter.append(f.node);
      panel.disposed.connect(() => f.weg());
      return f;
    };
    const offen = !!s.gesucht?.length && (this.gesuchtOffen || this.stufen[this.stufe]?.art === 'aufloesung');
    const stand = `${this.arbeit.schritt}:${offen}`;
    if (stand === this.seitenstand) {
      return;
    }
    this.seitenstand = stand;
    if (anwendung) {
      const { name } = anwendung;
      if (!this.anwendungen.has(name)) {
        this.anwendungen.set(name, einbauen((holen, k) => new Anwendungsfenster(name, holen, k), 'Von vorn', () => void this.anwendungen.get(name)!.zeigen(this.schritt!.anwendung!, true)));
      }
      void this.anwendungen.get(name)!.zeigen(anwendung);
      return;
    }
    this.modellfenster ??= einbauen((holen, k) => new Modellfenster(holen, k), 'Ansicht zurücksetzen', () => {
      this.seitenstand = '';
      this.fensterZeigen();
    });
    const werkzeuge = [...new Set([...(s.werkzeuge ?? VORGABE), ...(s.gesucht?.length ? ['waehlen'] : [])])];
    const ansicht: IAnsicht | undefined = offen ? { ...(s.ansicht ?? { ifcAnsicht: 1 }), auswahl: s.gesucht } : s.ansicht;
    void this.modellfenster.zeigen({ modelle, ansicht, werkzeuge });
  }
  private auswahlPruefen(): void {
    const falsch = auswahlPruefen(this.modellfenster!.auswahl.map(a => a.guid), this.schritt!.gesucht!);
    this.ergebnisse = [{ ausdruck: '', gut: !falsch, wert: '', hinweis: falsch ?? '' }];
    if (!falsch) {
      this.schaffen(this.arbeit.schritt);
    }
    this.zeigen();
  }

  // ---- Datenbank ----------------------------------------------------------------------

  get datenbank(): ISqlSeite['bild'] | null {
    return this.sql?.bild ?? null;
  }
  private async verbinden(): Promise<void> {
    const seite = (await this.app.commands.execute('binfbench-sql:lektion', { panel: this.panel as any })) as ISqlSeite | null;
    if (!seite || this.panel.isDisposed) {
      return;
    }
    this.sql = seite;
    seite.vorher = zelle => this.davorStellen(zelle);
    seite.bild.zurueck = () => this.datenbankZurueck();
    seite.bild.geschaltet = () => this.beiWechsel?.();
    seite.bild.zeigen(seite.bild.sicht);
    if (await seite.bereit) {
      this.arbeit.gelaufen = [];
    }
    if (!this.panel.isDisposed) {
      this.nachholen();
      this.zeigen();
    }
  }
  private codeIn(i: number): string {
    const { type, sharedModel } = this.panel.content.widgets[i].model;
    return type === 'code' ? sharedModel.getSource() : '';
  }
  private rolle(zelle: Cell): string | undefined {
    return (zelle.model.getMetadata(MERKMAL) as any)?.rolle;
  }
  /** Die Zelle, an deren Stelle die Lösung tritt, solange die Aufgabe offen ist */
  private aufgabenzelle(schritt: number): Cell | undefined {
    const da = this.panel.content.widgets.filter((z, i) => this.schrittVon(i) === schritt && z.model.type === 'code');
    return da.find(z => this.rolle(z) === 'aufgabe') ?? (['veraendern', 'fehler'].includes(this.arbeit.schritte[schritt]?.art) ? da.filter(z => this.rolle(z) === 'zelle').at(-1) : undefined);
  }
  /** Aller Code vor einem Schritt, der etwas an der Datenbank ändert. Offene Aufgaben vertritt ihre Lösung. */
  private davor(schritt: number): string[] {
    const liste: string[] = [];
    this.arbeit.schritte.slice(0, schritt).forEach((s, nr) => {
      const ersetzt = s.loesungCode && !this.arbeit.geschafft.includes(nr) ? this.aufgabenzelle(nr) ?? null : undefined;
      let fehlt = ersetzt !== undefined;
      this.panel.content.widgets.forEach((z, i) => {
        if (this.schrittVon(i) !== nr || this.rolle(z) === 'eigen' || this.rolle(z) === 'loesung') {
          return;
        }
        if (z === ersetzt) {
          liste.push(s.loesungCode!);
          fehlt = false;
        } else {
          liste.push(this.codeIn(i));
        }
      });
      if (fehlt) {
        liste.push(s.loesungCode!);
      }
    });
    return liste.filter(aendert);
  }
  /** Bringt die Datenbank genau auf den Stand nach diesem Code. Was schon darin steht, läuft nicht noch einmal. */
  private async stellen(soll: string[], vonVorn = false): Promise<boolean> {
    const ist = this.arbeit.gelaufen ?? [];
    const ziel = soll.map(kennung);
    const passt = !vonVorn && ist.length <= ziel.length && ist.every((k, i) => k === ziel[i]);
    if (!passt) {
      await this.sql!.zuruecksetzen();
    }
    for (const code of soll.slice(passt ? ist.length : 0)) {
      await this.sql!.lauf(code);
    }
    this.arbeit.gelaufen = ziel;
    return !passt;
  }
  private stellenUndMerken(soll: () => string[] | null, vonVorn = false): Promise<boolean> {
    const fertig = this.nachgeholt.then(async () => {
      const liste = this.panel.isDisposed ? null : soll();
      const zurueck = !!liste && (await this.stellen(liste, vonVorn));
      if (!this.panel.isDisposed) {
        this.merken();
      }
      return zurueck;
    });
    this.nachgeholt = fertig.catch(fehler => console.error(fehler));
    return fertig;
  }
  /**
   * Vor jeder Zelle: Steht ihre Änderung schon in der Datenbank, geht es erst auf den Stand davor zurück. So lässt sich
   * alles wiederholen, auch INSERT. Abfragen sehen nie Daten aus späteren Schritten.
   */
  private davorStellen(zelle: Cell): Promise<boolean> {
    const { widgets } = this.panel.content;
    const wo = widgets.indexOf(zelle);
    const schritt = this.schrittVon(wo);
    const code = this.codeIn(wo);
    const davor = this.davor(schritt);
    const ist = this.arbeit.gelaufen ?? [];
    const loesung = this.rolle(zelle) === 'loesung' ? this.aufgabenzelle(schritt) : undefined;
    const nebenan = widgets.flatMap((z, i) => (this.schrittVon(i) === schritt && z !== zelle && z !== loesung && (i < wo || !aendert(code)) && aendert(this.codeIn(i)) && ist.includes(kennung(this.codeIn(i))) ? [this.codeIn(i)] : []));
    if (aendert(code)) {
      return this.stellenUndMerken(() => [...davor, ...nebenan]).then(zurueck => {
        (this.arbeit.gelaufen ??= []).push(kennung(code));
        this.merken();
        return zurueck;
      });
    }
    // Was in diesem Schritt schon lief und inzwischen anders in der Zelle steht, bleibt für Abfragen stehen.
    const spaeter = new Set(widgets.flatMap((_, i) => (this.schrittVon(i) > schritt ? [kennung(this.codeIn(i))] : [])));
    const gut = davor.every((c, i) => kennung(c) === ist[i]) && !ist.slice(davor.length).some(k => spaeter.has(k));
    return gut ? Promise.resolve(false) : this.stellenUndMerken(() => [...davor, ...nebenan]);
  }
  /** Zurück auf den Stand vor diesem Schritt, zum Beispiel nach einem DELETE ohne WHERE */
  private async datenbankZurueck(): Promise<void> {
    await this.stellenUndMerken(() => this.davor(this.arbeit.schritt), true);
    this.sql?.bild.vergessen();
    await this.sql?.bild.malen();
  }

  // ---- Stand ------------------------------------------------------------------------

  get aus(): boolean {
    return !!this.arbeit.aus;
  }
  get lektion(): IArbeit {
    return this.arbeit;
  }
  /** Der Schritt, der zu sehen ist. Nach dem letzten kommt der Rückblick. */
  get schritt(): IArbeitsschritt | undefined {
    return this.arbeit.schritte[this.arbeit.schritt];
  }
  /** Seit wann die Vorführung läuft. Nach einer langen Pause ist es eine neue. */
  beginnen(): number {
    const { beginn } = this.arbeit;
    if (!beginn || Date.now() - beginn > 4 * 3600_000) {
      this.arbeit.beginn = Date.now();
      delete this.arbeit.pause;
      this.merken();
    }
    return this.arbeit.beginn!;
  }
  /** Uhr der Vorführung anhalten, weiterlaufen lassen oder auf null stellen */
  uhr(tun: 'halten' | 'null'): void {
    const { beginn = Date.now(), pause } = this.arbeit;
    if (tun === 'null') {
      this.arbeit.beginn = Date.now();
      delete this.arbeit.pause;
    } else if (pause) {
      this.arbeit.beginn = beginn + Date.now() - pause;
      delete this.arbeit.pause;
    } else {
      this.arbeit.pause = Date.now();
    }
    this.merken();
  }
  // ---- Eigenarbeit ----

  get arbeitetBis(): number {
    return this.bis;
  }
  /** Stellt die Zeit für die Eigenarbeit, 0 beendet sie. */
  arbeiten(bis: number): void {
    this.dauer = this.bis && bis ? this.dauer + bis - this.bis : bis - Date.now();
    this.bis = bis;
    clearInterval(this.takt);
    this.takt = bis ? window.setInterval(() => this.ticken(), 1000) : 0;
    this.zeigen();
  }
  restzeit(): string {
    const s = Math.ceil((this.bis - Date.now()) / 1000);
    return s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Die Zeit ist um';
  }
  private ticken(): void {
    const feld = this.innen.querySelector<HTMLElement>('.binf-lektion-uhr');
    if (feld) {
      feld.querySelector('strong')!.textContent = this.restzeit();
      feld.style.setProperty('--binf-rest', String(Math.max(0, Math.min(1, (this.bis - Date.now()) / this.dauer))));
      feld.toggleAttribute('data-um', this.bis <= Date.now());
    }
  }
  private arbeitsuhr(): HTMLElement {
    const uhr = el('div', 'binf-lektion-uhr', symbol('uhr'), el('strong'), el('span', '', 'Eigenarbeit'), el('i'));
    uhr.setAttribute('role', 'timer');
    uhr.setAttribute('aria-live', 'off');
    return uhr;
  }
  /** Nach der Eigenarbeit geht es weiter, ihre Uhr verschwindet dann von selbst. */
  private arbeitBeenden(): void {
    if (this.bis && (this.stufen[this.stufe]?.art === 'arbeit' || this.bis < Date.now())) {
      this.bis = 0;
      clearInterval(this.takt);
    }
  }

  /** Code eines Schritts für die Vorschau */
  codeVon(schritt: number): string {
    return this.panel.content.widgets.filter((z, i) => z.model.type === 'code' && this.schrittVon(i) === schritt).map(z => z.model.sharedModel.getSource().trim()).filter(Boolean).join('\n\n');
  }
  /** Codezeilen, auf die sich „Fehler finden“ bezieht */
  get codezeilen(): string[] {
    return this.code().flatMap(z => z.model.sharedModel.getSource().split('\n'));
  }
  get stufeJetzt(): number {
    return this.stufe;
  }
  /** Eine Lücke, die ihr selbst gefüllt habt, muss niemand mehr füllen. */
  private get zielstufe(): number {
    let i = this.stufe + 1;
    for (let s = this.stufen[i]; s?.art === 'gefuellt' && !this.lueckeLeer(s.nr); s = this.stufen[i]) {
      i++;
    }
    return i;
  }
  get naechste(): Stufe | undefined {
    return this.stufen[this.zielstufe];
  }
  private get stufen(): Stufe[] {
    return this.schritt ? stufen(this.schritt, this.vorfuehren) : [{ art: 'anfang' }];
  }

  private merken(): void {
    this.panel.context.model.setMetadata(MERKMAL, structuredClone(this.arbeit) as any);
  }

  /** Eingefügte Zellen gehören zum Schritt der Zelle davor. */
  private schrittVon(index: number): number {
    for (let i = index; i >= 0; i--) {
      const m = this.panel.content.widgets[i]?.model.getMetadata(MERKMAL) as { schritt: number } | undefined;
      if (m) {
        return m.schritt;
      }
    }
    return 0;
  }
  private an(zelle: Cell): boolean {
    const letzter = this.arbeit.schritte.length - 1;
    return this.schrittVon(this.panel.content.widgets.indexOf(zelle)) === Math.min(this.arbeit.schritt, letzter);
  }
  private zellen(): Cell[] {
    return this.panel.content.widgets.filter(z => this.an(z));
  }
  private code(): CodeCell[] {
    return this.zellen().filter((z): z is CodeCell => z instanceof CodeCell && !!z.model.sharedModel.getSource().trim() && (z.model.getMetadata(MERKMAL) as any)?.rolle !== 'eigen');
  }

  private verdecken(): void {
    for (const zelle of this.panel.content.widgets) {
      zelle.toggleClass('binf-lektion-verdeckt', !this.aus && !this.an(zelle));
    }
  }

  // ---- Gehen --------------------------------------------------------------------------

  gehe(schritt: number, stufe = 0, ausfuehren = true): void {
    this.arbeitBeenden();
    this.arbeit.schritt = Math.max(0, Math.min(schritt, this.arbeit.schritte.length));
    this.stufe = Math.max(0, stufe < 0 ? this.stufen.length + stufe : stufe);
    this.tipps = 0;
    this.gesuchtOffen = false;
    this.einwurf = -1;
    this.ergebnisse = null;
    this.meldung = '';
    this.arbeit.weiteste = Math.max(this.arbeit.weiteste ?? 0, this.arbeit.schritt);
    if (ausfuehren) {
      this.erlauben();
    }
    this.merken();
    this.zeigen();
    this.panel.content.node.querySelector('.jp-WindowedPanel-outer')?.scrollTo(0, 0);
    this.panel.content.node.scrollTo(0, 0);
    if (ausfuehren) {
      this.nachholen();
    }
  }

  async weiter(): Promise<void> {
    if (this.beschaeftigt || this.aus) {
      return;
    }
    const ziel = this.zielstufe;
    const naechste = this.stufen[ziel];
    if (!naechste) {
      if (this.schritt) {
        this.gehe(this.arbeit.schritt + 1);
      }
      return;
    }
    this.arbeitBeenden();
    this.stufe = ziel;
    if (naechste.art === 'gefuellt') {
      this.lueckeFuellen(naechste.nr);
    }
    if (naechste.art === 'loesung') {
      this.loesungZeigen();
    }
    if (naechste.art === 'arbeit') {
      this.bis = 0;
    }
    naechste.art === 'arbeit' ? this.arbeiten(Date.now() + this.schritt!.arbeitszeit! * 60_000) : this.zeigen();
    if (naechste.art === 'luecke') {
      this.zurLuecke(naechste.nr);
    }
    if (naechste.art === 'ergebnis') {
      if (this.schritt?.art === 'gemeinsam') {
        this.schaffen(this.arbeit.schritt); // Ab hier gilt der gemeinsam geschriebene Code.
      }
      const loesung = this.zellen().filter((z): z is CodeCell => z instanceof CodeCell && (z.model.getMetadata(MERKMAL) as any)?.rolle === 'loesung');
      await this.ausfuehren(this.vorfuehren && loesung.length ? loesung : this.code());
    }
  }

  zurueck(): void {
    if (this.stufe > 0) {
      this.arbeitBeenden();
      this.stufe--;
      this.zeigen();
    } else if (this.arbeit.schritt > 0) {
      this.gehe(this.arbeit.schritt - 1, this.vorfuehren ? -1 : 0);
    }
  }

  /** Wer in der Lektion weitergeht, führt ihren Code aus. Gespeichertes HTML in Ausgaben bleibt trotzdem gefiltert. */
  private erlauben(): void {
    this.erlaubt = true;
    for (const zelle of this.panel.context.model.cells) {
      if (zelle.type === 'code' && !(zelle.toJSON().outputs as unknown[]).length) {
        zelle.trusted = true;
      }
    }
  }

  /** Eine fremde Datei kann bei einem späteren Schritt beginnen. Von selbst läuft davon nichts. */
  private fragen(): void {
    if (this.gefragt || this.aus || !this.arbeit.schritt) {
      return;
    }
    this.gefragt = true;
    Notification.info('Diese Lektion wurde nicht in diesem Browser begonnen. Sollen die Zellen der früheren Schritte laufen? Sag nur Ja, wenn du weißt, woher die Datei kommt.', {
      autoClose: false, actions: [{ label: 'Ja, ausführen', callback: () => {
        if (!this.panel.isDisposed) {
          this.erlauben();
          this.nachholen();
        }
      } }]
    });
  }

  /** Führt den Code früherer Schritte unsichtbar nach, damit jeder Schritt für sich läuft, auch nach einem Sprung. Mit `vor` alles vor dieser Zelle. */
  private nachholen(vor?: number): void {
    if (this.istSql) {
      if (this.sql && !this.aus) {
        void this.stellenUndMerken(() => {
          const davor = this.davor(this.arbeit.schritt);
          const ist = this.arbeit.gelaufen ?? [];
          // Wer zurückgeht, sieht die Datenbank weiter so, wie sie zuletzt war.
          return davor.every((c, i) => kennung(c) === ist[i]) ? null : davor;
        }).then(() => Ablauf.beiJedem?.());
        this.sql.bild.vergessen();
        void this.sql.bild.malen();
      }
      return;
    }
    const schritt = vor === undefined ? this.arbeit.schritt : this.schrittVon(vor);
    const kernel = this.panel.sessionContext.session?.kernel;
    if (!kernel || this.aus || ['dead', 'restarting', 'autorestarting', 'terminating', 'unknown'].includes(kernel.status)) {
      return;
    }
    const ausfuehren = (code: string) => {
      const { done } = kernel.requestExecute({ code, silent: true, store_history: false, stop_on_error: false, allow_stdin: false });
      this.nachgeholt = done.catch(() => undefined); // Ein Neustart bricht die Reihe ab.
    };
    this.panel.content.widgets.forEach((zelle, i) => {
      const { id, sharedModel, type } = zelle.model;
      const code = sharedModel.getSource();
      if (type === 'code' && (vor === undefined ? this.schrittVon(i) < schritt : i < vor) && !this.gelaufen.has(id)) {
        this.gelaufen.add(id);
        if (code.trim() && !/\binput\s*\(/.test(code)) {
          ausfuehren(code);
        }
      }
    });
    // Baut ein Schritt auf einer Aufgabe auf, die noch offen ist, hilft die Lösung aus.
    this.arbeit.schritte.slice(0, schritt).forEach((s, i) => {
      if (s.loesungCode && !this.arbeit.geschafft.includes(i) && !this.gelaufen.has(`loesung${i}`) && !/\binput\s*\(/.test(s.loesungCode)) {
        this.gelaufen.add(`loesung${i}`);
        ausfuehren(s.loesungCode);
      }
    });
    Ablauf.beiJedem?.();
  }

  // ---- Rechnen und prüfen ----------------------------------------------------------------

  private async ausfuehren(zellen = this.code()): Promise<boolean> {
    if (!zellen.length || this.beschaeftigt) {
      return false;
    }
    this.beschaeftigt = true;
    this.zeigen();
    try {
      return await NotebookActions.runCells(this.panel.content, zellen, this.panel.sessionContext);
    } finally {
      this.beschaeftigt = false;
      if (!this.panel.isDisposed) {
        this.zeigen();
        this.panel.content.scrollToCell(zellen.at(-1)!).catch(() => undefined);
      }
    }
  }

  private nachAusfuehren(zelle: Cell): void {
    // Wer die Zelle selbst startet, statt auf „Weiter“ zu klicken, sieht das Ergebnis ebenfalls.
    if (!this.beschaeftigt && this.schritt?.art === 'vorhersagen' && this.stufe === 0 && this.an(zelle) && zelle === this.code().at(-1)) {
      this.stufe = 1;
      this.zeigen();
    }
  }

  /** In SQL reicht die Lösung, um zu prüfen: Verglichen wird, was herauskommt. */
  private prueft(s: IArbeitsschritt): boolean {
    return !!s.pruefungen?.length || (this.istSql && !!s.loesungCode && ['veraendern', 'loesen', 'fehler', 'gemeinsam'].includes(s.art));
  }
  private async inDatenbankPruefen(s: IArbeitsschritt, eigene: CodeCell[]): Promise<IErgebnis[]> {
    await this.nachgeholt;
    const davor = this.davor(this.arbeit.schritt);
    const code = eigene.map(z => z.model.sharedModel.getSource());
    const fragen = (s.pruefungen ?? []).flatMap(p => [p.ausdruck, /^\s*(select|with)\b/i.test(p.erwartet) ? p.erwartet : '']);
    const eigen = await this.sql!.probe([...davor, ...code], fragen);
    if (fragen.length) {
      return s.pruefungen!.map((p, i) => {
        const ist = eigen.fragen[2 * i];
        const soll = eigen.fragen[2 * i + 1];
        if (typeof ist === 'string') {
          return { ausdruck: p.ausdruck, gut: false, wert: '', hinweis: p.hinweis ?? ist };
        }
        const text = ist.zeilen.map(z => z.map(w => w ?? 'NULL').join(', ')).join('; ');
        const falsch = typeof soll === 'object' ? abweichung(ist, soll, sortiert(p.erwartet)) : gleich(text, p.erwartet) ? null : `Erwartet: ${p.erwartet}`;
        return { ausdruck: p.ausdruck, gut: !falsch, wert: ist.zeilen.length < 4 ? text || 'keine Zeile' : '', hinweis: falsch ? p.hinweis ?? falsch : '' };
      });
    }
    const loesung = s.loesungCode!;
    const ersetzt = this.aufgabenzelle(this.arbeit.schritt);
    const soll = await this.sql!.probe([...davor, ...eigene.filter(z => z !== ersetzt).map(z => z.model.sharedModel.getSource()), loesung]);
    const falsch = aendert(loesung) ? tabellenAbweichung(eigen.tabellen, soll.tabellen) : soll.letztes && abweichung(eigen.letztes, soll.letztes, sortiert(loesung));
    return [{ ausdruck: '', gut: !falsch, wert: '', hinweis: falsch ?? '' }];
  }

  private async pruefen(): Promise<void> {
    const s = this.schritt;
    const kernel = this.panel.sessionContext.session?.kernel;
    if (!s || !this.prueft(s) || !(kernel || this.sql) || this.beschaeftigt) {
      return;
    }
    const nummer = this.arbeit.schritt;
    this.ergebnisse = null;
    this.meldung = '';
    // Die aufgedeckte Lösung zählt nicht als eigene Antwort.
    const eigene = this.code().filter(z => (z.model.getMetadata(MERKMAL) as any)?.rolle !== 'loesung');
    if (!eigene.length) {
      this.meldung = 'Schreib zuerst deinen Code in die Zelle.';
      return this.zeigen();
    }
    this.beschaeftigt = true;
    this.zeigen();
    try {
      if (!(await NotebookActions.runCells(this.panel.content, eigene, this.panel.sessionContext))) {
        this.meldung = 'Dein Code bricht mit einem Fehler ab. Was er bedeutet, steht unter der Zelle.';
        return;
      }
      if (this.sql) {
        const ergebnisse = await this.inDatenbankPruefen(s, eigene);
        if (this.arbeit.schritt === nummer) {
          this.ergebnisse = ergebnisse;
          if (ergebnisse.every(e => e.gut)) {
            this.schaffen(nummer);
          }
        }
        return;
      }
      const antwort = kernel!.requestExecute({
        code: `__import__('binf.lektion').lektion.pruefen(${JSON.stringify(JSON.stringify(s.pruefungen))})`, store_history: false, allow_stdin: false
      });
      let text = '';
      antwort.onIOPub = n => {
        if (n.header.msg_type === 'stream') {
          text += (n as KernelMessage.IStreamMsg).content.text;
        }
      };
      await antwort.done;
      if (this.arbeit.schritt !== nummer) {
        return;
      }
      if (!text.includes(MARKE)) {
        this.meldung = 'Die Prüfung hat nicht geklappt. Drück oben auf „Neustart“ und versuch es noch einmal.';
        return;
      }
      this.ergebnisse = JSON.parse(text.slice(text.indexOf(MARKE) + MARKE.length));
      if (this.ergebnisse!.every(e => e.gut)) {
        this.schaffen(nummer);
      }
    } catch (fehler) {
      console.error(fehler);
      this.meldung = this.sql ? 'Die Prüfung hat nicht geklappt. Versuch es noch einmal.' : 'Python wurde unterbrochen. Versuch es noch einmal.';
    } finally {
      this.beschaeftigt = false;
      if (!this.panel.isDisposed) {
        this.zeigen();
      }
    }
  }

  private schaffen(nummer: number): void {
    if (!this.arbeit.geschafft.includes(nummer)) {
      this.arbeit.geschafft.push(nummer);
      this.merken();
      this.kopfZeigen();
    }
  }
  private eintragen(stand: string[]): void {
    (this.arbeit.eingaben ??= {})[this.arbeit.schritt] = stand;
    this.merken();
  }
  private zeileWaehlen(zeile: number): void {
    this.eintragen([String(zeile)]);
    if (zeile === this.schritt?.fehlerzeile && !this.schritt.pruefungen?.length) {
      this.schaffen(this.arbeit.schritt);
    }
    this.zeigen();
  }
  /** Die geordneten Zeilen werden zur Zelle und laufen gleich. */
  private async geordnet(): Promise<void> {
    this.schaffen(this.arbeit.schritt);
    this.loesungZeigen();
    await this.ausfuehren();
  }
  /** Wer die Übung schon geschafft hat, braucht keine Auflösung. */
  private get gefunden(): boolean {
    const nr = this.arbeit.schritt;
    return this.arbeit.geschafft.includes(nr) || (this.schritt?.art === 'fehler' && Number(this.arbeit.eingaben?.[nr]?.[0]) === this.schritt.fehlerzeile);
  }
  private get loesungDa(): boolean {
    return this.zellen().some(z => (z.model.getMetadata(MERKMAL) as any)?.rolle === 'loesung');
  }

  private loesungZeigen(): void {
    const code = this.schritt?.loesungCode;
    if (!code || this.loesungDa) {
      return;
    }
    const { content } = this.panel;
    const index = content.widgets.indexOf(this.zellen().at(-1)!) + 1;
    content.model!.sharedModel.insertCell(index, {
      cell_type: 'code', source: (this.schritt!.art === 'ordnen' || code.startsWith('%%') ? '' : this.istSql ? '-- Eine mögliche Lösung\n' : '# Eine mögliche Lösung\n') + code,
      metadata: { [MERKMAL]: { schritt: this.arbeit.schritt, rolle: 'loesung' } }
    } as any);
    this.verdecken();
    content.activeCellIndex = index;
    void content.scrollToItem(index, 'smart').catch(() => undefined);
  }

  /** Die Zelle, in der Varianten landen: die letzte mit Code, aber nicht die aufgedeckte Lösung */
  private probe(): CodeCell | undefined {
    return this.zellen().filter((z): z is CodeCell => z instanceof CodeCell && !['loesung', 'eigen', 'vorn'].includes((z.model.getMetadata(MERKMAL) as any)?.rolle)).at(-1);
  }
  get varianteJetzt(): number {
    return (this.probe()?.model.getMetadata(MERKMAL) as any)?.variante ?? -1;
  }
  /** Setzt eine Variante ein, -1 holt den Code zurück, der vorher dastand. */
  variante(nr: number): void {
    const zelle = this.probe();
    if (!zelle) {
      return;
    }
    const m = { ...(zelle.model.getMetadata(MERKMAL) as any) };
    m.ausgang ??= zelle.model.sharedModel.getSource();
    zelle.model.sharedModel.setSource(nr < 0 ? m.ausgang : this.schritt!.varianten![nr].code);
    zelle.model.outputs.clear();
    if (nr < 0) {
      delete m.ausgang;
      delete m.variante;
    } else {
      m.variante = nr;
    }
    zelle.model.setMetadata(MERKMAL, m);
    this.ergebnisse = null;
    this.zeigen();
  }
  /** Knöpfe für die Varianten dieses Schritts */
  varianten(): HTMLButtonElement[] {
    const jetzt = this.varianteJetzt;
    const liste = (this.schritt?.varianten ?? []).map((v, i) => {
      const k = knopf(v.name, () => this.variante(i), '', 'Setzt diesen Code in die Zelle');
      k.setAttribute('aria-pressed', String(i === jetzt));
      return k;
    });
    return jetzt >= 0 ? [...liste, knopf('Zurück zum Ausgang', () => this.variante(-1))] : liste;
  }

  private async loesungFragen(): Promise<void> {
    if (!this.arbeit.geschafft.includes(this.arbeit.schritt)) {
      const { button } = await showDialog({
        title: 'Lösung zeigen?',
        body: 'Am meisten lernst du, wenn du es erst selbst versuchst. Dein eigener Code bleibt stehen.',
        buttons: [Dialog.cancelButton({ label: 'Weiter versuchen' }), Dialog.okButton({ label: 'Lösung zeigen' })]
      });
      if (!button.accept) {
        return;
      }
    }
    this.loesungZeigen();
    this.zeigen();
  }

  private async schrittweise(): Promise<void> {
    const zelle = this.code()[0];
    if (zelle) {
      // Der Debugger hält in der nächsten Ausführung an. Das darf keine nachgeholte sein.
      const { sessionContext } = this.panel;
      for (let i = 0; i < 300 && sessionContext.session?.kernel?.status !== 'idle' && !this.panel.isDisposed; i++) {
        await new Promise(weiter => setTimeout(weiter, 200));
      }
      await this.nachgeholt;
      this.app.shell.activateById(this.panel.id);
      this.panel.content.activeCellIndex = this.panel.content.widgets.indexOf(zelle);
      await this.app.commands.execute('binfbench-editor:debuggen');
    }
  }

  // ---- Lücken -----------------------------------------------------------------------------

  private lueckeLeer(nr: number): boolean {
    const luecke = this.schritt?.luecken?.[nr];
    const code = this.probe()?.model.sharedModel.getSource();
    return !!luecke && code !== undefined && istLeer(code, nr + 1, luecke);
  }
  /** Die Lücke, an der ihr gerade arbeitet */
  get lueckeJetzt(): number {
    const jetzt = this.stufen[this.stufe];
    return jetzt?.art === 'luecke' || jetzt?.art === 'gefuellt' ? jetzt.nr : -1;
  }
  /** „Weiter“ füllt nur leere Lücken. Mit dem Knopf ersetzt die Musterlösung auch, was schon dasteht. */
  lueckeFuellen(nr: number, ganz = false): void {
    const zelle = this.probe();
    const luecke = this.schritt?.luecken?.[nr];
    if (zelle && luecke) {
      const { sharedModel } = zelle.model;
      sharedModel.setSource((ganz ? ersetzen : fuellen)(sharedModel.getSource(), nr + 1, luecke));
      this.zeigen();
    }
  }
  /** Für den Fall, dass die Zeit knapp wird: alles, was noch leer ist, auf einmal */
  alleFuellen(): void {
    const letzte = this.schritt!.luecken!.length - 1;
    for (let i = 0; i <= letzte; i++) {
      this.lueckeFuellen(i);
    }
    this.stufe = this.stufen.findIndex(x => x.art === 'gefuellt' && x.nr === letzte);
    this.zeigen();
  }
  get leereLuecken(): number {
    return this.schritt?.luecken?.filter((_, i) => this.lueckeLeer(i)).length ?? 0;
  }
  /** Springt zur Lücke und markiert den Platzhalter. Was man tippt, ersetzt ihn. */
  private zurLuecke(nr: number): void {
    const { content } = this.panel;
    const zelle = this.probe();
    const zeile = zelle ? lueckeFinden(zelle.model.sharedModel.getSource(), nr + 1) : 0;
    if (!zelle || !zeile) {
      return;
    }
    if (!zelle.editor) {
      // Der Editor einer Zelle entsteht erst, wenn sie zu sehen ist.
      void content.scrollToCell(zelle).then(() => zelle.ready).then(() => zelle.editor && this.probe() === zelle && this.zurLuecke(nr), () => undefined);
      return;
    }
    zeileZeigen(zelle, zeile);
    zeileHolen(zelle, zeile);
    content.activeCellIndex = content.widgets.indexOf(zelle);
    content.mode = 'edit';
    const text = zelle.editor.getLine(zeile) ?? '';
    const spalte = text.length - text.trimStart().length;
    zelle.editor.setSelection({ start: { line: zeile, column: text.trim() === '...' ? spalte : text.length }, end: { line: zeile, column: text.length } });
    zelle.editor.focus();
  }
  private lueckenZeigen(s: IArbeitsschritt): HTMLElement[] {
    const jetzt = this.lueckeJetzt;
    const reihe = el('div', 'binf-lektion-auswahl binf-luecken', ...s.luecken!.map((l, i) => {
      const k = knopf(`Lücke ${i + 1}`, () => {
        if (this.vorfuehren) {
          this.stufe = this.stufen.findIndex(x => x.art === 'luecke' && x.nr === i);
          this.zeigen();
        }
        this.zurLuecke(i);
      }, '', l.text ?? '');
      if (!this.lueckeLeer(i)) {
        k.append(' ✓');
      }
      if (i === jetzt) {
        k.setAttribute('aria-current', 'step');
        this.zeileZeigen(lueckeFinden(this.probe()?.model.sharedModel.getSource() ?? '', i + 1));
      }
      return k;
    }));
    const text = jetzt < 0 ? satz(this.vorfuehren ? 'Diese Lücken füllen wir gemeinsam.' : s.luecken!.every((_, i) => !this.lueckeLeer(i)) ? 'Alle Lücken sind gefüllt. Führ den Code aus und schau, was herauskommt.' : 'In den Lücken fehlt noch Code. Ein Klick springt zur Stelle.', 'binf-lektion-frage')
      : satz(s.luecken![jetzt].text || 'Was kommt hier hinein?', 'binf-lektion-frage');
    if (jetzt >= 0) {
      text.prepend(el('span', 'binf-lektion-ort', `Schritt ${this.arbeit.schritt + 1}, Lücke ${jetzt + 1}`));
    }
    return [text, reihe];
  }

  // ---- Mit vorn mitgehen --------------------------------------------------------------------

  /** Zeigt eine Textdatei fertig gesetzt */
  ansehen(path: string): void {
    void this.app.commands.execute('docmanager:open', { path, factory: 'Markdown Preview' });
  }
  get contents() {
    return this.app.serviceManager.contents;
  }
  /** Alle Codezellen mit ihrem Schritt, damit Studierende sie übernehmen können */
  codeStand(): ICode[] {
    return this.panel.content.widgets.flatMap((z, i) => (z.model.type === 'code'
      ? [{ schritt: this.schrittVon(i), rolle: (z.model.getMetadata(MERKMAL) as any)?.rolle, code: z.model.sharedModel.getSource() }] : []));
  }
  private zelleZu([schritt, rolle, nr]: IVorn): Cell | undefined {
    return this.panel.content.widgets.filter(z => {
      const m = z.model.getMetadata(MERKMAL) as any;
      return z.model.type === 'code' && m?.schritt === schritt && m.rolle === rolle;
    })[nr];
  }
  private lueckenVon([schritt, rolle, nr]: IVorn): IOffen[] {
    return rolle === 'aufgabe' && !nr ? this.arbeit.schritte[schritt]?.luecken ?? [] : [];
  }
  /** Hat jemand hier selbst geschrieben, seit das Notebook kam oder zuletzt etwas übernommen wurde? */
  private selbst(zelle: Cell, v: IVorn): boolean {
    const code = zelle.model.sharedModel.getSource();
    return !!code.trim() && code !== (zelle.model.getMetadata(MERKMAL) as any).vorn && code !== Ablauf.vorn?.(this)?.basis.get(schluessel(v));
  }
  /**
   * Setzt Code von vorn in eine Zelle. Maßgeblich ist immer, was vorn steht. Weicht der eigene Code ab, bleibt er als
   * auskommentierte Kopie in einer Zelle darunter. Es läuft dabei nichts.
   */
  private uebernehmen(v: IVorn, neu = v[3]): void {
    const [schritt, rolle] = v;
    const { content } = this.panel;
    const notebook = content.model!.sharedModel;
    const zelle = this.zelleZu(v);
    if (!zelle) {
      const letzte = content.widgets.reduce((l, _, i) => (this.schrittVon(i) === schritt ? i : l), -1);
      if (letzte >= 0) {
        notebook.insertCell(letzte + 1, { cell_type: 'code', source: neu, metadata: { [MERKMAL]: { schritt, rolle, vorn: neu } } } as any);
      }
      return;
    }
    const alt = zelle.model.sharedModel.getSource();
    if (neu === alt) {
      return;
    }
    if (this.selbst(zelle, v) && ginge(alt, neu, this.lueckenVon(v))) {
      notebook.insertCell(content.widgets.indexOf(zelle) + 1, { cell_type: 'code', source: auskommentieren(alt, this.istSql), metadata: { [MERKMAL]: { schritt, rolle: 'eigen' } } } as any);
    }
    // Steht in einer Lücke noch Eigenes, gilt die Zelle weiter als selbst geschrieben.
    const gemischt = this.lueckenVon(v).some((l, i) => !istLeer(neu, i + 1, l) && inhalt(neu, i + 1, l) !== inhalt(v[3], i + 1, l));
    const { vorn: _, ...m } = zelle.model.getMetadata(MERKMAL) as any;
    this.einsetzen(zelle, neu, gemischt ? m : { ...m, vorn: neu });
  }
  /** In wie vielen Zellen eigener Code einer Fassung von vorn weichen müsste */
  eigeneZellen(zellen: IVorn[]): number {
    return zellen.filter(v => {
      const zelle = this.zelleZu(v);
      return !!zelle && this.selbst(zelle, v) && ginge(zelle.model.sharedModel.getSource(), v[3], this.lueckenVon(v));
    }).length;
  }
  /** Alles so wie vorn, an derselben Stelle. Wer das anklickt, führt den früheren Code mit aus. */
  aufStand(zellen: IVorn[], schritt: number): void {
    zellen.forEach(v => this.uebernehmen(v));
    this.gehe(schritt);
    void this.panel.context.save();
  }
  /** Folgen: Neues von vorn kommt von selbst, außer in Zellen, in denen jemand selbst schreibt. Ausgeführt wird dabei nichts. */
  folgen(stand: IStand, springen: boolean): void {
    for (const v of stand.zellen) {
      const zelle = this.zelleZu(v);
      if (!zelle || !this.selbst(zelle, v)) {
        this.uebernehmen(v);
      }
    }
    if (springen && this.arbeit.schritt !== stand.schritt) {
      this.gehe(stand.schritt, 0, false);
    } else {
      this.zeigen();
    }
    void this.panel.context.save();
  }
  /** Folgen: dorthin, wo vorn gerade gearbeitet wird. Der eigene Cursor bleibt, wo er ist. */
  ortZeigen(ort: IOrt | null): void {
    const ziel = ort?.[0] === this.arbeit.schritt ? this.zelleZu([ort[0], ort[1], ort[2], '']) : undefined;
    for (const z of this.panel.content.widgets) {
      if (z !== ziel) {
        vornMarkieren(z, null);
      }
    }
    if (ziel && ort) {
      // In einer Zelle mit eigenem Code stimmen die Zeilen nicht überein.
      const zeile = this.selbst(ziel, [ort[0], ort[1], ort[2], '']) ? null : ort[3];
      void this.panel.content.scrollToCell(ziel).then(() => ziel.ready).then(() => {
        if (!ziel.isDisposed) {
          vornMarkieren(ziel, zeile);
          zeileInsBild(ziel, zeile ?? 1);
        }
      }, () => undefined);
    }
  }
  /** Zelle und Zeile, in der hier gerade der Cursor steht */
  get cursor(): IOrt | null {
    const { widgets, activeCellIndex, activeCell } = this.panel.content;
    if (activeCell?.model.type !== 'code') {
      return null;
    }
    const davor = widgets.slice(0, activeCellIndex + 1).filter(z => z.model.type === 'code').length;
    const [schritt, rolle, nr] = nummerieren(this.codeStand())[davor - 1];
    return [schritt, rolle, nr, (activeCell.editor?.getCursorPosition().line ?? 0) + 1];
  }
  /** Gibt es davor Code, den das laufende Python noch nicht kennt? */
  get etwasOffen(): boolean {
    if (this.istSql) {
      const ist = this.arbeit.gelaufen ?? [];
      return this.davor(this.arbeit.schritt).some((c, i) => kennung(c) !== ist[i]);
    }
    return this.panel.content.widgets.some((z, i) => z.model.type === 'code' && this.schrittVon(i) < this.arbeit.schritt && !!z.model.sharedModel.getSource().trim() && !this.gelaufen.has(z.model.id));
  }
  /** Startet Python noch, läuft der Code, sobald es bereit ist. */
  async bisHierAusfuehren(): Promise<void> {
    this.erlauben();
    await this.pythonBereit();
    if (!this.panel.isDisposed) {
      this.nachholen();
    }
  }
  private async pythonBereit(): Promise<void> {
    if (this.istSql) {
      return this.sqlBereit;
    }
    const { sessionContext } = this.panel;
    for (let i = 0; i < 300 && !this.panel.isDisposed && !['idle', 'busy'].includes(sessionContext.session?.kernel?.status ?? ''); i++) {
      await new Promise(weiter => setTimeout(weiter, 200));
    }
  }

  /** Stand von vorn und das verteilte Notebook. Ohne Live-Runde gibt es beides nicht. */
  static vorn: ((ablauf: Ablauf) => { stand: IStand; basis: Basis; alle: boolean } | null) | null = null;
  /**
   * Zellen, die anders sind als vorn, mit dem Code, der nach dem Übernehmen darin stünde. Solange eine Lücke vorn leer
   * ist, gibt es dort nichts zu übernehmen. `alle` nimmt auch Zellen dazu, die nur hier jemand geändert hat.
   */
  unterschiede(alle: boolean): { v: IVorn; zelle?: Cell; neu: string }[] {
    const vorn = this.vorfuehren || this.aus ? null : Ablauf.vorn?.(this);
    if (!vorn) {
      return [];
    }
    const { stand, basis } = vorn;
    const dabei = new Set(stand.zellen.map(schluessel));
    const unberuehrt = !alle ? [] : [...basis].filter(([k]) => !dabei.has(k)).map(([k, code]): IVorn => {
      const [schritt, rolle, nr] = k.split(' ');
      return [Number(schritt), rolle, Number(nr), code];
      // Eigene Lösungen sind keine Abweichung, solange die Aufgabe vorn noch offen ist.
    }).filter(v => v[0] >= (stand.ab ?? 0) && v[0] <= stand.schritt && v[1] !== 'aufgabe' && v[3].trim() && this.zelleZu(v));
    return [...stand.zellen, ...unberuehrt].sort((a, b) => a[0] - b[0]).flatMap(v => {
      const zelle = this.zelleZu(v);
      const alt = zelle?.model.sharedModel.getSource();
      const neu = alt === undefined ? v[3] : mischen(v[3], alt, this.lueckenVon(v));
      return neu.trimEnd() !== alt?.trimEnd() ? [{ v, zelle, neu }] : [];
    });
  }
  /** Nur die Zeilen, die anders sind, und je eine davor und danach */
  private zeilenUnterschied(alt: string, neu: string): HTMLElement {
    const zeilen = unterschied(alt, neu);
    const kasten = el('div', 'binf-vorn-zeilen');
    let luecke = false;
    zeilen.forEach(([art, text], i) => {
      if (![i - 1, i, i + 1].some(k => zeilen[k] && zeilen[k][0] !== 'gleich')) {
        luecke ||= !!kasten.childElementCount;
        return;
      }
      if (luecke) {
        kasten.append(el('div', '', '⋮'));
        luecke = false;
      }
      const wer = { gleich: '', weg: 'du', neu: 'vorn' }[art];
      const zeile = el('div', '', el('small', '', wer), el(art === 'weg' ? 'del' : art === 'neu' ? 'ins' : 'span', '', text || ' '));
      zeile.dataset.art = art;
      kasten.append(zeile);
    });
    return kasten;
  }
  /**
   * Übernimmt Zellen von vorn und führt genau diese aus, der Reihe nach. Was sie aus dem Code davor brauchen, läuft
   * unsichtbar mit.
   */
  async uebernehmenUndAusfuehren(liste: { v: IVorn; neu: string }[]): Promise<void> {
    liste.forEach(({ v, neu }) => this.uebernehmen(v, neu));
    const { widgets } = this.panel.content;
    const neue = liste.map(({ v }) => this.zelleZu(v)).filter((z): z is CodeCell => z instanceof CodeCell).sort((a, b) => widgets.indexOf(a) - widgets.indexOf(b));
    if (neue.length) {
      // Was weiter hinten schon lief, hat noch mit dem alten Code gerechnet.
      widgets.slice(widgets.indexOf(neue[0])).forEach(z => this.gelaufen.delete(z.model.id));
    }
    this.zeigen();
    void this.panel.context.save();
    this.erlauben();
    await this.pythonBereit();
    for (const zelle of neue) {
      if (!this.panel.isDisposed && !zelle.isDisposed) {
        this.nachholen(this.panel.content.widgets.indexOf(zelle));
        await this.ausfuehren([zelle]);
      }
    }
    if (!this.panel.isDisposed) {
      this.nachholen();
    }
  }
  /** Zeigt an jeder Zelle, was vorn anders ist. Jede Zelle entscheidet man für sich. */
  private vornZeigen(): void {
    const { widgets } = this.panel.content;
    const alle = !!Ablauf.vorn?.(this)?.alle;
    const letzte = this.zellen().at(-1);
    const neues = this.unterschiede(alle).filter(({ v }) => v[0] === this.arbeit.schritt).map(u => ({ ...u, zelle: u.zelle ?? letzte }));
    for (const zelle of widgets) {
      const alt = zelle.node.querySelector<HTMLElement>(':scope > .binf-vorn');
      const kopie = !this.vorfuehren && (zelle.model.getMetadata(MERKMAL) as any)?.rolle === 'eigen' && this.an(zelle);
      const hier = neues.filter(n => n.zelle === zelle);
      const code = zelle.model.sharedModel.getSource();
      const bloecke = hier.map(({ v, neu }) => {
        const da = !!this.zelleZu(v);
        const luecken = this.lueckenVon(v);
        const einzeln = luecken.length > 1 ? gefuellte(v[3], luecken).filter(([nr, text]) => inhalt(code, nr + 1, luecken[nr]) !== text) : [];
        return { v, neu, da, einzeln, luecken };
      });
      const merkmal = JSON.stringify([kopie, alle, code, bloecke]);
      if (!bloecke.length && !kopie) {
        alt?.remove();
        continue;
      }
      if (alt?.dataset.stand === merkmal) {
        continue;
      }
      const tun = (aendern: () => void) => () => {
        aendern();
        this.zeigen();
        void this.panel.context.save();
      };
      // Tippt vorn jemand weiter, bleibt auf- oder zugeklappt, was hier jemand so gestellt hat.
      const offen = alt && alt.dataset.alle === String(alle) ? [...alt.querySelectorAll('details')].map(d => d.open) : [];
      const aufklappen = (titel: string, inhalt: HTMLElement) => {
        const d = el('details', '', el('summary', '', titel), inhalt);
        d.open = offen.shift() ?? alle;
        return d;
      };
      const leiste = el('div', 'binf-vorn', ...bloecke.map(({ v, neu, da, einzeln, luecken }) => el('div', '',
        aufklappen(da ? 'Vorn steht hier anderer Code' : 'Vorn ist eine Zelle dazugekommen', this.zeilenUnterschied(da ? code : '', neu)),
        el('div', 'binf-lektion-leiste', knopf('Übernehmen', tun(() => this.uebernehmen(v, neu)), 'binf-lektion-haupt', 'Dein eigener Code bleibt als Kopie darunter'),
          knopf('Übernehmen und ausführen', () => this.uebernehmenUndAusfuehren([{ v, neu }]), '', 'Was die Zelle aus früheren Schritten braucht, läuft vorher mit'),
          ...(einzeln.length ? einzeln.map(([nr, text]) => knopf(`Nur Lücke ${nr + 1}`, tun(() => this.uebernehmen(v, ersetzen(code, nr + 1, { ...luecken[nr], code: text }))))) : [])))),
      ...(kopie ? [el('div', 'binf-lektion-leiste', knopf('Wieder einsetzen', tun(() => this.kopieZurueck(zelle)), '', 'Setzt deinen Code wieder in die Zelle darüber'),
        knopf('Kopie löschen', tun(() => this.loeschen(zelle))))] : []));
      leiste.dataset.stand = merkmal;
      leiste.dataset.alle = String(alle);
      // Wer hier klickt oder tippt, meint nicht den Editor der Zelle.
      for (const art of ['mousedown', 'keydown', 'dblclick'] as const) {
        leiste.addEventListener(art, e => e.stopPropagation());
      }
      alt?.remove();
      zelle.node.append(leiste);
    }
  }
  private loeschen(zelle: Cell): void {
    const { content } = this.panel;
    content.model!.sharedModel.deleteCell(content.widgets.indexOf(zelle));
  }
  private kopieZurueck(kopie: Cell): void {
    const { widgets } = this.panel.content;
    let i = widgets.indexOf(kopie) - 1;
    while (i >= 0 && (widgets[i].model.type !== 'code' || (widgets[i].model.getMetadata(MERKMAL) as any)?.rolle === 'eigen')) {
      i--;
    }
    if (i >= 0 && this.schrittVon(i) === this.arbeit.schritt) {
      const { vorn: _, ...m } = (widgets[i].model.getMetadata(MERKMAL) as any) ?? {};
      this.einsetzen(widgets[i], einkommentieren(kopie.model.sharedModel.getSource()), m);
      this.loeschen(kopie);
    }
  }
  private einsetzen(zelle: Cell, code: string, merkmal: object): void {
    zelle.model.sharedModel.setSource(code);
    if (zelle instanceof CodeCell) {
      zelle.model.outputs.clear();
    }
    zelle.model.setMetadata(MERKMAL, merkmal as any);
    this.gelaufen.delete(zelle.model.id);
    this.ergebnisse = null;
  }
  // ---- Anzeige ----------------------------------------------------------------------------

  schalten(aus: boolean): void {
    this.arbeit.aus = aus;
    this.merken();
    this.zeigen();
    this.nachholen();
  }

  zeigen(): void {
    this.verdecken();
    this.fensterZeigen();
    this.kopfZeigen();
    this.fuss.setHidden(this.aus);
    this.panel.toggleClass('binf-lektion-an', !this.aus);
    if (!this.aus) {
      this.fussZeigen();
    }
    this.vornZeigen();
    this.beiWechsel?.();
    Ablauf.beiJedem?.();
  }

  private kopfZeigen(): void {
    const { titel, schritte, schritt, geschafft } = this.arbeit;
    const teile: HTMLElement[] = [el('strong', '', titel)];
    if (!this.aus) {
      const wahl = el('select');
      wahl.setAttribute('aria-label', 'Zu einem Schritt springen');
      schritte.forEach((s, i) => wahl.append(new Option(`Schritt ${i + 1} von ${schritte.length}: ${s.titel}${geschafft.includes(i) ? ' ✓' : ''}`, String(i))));
      wahl.append(new Option('Rückblick', String(schritte.length)));
      wahl.value = String(schritt);
      wahl.addEventListener('change', () => this.gehe(Number(wahl.value)));
      const balken = el('div', 'binf-lektion-balken');
      balken.append(el('div'));
      (balken.firstChild as HTMLElement).style.width = `${(100 * schritt) / schritte.length}%`;
      teile.push(wahl, balken);
    }
    const rechts = el('div', 'binf-lektion-rechts');
    if (!this.vorfuehren) {
      if (!this.aus && istDozent()) {
        rechts.append(knopf('Vorführen', () => this.vorfuehrenStarten(true), '', 'Referentenansicht hier, Publikumsfenster auf dem Beamer'));
      }
      rechts.append(knopf(this.aus ? 'Als Lektion zeigen' : 'Alles zeigen', () => this.schalten(!this.aus), '', this.aus ? 'Schritt für Schritt weitergehen' : 'Zeigt das ganze Notebook auf einmal'));
    } else {
      rechts.append(knopf('Beenden', this.beenden, '', 'Vorführung beenden (Esc)'));
    }
    this.kopf.node.replaceChildren(...teile, rechts);
  }

  private fussZeigen(): void {
    // Während jemand tippt, darf das Feld nicht neu entstehen.
    const feld = this.innen.querySelector<HTMLInputElement>('input[type=text]');
    const warFokus = this.innen.contains(document.activeElement);
    const alt = feld?.value ?? '';
    const s = this.schritt;
    const inhalt = el('div', 'binf-lektion-inhalt');
    inhalt.setAttribute('aria-live', 'polite');
    const leiste = el('div', 'binf-lektion-leiste');
    this.innen.replaceChildren(inhalt, leiste);
    this.uebung = null;
    const jetzt = this.stufen[this.stufe] ?? this.stufen[0];

    for (const zelle of this.panel.content.widgets) {
      zeileZeigen(zelle, null);
    }
    if (!s) {
      inhalt.append(...this.rueckblick());
    } else {
      inhalt.append(...this.inhalt(s, jetzt, alt));
    }
    if (this.bis) {
      inhalt.prepend(this.arbeitsuhr());
      this.ticken();
    }

    const zurueck = knopf('Zurück', () => this.zurueck());
    zurueck.disabled = this.beschaeftigt || (!this.arbeit.schritt && !this.stufe);
    const { naechste } = this;
    const text = naechste?.art === 'ergebnis' ? (s?.art === 'vorhersagen' ? 'Ausführen und vergleichen' : 'Code ausführen') : naechste?.art === 'loesung' ? 'Lösung zeigen'
      : naechste?.art === 'zeile' ? 'Nächste Zeile' : naechste?.art === 'arbeit' ? 'Eigenarbeit starten' : naechste?.art === 'aufloesung' && !this.gefunden ? 'Auflösen'
      : naechste ? 'Weiter' : this.arbeit.schritt === this.arbeit.schritte.length - 1 ? 'Zum Rückblick' : 'Nächster Schritt';
    leiste.append(zurueck);
    if (s) {
      const weiter = knopf(this.beschaeftigt ? (this.istSql ? 'Die Datenbank rechnet …' : 'Python rechnet …') : text, () => {
        const vorhersage = this.innen.querySelector<HTMLInputElement>('input[type=text]')?.value.trim();
        if (jetzt.art === 'anfang' && s.art === 'vorhersagen' && vorhersage) {
          this.arbeit.vorhersagen[this.arbeit.schritt] = vorhersage;
          this.merken();
        }
        return this.weiter();
      }, 'binf-lektion-haupt');
      weiter.dataset.tun = 'weiter';
      weiter.disabled = this.beschaeftigt;
      leiste.append(weiter);
      leiste.append(...this.werkzeuge(s, jetzt));
      if (warFokus && !weiter.disabled) {
        weiter.focus({ preventScroll: true });
      }
    } else {
      leiste.append(knopf('Noch einmal von vorn', () => {
        this.gehe(0);
        if (this.sql) {
          void this.datenbankZurueck();
        }
      }));
    }
  }

  private inhalt(s: IArbeitsschritt, jetzt: Stufe, alt: string): HTMLElement[] {
    const nr = this.arbeit.schritt;
    const teile: HTMLElement[] = [];
    const kopf = el('p', 'binf-lektion-art', symbol(SYMBOLE[s.art]), el('span', '', artName(s)));
    teile.push(kopf);
    if (nr === 0 && this.stufe === 0 && this.arbeit.ziele.length) {
      teile.push(el('p', '', 'Das kannst du danach:'), el('ul', '', ...this.arbeit.ziele.map(z => el('li', '', ...satz(z).childNodes))));
    }
    if (!this.vorfuehren && jetzt.art === 'anfang' && s.arbeitszeit) {
      kopf.append(el('span', 'binf-lektion-dauer', `etwa ${s.arbeitszeit} ${s.arbeitszeit === 1 ? 'Minute' : 'Minuten'}`));
    }
    const frage = s.frage || (this.istSql && s.art === 'vorhersagen' ? 'Was kommt bei dieser Abfrage heraus?' : FRAGEN[s.art]) || '';
    const offenNoch = jetzt.art === 'anfang' || jetzt.art === 'arbeit';
    if (offenNoch || ['ergebnis', 'zeile', 'aufloesung'].includes(jetzt.art) || (s.art === 'ordnen' && jetzt.art === 'tipp')) {
      if (frage && !(s.art !== 'vorhersagen' && jetzt.art === 'ergebnis') && !(s.art === 'ordnen' && this.loesungDa)) {
        teile.push(satz(frage, 'binf-lektion-frage'));
      }
      if (s.antworten?.length) {
        teile.push(this.auswahl(s, ['ergebnis', 'aufloesung'].includes(jetzt.art)));
      } else if (s.art === 'vorhersagen' && !this.vorfuehren && offenNoch) {
        const feld = el('input');
        feld.type = 'text';
        feld.placeholder = s.ohneCode ? 'Deine Antwort' : 'Deine Vorhersage';
        feld.setAttribute('aria-label', feld.placeholder);
        feld.value = alt || this.arbeit.vorhersagen[nr] || '';
        feld.addEventListener('keydown', e => e.key === 'Enter' && this.innen.querySelector<HTMLElement>('[data-tun=weiter]')?.click());
        teile.push(feld);
      }
      this.uebung = this.uebungBauen(s, jetzt);
      if (this.uebung) {
        teile.push(this.uebung.knoten);
      } else if (s.art === 'ordnen' && this.loesungDa && jetzt.art !== 'ergebnis' && !this.beschaeftigt) {
        teile.push(satz(this.arbeit.geschafft.includes(nr) ? '**Geschafft.** So läuft der Code, die Ausgabe steht oben.' : 'So passen die Zeilen zusammen.'));
      }
      if (offenNoch && s.gesucht?.length && !this.gesuchtOffen && !this.arbeit.geschafft.includes(this.arbeit.schritt)) {
        teile.push(satz('Klick im Modell auf die passenden Bauteile, mehrere mit Strg oder ⌘.'));
      } else if (offenNoch && !frage && ['veraendern', 'loesen'].includes(s.art) && !s.tipps?.length && this.code().length) {
        teile.push(satz('Ändere den Code oben und führe ihn aus.'));
      }
    }
    if (jetzt.art === 'ergebnis' && !this.beschaeftigt) {
      const eigene = this.arbeit.vorhersagen[nr];
      if (s.art !== 'vorhersagen') {
        teile.push(satz('Der Code ist gelaufen. Passt die Ausgabe zu dem, was du erwartet hast?'));
      } else if (!this.vorfuehren && eigene) {
        const richtig = s.richtig && s.antworten?.length ? s.antworten[s.richtig - 1] === eigene : null;
        teile.push(satz(richtig === null ? `Du hast **${eigene.replaceAll('*', '')}** vorhergesagt. Vergleiche es mit der Ausgabe oben.`
          : richtig ? 'Richtig vorhergesagt.' : 'Das kam anders heraus. Such die Stelle im Code, an der du anders gedacht hast.'));
      } else {
        teile.push(satz('Vergleiche die Ausgabe oben mit deiner Vorhersage.'));
      }
    }
    if (jetzt.art === 'aufloesung' && !this.uebung && s.richtig && !this.vorfuehren) {
      const eigene = this.arbeit.vorhersagen[nr];
      teile.push(satz(eigene && eigene === s.antworten?.[s.richtig - 1] ? '**Richtig.**' : `Richtig ist **${BUCHSTABEN[s.richtig - 1] ?? s.richtig}**.`));
    }
    if (s.art === 'gemeinsam' && s.luecken && ['anfang', 'arbeit', 'luecke', 'gefuellt'].includes(jetzt.art)) {
      teile.push(...this.lueckenZeigen(s));
    }
    if (jetzt.art === 'erklaerung') {
      const { zeile, text } = s.erklaerungen![jetzt.nr];
      const p = satz(text, 'binf-lektion-frage');
      if (zeile) {
        p.prepend(el('span', 'binf-lektion-ort', `Zeile ${zeile}`));
        const zelle = this.zeileZeigen(zeile);
        if (zelle) {
          void this.panel.content.scrollToItem(this.panel.content.widgets.indexOf(zelle), 'smart').catch(() => undefined);
        }
      }
      teile.push(p);
    }
    const offen = jetzt.art === 'tipp' ? jetzt.nr + 1 : jetzt.art === 'loesung' ? 0 : this.tipps;
    if (offen && jetzt.art !== 'merke') {
      teile.push(el('ol', '', ...s.tipps!.slice(0, offen).map(t => el('li', '', ...satz(t).childNodes))));
    }
    if (s.hinweise?.[this.einwurf]) {
      teile.push(satz(s.hinweise[this.einwurf], 'binf-lektion-hinweistext'));
    }
    // Vor der Auflösung würde eine Variante die Frage verraten. Beim Vorführen stehen die Knöpfe in der Referentenansicht.
    if (!this.vorfuehren && s.varianten?.length && !(s.art === 'vorhersagen' && jetzt.art === 'anfang') && jetzt.art !== 'merke') {
      teile.push(el('div', 'binf-lektion-leiste', 'Was wäre, wenn …', ...this.varianten()));
    }
    if (this.meldung) {
      teile.push(satz(this.meldung, 'binf-lektion-meldung'));
    }
    if (this.ergebnisse) {
      const alle = this.ergebnisse.every(e => e.gut);
      const allein = this.ergebnisse.length === 1 && !this.ergebnisse[0].ausdruck ? this.ergebnisse[0] : null;
      teile.push(satz(allein ? (alle ? `**Geschafft.** ${s.gesucht?.length ? 'Genau diese Bauteile sind gemeint.' : 'Es kommt genau das Richtige heraus.'}` : allein.hinweis) : alle ? '**Geschafft.** Alle Prüfungen stimmen.' : `${this.ergebnisse.filter(e => e.gut).length} von ${this.ergebnisse.length} Prüfungen stimmen.`));
      teile.push(...(allein ? [] : [el('ul', 'binf-lektion-pruefung', ...this.ergebnisse.map(e => {
        const zeile = el('li', '', el('span', '', e.gut ? '✓ ' : '✗ '), el('code', '', e.ausdruck), ...(e.wert ? [' ergibt ', el('code', '', e.wert)] : []));
        zeile.dataset.gut = String(e.gut);
        if (e.hinweis) {
          zeile.append(el('div', '', e.hinweis));
        }
        return zeile;
      }))]));
    }
    if (jetzt.art === 'merke') {
      const p = satz(s.merke!, 'binf-lektion-merke');
      p.prepend(el('strong', '', 'Merke: '));
      teile.push(p);
    }
    return teile;
  }

  private uebungBauen(s: IArbeitsschritt, jetzt: Stufe): IUebung | null {
    const nr = this.arbeit.schritt;
    const stand = this.arbeit.eingaben?.[nr];
    const merken = (neu: string[]) => this.eintragen(neu);
    if (s.art === 'ordnen' && s.loesungCode && !this.loesungDa) {
      return ordnen(s.loesungCode, stand, merken, () => void this.geordnet());
    }
    if (s.art === 'werte' && s.tabelle && jetzt.art !== 'ergebnis') {
      const offen = jetzt.art === 'zeile' ? jetzt.nr + 1 : jetzt.art === 'aufloesung' ? s.tabelle.zeilen.length : 0;
      if (jetzt.art === 'zeile') {
        this.zeileZeigen(s.tabelle.zeilen[jetzt.nr].zeile);
      }
      return werte(s.tabelle, offen, stand, merken, () => {
        this.schaffen(nr);
        this.innen.querySelector('[data-tun=weiter]')!.textContent = this.vorfuehren ? 'Nächste Zeile' : 'Weiter';
      });
    }
    if (s.art === 'fehler' && s.fehlerzeile && jetzt.art !== 'ergebnis') {
      // Ist der Code schon verbessert, zählt ein früherer Fehlgriff nicht mehr.
      const gewaehlt = this.ergebnisse?.every(e => e.gut) ? 0 : Number(stand?.[0]) || 0;
      const aufgeloest = jetzt.art === 'aufloesung';
      const zeigen = aufgeloest ? s.fehlerzeile : gewaehlt;
      if (zeigen) {
        this.zeileZeigen(zeigen);
      }
      return fehlerzeile(this.codezeilen, s.fehlerzeile, gewaehlt, aufgeloest, zeile => this.zeileWaehlen(zeile));
    }
    return null;
  }

  private stelle = '';
  /** Zeilen zählen über alle Codezellen des Schritts, wenn es mehrere sind. */
  private zeileZeigen(zeile: number): Cell | null {
    for (const zelle of this.code()) {
      const anzahl = zelle.model.sharedModel.getSource().split('\n').length;
      if (zeile <= anzahl) {
        zeileZeigen(zelle, zeile);
        const stelle = [this.arbeit.schritt, this.stufe, zeile, zelle.id].join();
        if (stelle !== this.stelle) {
          // Nur beim Wechsel, sonst ließe sich nicht mehr wegrollen.
          this.stelle = stelle;
          zeileHolen(zelle, zeile);
        }
        return zelle;
      }
      zeile -= anzahl;
    }
    return null;
  }

  private auswahl(s: IArbeitsschritt, aufgeloest: boolean): HTMLElement {
    const nr = this.arbeit.schritt;
    const gruppe = el('div', 'binf-lektion-auswahl');
    gruppe.setAttribute('role', 'group');
    gruppe.setAttribute('aria-label', 'Antworten');
    s.antworten!.forEach((antwort, i) => {
      const k = knopf('', () => {
        this.arbeit.vorhersagen[nr] = antwort;
        this.merken();
        this.zeigen();
      });
      k.append(el('b', '', BUCHSTABEN[i] ?? String(i + 1)), ...satz(antwort).childNodes);
      k.disabled = aufgeloest || this.vorfuehren;
      k.setAttribute('aria-pressed', String(!this.vorfuehren && this.arbeit.vorhersagen[nr] === antwort));
      if (aufgeloest && s.richtig === i + 1) {
        k.dataset.richtig = 'true';
        k.append(el('span', '', ' ✓'));
      }
      gruppe.append(k);
    });
    return gruppe;
  }

  private werkzeuge(s: IArbeitsschritt, jetzt: Stufe): HTMLElement[] {
    const teile: HTMLElement[] = [];
    const eigene = ['veraendern', 'loesen', 'fehler', 'gemeinsam'].includes(s.art);
    const raten = s.art === 'werte' && ['anfang', 'arbeit', 'zeile'].includes(jetzt.art); // Die Ausgabe würde Werte verraten.
    if (this.uebung?.pruefen) {
      const { pruefen } = this.uebung;
      teile.push(knopf('Prüfen', pruefen, '', 'Vergleicht deine Lösung'));
    }
    if (!raten && this.code().length && this.stufen[this.stufe + 1]?.art !== 'ergebnis') {
      teile.push(knopf('Ausführen', () => this.ausfuehren(), '', 'Führt den Code dieses Schritts aus'));
    }
    if (this.prueft(s) && !(this.vorfuehren && s.art === 'gemeinsam')) {
      teile.push(knopf('Prüfen', () => this.pruefen(), '', this.istSql ? 'Führt dein SQL aus und vergleicht, was herauskommt' : 'Führt deinen Code aus und vergleicht ihn mit bekannten Ergebnissen'));
    }
    if (!this.istSql && this.code().length && this.app.commands.hasCommand('binfbench-editor:debuggen') && (s.art === 'nachvollziehen' || (s.art === 'werte' && !raten) || (eigene && !this.vorfuehren))
      // Der Debugger hält nur in Python an, „%%sql“ ist für ihn eine einzige Zeile.
      && !this.code().some(z => z.model.sharedModel.getSource().trimStart().startsWith('%%'))) {
      teile.push(knopf('Schrittweise ausführen', () => this.schrittweise(), '', 'Zeigt nach jeder Zeile, was in den Variablen steht'));
    }
    if (!this.vorfuehren && s.tipps?.length && this.tipps < s.tipps.length && !this.loesungDa && jetzt.art !== 'merke') {
      teile.push(knopf(this.tipps ? 'Noch ein Tipp' : 'Tipp zeigen', () => {
        this.tipps++;
        this.zeigen();
      }));
    }
    if (!this.vorfuehren && s.loesungCode && !this.loesungDa) {
      teile.push(knopf('Lösung zeigen', () => this.loesungFragen(), 'binf-lektion-leise'));
    }
    if (s.gesucht?.length && !this.vorfuehren) {
      if (!this.gesuchtOffen) {
        teile.push(knopf('Auswahl prüfen', () => this.auswahlPruefen(), '', 'Vergleicht, was du im Modell gewählt hast'));
      }
      if (this.gesuchtOffen || !this.arbeit.geschafft.includes(this.arbeit.schritt)) {
        teile.push(knopf(this.gesuchtOffen ? 'Lösung ausblenden' : 'Lösung im Modell zeigen', () => {
          this.gesuchtOffen = !this.gesuchtOffen;
          this.ergebnisse = null;
          this.zeigen();
        }, 'binf-lektion-leise'));
      }
    }
    teile.forEach(k => ((k as HTMLButtonElement).disabled = this.beschaeftigt));
    return teile;
  }

  private rueckblick(): HTMLElement[] {
    const { schritte, geschafft } = this.arbeit;
    const merke = schritte.filter(s => s.merke);
    const aufgaben = schritte.map((s, i) => ({ s, i })).filter(({ s }) => this.prueft(s) || ['werte', 'ordnen', 'fehler'].includes(s.art));
    const teile: HTMLElement[] = [el('p', 'binf-lektion-art', 'Rückblick')];
    if (merke.length) {
      teile.push(satz('Das nimmst du mit:', 'binf-lektion-frage'), el('ul', '', ...merke.map(s => el('li', '', ...satz(s.merke!).childNodes))));
    } else {
      teile.push(satz('Du bist am Ende der Lektion.', 'binf-lektion-frage'));
    }
    const offen = aufgaben.filter(({ i }) => !geschafft.includes(i));
    if (!this.vorfuehren && offen.length) {
      teile.push(el('p', '', 'Noch offen: ', ...offen.map(({ s, i }) => knopf(`Schritt ${i + 1}: ${s.titel}`, () => this.gehe(i)))));
    }
    return teile;
  }
}
