/** Variablenliste und Debugger. Gegenstück in Python: pakete/binf/src/binf/werkbank.py. */
import { Notification } from '@jupyterlab/apputils';
import type { Cell, CodeCell } from '@jupyterlab/cells';
import { INotebookTracker, NotebookActions, NotebookPanel } from '@jupyterlab/notebook';
import type { Kernel, KernelMessage } from '@jupyterlab/services';
import { Widget } from '@lumino/widgets';

import { beiHaltepunkt, haltepunkte, markiereZeile } from './editor';

const MARKE = '\u2063binf-debugger:';

interface IVariable {
  name: string;
  typ: string;
  wert: string;
}
interface IAufruf {
  name: string;
  zelle: string;
  zeile: number;
  variablen: IVariable[];
}
interface IZustand {
  zelle: string;
  zeile: number;
  fehler: string | null;
  rueckgabe: { funktion: string; wert: string } | null;
  antwort: string | null;
  aufrufe: IAufruf[];
}
type Tun = 'drueber' | 'rein' | 'raus' | 'weiter' | 'stopp' | 'auswerten';

const TASTEN: [Tun, string, string, string][] = [
  ['drueber', 'Nächste Zeile', 'F10', 'Führt diese Zeile aus und hält vor der nächsten'],
  ['rein', 'Hineingehen', 'F11', 'Geht in die Funktion hinein, die diese Zeile aufruft'],
  ['raus', 'Herausgehen', '⇧F11', 'Läuft bis zum Ende dieser Funktion'],
  ['weiter', 'Weiterlaufen', 'F8', 'Läuft bis zum nächsten Haltepunkt oder bis zum Ende'],
  ['stopp', 'Stopp', '⇧F8', 'Bricht das Programm ab']
];

const el = <K extends keyof HTMLElementTagNameMap>(art: K, klasse = '', text = '') => {
  const e = document.createElement(art);
  e.className = klasse;
  e.textContent = text;
  return e;
};

export class Werkbank extends Widget {
  private leitungen = new Map<string, Kernel.IComm>();
  private variablen = new WeakMap<NotebookPanel, IVariable[]>();
  private zuletzt = new WeakMap<NotebookPanel, IVariable[]>();

  /** Gesetzt, solange ein Programm im Debugger läuft */
  private lauf: { panel: NotebookPanel; schritte: IZustand[]; blick: number } | null = null;
  private antworten: ((befehl: object) => void) | null = null;
  private aufruf = 0;
  private ausdruck = '';
  private markiert: Cell | null = null;

  constructor(private notebooks: INotebookTracker, private zeigen: () => void) {
    super();
    this.id = 'binf-werkbank';
    this.addClass('binf-werkbank');
    this.node.tabIndex = -1;
    notebooks.widgetAdded.connect((_, panel) => this.verfolgen(panel));
    notebooks.forEach(panel => this.verfolgen(panel));
    notebooks.currentChanged.connect(() => this.malen());
    beiHaltepunkt.push(() => this.malen());
    document.addEventListener('keydown', e => this.taste(e), true);
    this.malen();
  }

  // ---- Verbindung zu Python -------------------------------------------------

  private verfolgen(panel: NotebookPanel): void {
    const { sessionContext } = panel;
    const verbinden = () => {
      const kernel = sessionContext.session?.kernel;
      if (kernel && kernel.status === 'idle' && !this.leitungen.has(kernel.id)) {
        const leitung = kernel.createComm('binf-werkbank');
        this.leitungen.set(kernel.id, leitung);
        leitung.onMsg = ({ content }) => {
          const daten = content.data as any;
          if (daten.art === 'variablen') {
            this.zuletzt.set(panel, this.variablen.get(panel) ?? []);
            this.variablen.set(panel, daten.variablen);
            this.malen();
          }
        };
        leitung.open();
      }
    };
    const vergessen = () => {
      const id = sessionContext.session?.kernel?.id;
      if (id) {
        this.leitungen.delete(id);
      }
      this.variablen.delete(panel);
      if (this.lauf?.panel === panel) {
        this.ende();
      }
      this.malen();
    };
    sessionContext.statusChanged.connect((_, status) => {
      if (['restarting', 'autorestarting', 'dead', 'terminating'].includes(status)) {
        vergessen();
      } else {
        verbinden();
      }
    });
    verbinden();
    panel.disposed.connect(() => this.lauf?.panel === panel && this.ende());
  }

  private punkte(panel: NotebookPanel): Record<string, number[]> {
    const alle: Record<string, number[]> = {};
    for (const zelle of panel.content.model?.cells ?? []) {
      const zeilen = haltepunkte(zelle);
      if (zeilen.length) {
        alle[zelle.id] = zeilen;
      }
    }
    return alle;
  }

  // ---- Ablauf ----------------------------------------------------------------

  private wartet = false;

  async debuggen(): Promise<void> {
    const panel = this.notebooks.currentWidget;
    const zelle = panel?.content.activeCell;
    this.zeigen();
    if (this.lauf) {
      this.befehl('weiter');
      return;
    }
    if (!panel || zelle?.model.type !== 'code' || !zelle.model.sharedModel.getSource().trim()) {
      Notification.info('Klick zuerst in die Codezelle, die du untersuchen willst.', { autoClose: 5000 });
      return;
    }
    const kernel = panel.sessionContext.session?.kernel;
    const leitung = kernel && this.leitungen.get(kernel.id);
    if (!leitung) {
      // Kein „versuch es noch einmal“: Sobald Python bereit ist, geht es von selbst los.
      if (!this.wartet) {
        this.wartet = true;
        const meldung = Notification.info('Python startet noch. Gleich geht es von selbst los.', { autoClose: false });
        const bereit = () => {
          const k = panel.sessionContext.session?.kernel;
          return !!k && this.leitungen.has(k.id) && k.status === 'idle';
        };
        for (let i = 0; i < 600 && !panel.isDisposed && !bereit(); i++) {
          await new Promise(weiter => setTimeout(weiter, 200));
        }
        Notification.dismiss(meldung);
        this.wartet = false;
        if (!panel.isDisposed && bereit() && this.notebooks.currentWidget === panel && panel.content.activeCell === zelle) {
          return this.debuggen();
        }
      }
      return;
    }
    if (kernel.status !== 'idle') {
      Notification.info('Python rechnet noch. Warte, bis die laufende Zelle fertig ist.', { autoClose: 5000 });
      return;
    }
    // Die Rückfragen des Debuggers kommen als Eingabeaufforderung an und sollen kein Eingabefeld öffnen.
    const ausgabe = (zelle as CodeCell).outputArea as any;
    const wieSonst = Object.getPrototypeOf(ausgabe).onInputRequest;
    ausgabe.onInputRequest = (n: KernelMessage.IInputRequestMsg, f: Kernel.IShellFuture) => {
      if (n.content.prompt.startsWith(MARKE)) {
        this.antworten = befehl => f.sendInputReply({ status: 'ok', value: JSON.stringify(befehl) }, n.header);
        this.anhalten(JSON.parse(n.content.prompt.slice(MARKE.length)));
      } else {
        wieSonst.call(ausgabe, n, f);
      }
    };
    const punkte = this.punkte(panel);
    this.lauf = { panel, schritte: [], blick: 0 };
    this.malen();
    leitung.send({ art: 'debuggen', zelle: zelle.model.id, punkte, gleich: !punkte[zelle.model.id] });
    try {
      await NotebookActions.runCells(panel.content, [zelle], panel.sessionContext);
    } finally {
      delete ausgabe.onInputRequest;
      if (this.lauf?.panel === panel) {
        this.ende();
      }
    }
  }

  private anhalten(zustand: IZustand): void {
    const lauf = this.lauf;
    if (!lauf) {
      this.befehl('weiter');
      return;
    }
    if (zustand.antwort !== null) {
      lauf.schritte[lauf.schritte.length - 1] = zustand;
    } else {
      lauf.schritte.push(zustand);
      this.aufruf = zustand.aufrufe.length - 1;
    }
    lauf.blick = lauf.schritte.length - 1;
    this.malen();
    // So genügt mehrmals Enter, um Zeile für Zeile weiterzugehen.
    this.node.querySelector<HTMLElement>(zustand.antwort !== null ? '.binf-ausdruck input' : '[data-tun=drueber]')?.focus();
  }

  private befehl(tun: Tun, text = ''): void {
    const antworten = this.antworten;
    if (antworten && this.lauf) {
      this.antworten = null;
      antworten({ tun, text, punkte: this.punkte(this.lauf.panel) });
      if (tun !== 'auswerten') {
        this.malen();
      }
    }
  }

  private ende(): void {
    this.lauf = null;
    this.antworten = null;
    this.ausdruck = '';
    this.malen();
  }

  private blaettern(um: number): void {
    const lauf = this.lauf!;
    lauf.blick = Math.max(0, Math.min(lauf.schritte.length - 1, lauf.blick + um));
    this.aufruf = lauf.schritte[lauf.blick].aufrufe.length - 1;
    this.malen();
  }

  private taste(e: KeyboardEvent): void {
    if (!this.antworten) {
      return;
    }
    const name = (e.shiftKey ? '⇧' : '') + e.key;
    const treffer = TASTEN.find(([, , taste]) => taste === name);
    if (treffer) {
      e.preventDefault();
      e.stopPropagation();
      this.befehl(treffer[0]);
    }
  }

  // ---- Anzeige ----------------------------------------------------------------

  private malen(): void {
    const lauf = this.lauf;
    const zustand = lauf?.schritte[lauf.blick];
    this.zeileMarkieren(lauf?.panel, this.antworten ? zustand : undefined);
    this.node.dataset.zustand = lauf ? (this.antworten ? 'angehalten' : 'laeuft') : 'ruhe';
    if (!lauf) {
      this.node.replaceChildren(...this.ruhe());
    } else if (!this.antworten || !zustand) {
      this.node.replaceChildren(el('h2', '', 'Schrittweise ausführen'), el('p', 'binf-lage', 'Das Programm läuft …'));
    } else {
      this.node.replaceChildren(...this.angehalten(zustand));
    }
  }

  private ruhe(): HTMLElement[] {
    const panel = this.notebooks.currentWidget;
    const liste = panel && this.variablen.get(panel);
    const teile: HTMLElement[] = [el('h2', '', 'Variablen')];
    if (liste?.length) {
      const tabelle = this.tabelle(liste, (panel && this.zuletzt.get(panel)) ?? []);
      teile.push(tabelle);
      if (tabelle.querySelector('.binf-neu')) {
        teile.push(el('p', 'binf-legende', 'neu oder geändert'));
      }
    } else {
      teile.push(el('p', '', 'Führ eine Zelle aus. Dann stehen hier deine Variablen mit ihrem Wert.'));
    }
    const hilfe = el('div', 'binf-hilfe');
    const knopf = el('button', 'binf-haupt', 'Schrittweise ausführen');
    knopf.addEventListener('click', () => void this.debuggen());
    hilfe.append(
      el('h2', '', 'Schrittweise ausführen'),
      el('p', '', 'Schau deinem Programm Zeile für Zeile zu und sieh, wie sich die Variablen ändern. Das Werkzeug dafür heißt Debugger.'),
      knopf,
      el('p', '', 'Tipp: Klick links neben eine Zeile, um einen Haltepunkt zu setzen. Das Programm läuft dann bis dorthin.')
    );
    teile.push(hilfe);
    return teile;
  }

  private angehalten(z: IZustand): HTMLElement[] {
    const { schritte, blick } = this.lauf!;
    const jetzt = blick === schritte.length - 1;
    const teile: HTMLElement[] = [el('h2', '', 'Schrittweise ausführen')];

    const knoepfe = el('div', 'binf-knoepfe');
    for (const [tun, text, taste, hilfe] of TASTEN) {
      const knopf = el('button', tun === 'drueber' ? 'binf-haupt' : '', text);
      knopf.title = `${hilfe} (${taste.replace('⇧', 'Umschalt+')})`;
      knopf.dataset.tun = tun;
      knopf.disabled = !jetzt || (tun === 'raus' && z.aufrufe.length < 2);
      knopf.addEventListener('click', () => this.befehl(tun));
      knoepfe.append(knopf);
    }
    teile.push(knoepfe);

    const verlauf = el('div', 'binf-verlauf');
    const zurueck = el('button', '', '◀ Zurückblättern');
    zurueck.disabled = blick === 0;
    zurueck.addEventListener('click', () => this.blaettern(-1));
    const vor = el('button', '', 'Vor ▶');
    vor.disabled = jetzt;
    vor.addEventListener('click', () => this.blaettern(1));
    verlauf.append(zurueck, el('span', '', `Schritt ${blick + 1} von ${schritte.length}`), vor);
    teile.push(verlauf);

    if (z.fehler) {
      const lage = el('p', 'binf-lage binf-fehler');
      lage.append(el('b', '', `Fehler in Zeile ${z.zeile}: `), z.fehler);
      teile.push(lage);
    } else {
      teile.push(el('p', 'binf-lage', jetzt
        ? `Angehalten. Als Nächstes kommt Zeile ${z.zeile}:`
        : `Rückblick: Hier kam als Nächstes Zeile ${z.zeile}:`));
    }
    const quelle = this.zelle(this.lauf!.panel, z.zelle)?.model.sharedModel.getSource().split('\n')[z.zeile - 1];
    teile.push(el('pre', 'binf-quelle', quelle?.trim() ?? ''));
    if (z.rueckgabe) {
      const p = el('p', 'binf-rueckgabe', `${z.rueckgabe.funktion}() hat zurückgegeben: `);
      p.append(el('code', '', z.rueckgabe.wert));
      teile.push(p);
    }

    if (z.aufrufe.length > 1) {
      teile.push(el('h3', '', 'Wo bin ich?'));
      const kette = el('ol', 'binf-kette');
      z.aufrufe.forEach((a, i) => {
        const knopf = el('button', '', `${a.name}${i ? '()' : ''}, Zeile ${a.zeile}`);
        knopf.setAttribute('aria-pressed', String(i === this.aufruf));
        knopf.addEventListener('click', () => {
          this.aufruf = i;
          this.malen();
        });
        const punkt = el('li');
        punkt.append(knopf);
        kette.append(punkt);
      });
      teile.push(kette);
    }

    const aufruf = z.aufrufe[this.aufruf] ?? z.aufrufe[z.aufrufe.length - 1];
    const vorher = schritte[blick - 1]?.aufrufe;
    const gleicher = vorher?.[this.aufruf]?.name === aufruf.name ? vorher[this.aufruf].variablen : undefined;
    teile.push(el('h3', '', z.aufrufe.length > 1 ? `Variablen in ${aufruf.name}` : 'Variablen'));
    teile.push(
      aufruf.variablen.length ? this.tabelle(aufruf.variablen, gleicher) : el('p', '', 'Hier gibt es noch keine Variablen.')
    );

    if (jetzt) {
      teile.push(el('h3', '', 'Ausdruck prüfen'));
      const formular = el('form', 'binf-ausdruck');
      const feld = el('input');
      feld.placeholder = 'Zum Beispiel x * 2';
      feld.setAttribute('aria-label', 'Ausdruck prüfen');
      feld.value = this.ausdruck;
      formular.append(feld, el('button', '', 'Prüfen'));
      formular.addEventListener('submit', e => {
        e.preventDefault();
        this.ausdruck = feld.value.trim();
        if (this.ausdruck) {
          this.befehl('auswerten', this.ausdruck);
        }
      });
      teile.push(formular);
      if (z.antwort !== null) {
        teile.push(el('pre', 'binf-antwort', z.antwort));
      }
    }
    return teile;
  }

  /** Neue und geänderte Werte sind hervorgehoben. */
  private tabelle(variablen: IVariable[], vorher?: IVariable[]): HTMLElement {
    const alt = vorher && new Map(vorher.map(v => [v.name, v.wert]));
    const tabelle = el('table');
    const kopf = tabelle.createTHead().insertRow();
    ['Name', 'Wert', 'Typ'].forEach(t => kopf.append(el('th', '', t)));
    const koerper = tabelle.createTBody();
    for (const { name, typ, wert } of variablen) {
      const zeile = koerper.insertRow();
      zeile.className = alt && alt.get(name) !== wert ? 'binf-neu' : '';
      const zelle = el('td', '', wert);
      zelle.title = wert;
      zeile.append(el('td', '', name), zelle, el('td', '', typ));
    }
    return tabelle;
  }

  private zelle(panel: NotebookPanel, id: string): Cell | undefined {
    return panel.content.widgets.find(w => w.model.id === id);
  }

  private zeileMarkieren(panel?: NotebookPanel, z?: IZustand): void {
    if (this.markiert && !this.markiert.isDisposed) {
      markiereZeile(this.markiert.model, null);
    }
    this.markiert = null;
    if (panel && z) {
      const aufruf = z.aufrufe[this.aufruf] ?? z.aufrufe[z.aufrufe.length - 1];
      const zelle = this.zelle(panel, aufruf.zelle);
      if (zelle) {
        this.markiert = zelle;
        markiereZeile(zelle.model, aufruf.zeile, !!z.fehler);
        void panel.content.scrollToItem(panel.content.widgets.indexOf(zelle), 'smart');
      }
    }
  }
}
