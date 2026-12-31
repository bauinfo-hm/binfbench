import { IRenderMimeRegistry, MimeModel } from '@jupyterlab/rendermime';
import { LabIcon } from '@jupyterlab/ui-components';
import type { JupyterFrontEnd } from '@jupyterlab/application';
import type { INotebookTracker } from '@jupyterlab/notebook';
import { ISignal, Signal } from '@lumino/signaling';
import { Message, MessageLoop } from '@lumino/messaging';
import { Widget } from '@lumino/widgets';

import type { IAnzeige, IArbeit } from './arbeit';
import { BEISPIEL, EINLEITUNG, FUNKTIONEN, IFunktion, Modus } from './funktionen';
import { Gespraech } from './gespraech';
import { kopierenUndOeffnen } from './kopieren';
import { notebookArbeit } from './notebook';
import { sqlArbeit } from './sql';
import * as verbindung from './verbindung';

const MERKER = 'binfbench-ki-modus';

/** Zwei Funken. Die Kopfzeile und das Handy benutzen dasselbe Symbol. */
export const symbol = new LabIcon({
  name: 'binfbench:ki',
  svgstr:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" viewBox="0 0 24 24"><path class="jp-icon3" fill="#616161" d="M10 3.5q1.3 7.2 8.5 8.5-7.2 1.3-8.5 8.5Q8.7 13.3 1.5 12 8.7 10.7 10 3.5zM19 1.5q.6 3.4 4 4-3.4.6-4 4-.6-3.4-4-4 3.4-.6 4-4z"/></svg>'
});

export class Leiste extends Widget {
  private gespraech = new Gespraech();
  private abbruch: AbortController | null = null;
  private modus: Modus;
  private _umgeschaltet = new Signal<this, void>(this);

  constructor(private shell: JupyterFrontEnd.IShell, private notebooks: INotebookTracker, private rendermime: IRenderMimeRegistry) {
    super();
    this.id = 'binf-ki-leiste';
    this.title.icon = symbol;
    this.title.caption = 'KI fragen';
    this.node.innerHTML = `
      <header>
        <h2>KI fragen</h2>
        <button type="button" data-tun="leeren" title="Gespräch löschen und neu anfangen">Neu</button>
        <button type="button" data-tun="verbinden"></button>
      </header>
      <div class="binf-ki-modus" role="group" aria-label="Modus">
        <button type="button" data-modus="lernen">Lernen</button>
        <button type="button" data-modus="bauen">Bauen</button>
      </div>
      <p class="binf-ki-worum"></p>
      <p class="binf-ki-einleitung"></p>
      <div class="binf-ki-funktionen"></div>
      <div class="binf-ki-verlauf" role="log" aria-live="polite"></div>
      <form>
        <textarea rows="3" aria-label="Nachricht an die KI"></textarea>
        <button type="submit"></button>
      </form>`;
    this.modus = localStorage.getItem(MERKER) === 'bauen' ? 'bauen' : 'lernen';

    this.node.addEventListener('click', e => {
      const knopf = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (knopf?.dataset.modus) {
        this.modus = knopf.dataset.modus as Modus;
        localStorage.setItem(MERKER, this.modus);
        this.zeichnen();
      } else if (knopf?.dataset.tun === 'leeren') {
        this.leeren();
      } else if (knopf?.dataset.tun === 'verbinden') {
        void this.umschalten();
      }
    });
    const form = this.node.querySelector('form')!;
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (this.abbruch) {
        this.abbruch.abort();
      } else {
        void this.senden(this.eingabe.value);
      }
    });
    this.eingabe.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!this.abbruch) {
          form.requestSubmit();
        }
      }
    });
    shell.currentChanged?.connect(() => this.zeichnen(), this);
    this.zeichnen();
  }

  /** Meldet, wenn die Leiste auf- oder zugeht. */
  get umgeschaltet(): ISignal<this, void> {
    return this._umgeschaltet;
  }

  protected onAfterShow(msg: Message): void {
    super.onAfterShow(msg);
    this.zeichnen();
    this._umgeschaltet.emit();
  }

  protected onAfterHide(msg: Message): void {
    super.onAfterHide(msg);
    this._umgeschaltet.emit();
  }

  /** Das Dokument, das vorn liegt. Liegt dort etwas anderes, zählt ein daneben sichtbares Notebook. */
  private get arbeit(): IArbeit | null {
    const vorn = this.shell.currentWidget;
    const sql = sqlArbeit(vorn);
    const panel = this.notebooks.currentWidget;
    return sql ?? (panel && (panel === vorn || panel.isVisible) ? notebookArbeit(panel) : null);
  }

  private get eingabe(): HTMLTextAreaElement {
    return this.node.querySelector('textarea')!;
  }

  private get verlauf(): HTMLElement {
    return this.node.querySelector('.binf-ki-verlauf')!;
  }

  /** Bringt Knöpfe und Beschriftungen auf den aktuellen Stand. */
  private zeichnen(): void {
    const { arbeit, modus } = this;
    const thema = arbeit?.thema ?? 'python';
    const laeuft = this.abbruch !== null;
    // In der Datenbankansicht gibt es nichts, wohin die KI schreiben könnte.
    const nurOeffnen = thema === 'datenbank' && modus === 'bauen';
    for (const k of this.node.querySelectorAll<HTMLButtonElement>('[data-modus]')) {
      k.setAttribute('aria-pressed', String(k.dataset.modus === modus));
      k.disabled = laeuft;
    }
    this.node.querySelector('.binf-ki-worum')!.textContent = arbeit ? `Es geht um: ${arbeit.name}` : 'Öffne ein Notebook, ein SQL-Dokument oder eine Datenbank.';
    this.node.querySelector('.binf-ki-einleitung')!.textContent = arbeit ? EINLEITUNG[thema][modus] : '';
    this.node.querySelector('[data-tun=verbinden]')!.textContent = verbindung.lesen() ? 'Trennen' : 'Verbinden';
    const senden = this.node.querySelector<HTMLButtonElement>('[type=submit]')!;
    senden.textContent = laeuft ? 'Stopp' : 'Senden';
    senden.disabled = !laeuft && (!arbeit || nurOeffnen);
    this.eingabe.disabled = nurOeffnen;
    this.eingabe.placeholder = BEISPIEL[thema][modus];
    this.node.querySelector('.binf-ki-funktionen')!.replaceChildren(
      ...(arbeit ? FUNKTIONEN[thema][modus] : []).map(f => {
        const knopf = document.createElement('button');
        knopf.type = 'button';
        knopf.textContent = f.name;
        knopf.title = f.hilfe;
        knopf.disabled = laeuft;
        knopf.addEventListener('click', () => void this.starten(f));
        return knopf;
      })
    );
  }

  private async starten(f: IFunktion): Promise<void> {
    if (f.sqlOeffnen) {
      await sqlArbeit(this.shell.currentWidget)?.sqlOeffnen();
    } else if (f.text) {
      await this.senden(f.text);
    } else {
      this.eingabe.focus();
    }
  }

  private leeren(): void {
    this.abbruch?.abort();
    this.gespraech = new Gespraech();
    this.verlauf.replaceChildren();
  }

  private async umschalten(): Promise<void> {
    if (verbindung.lesen()) {
      this.abbruch?.abort();
      verbindung.trennen();
      this.zeile('hinweis', 'Die KI ist getrennt und dein Schlüssel gelöscht.');
    } else {
      await verbindung.herstellen();
    }
    this.zeichnen();
  }

  private async senden(frage: string): Promise<void> {
    frage = frage.trim();
    if (!frage || this.abbruch) {
      return;
    }
    const arbeit = this.arbeit;
    if (!arbeit) {
      return;
    }
    arbeit.vorbereiten();
    if (!verbindung.lesen()) {
      const ergebnis = await verbindung.herstellen();
      this.zeichnen();
      if (ergebnis === 'kopieren') {
        await kopierenUndOeffnen(arbeit, this.modus, frage);
      }
      if (ergebnis !== 'verbunden') {
        return;
      }
    }
    this.zeile('frage', frage);
    this.eingabe.value = '';
    const abbruch = (this.abbruch = new AbortController());
    this.zeichnen();
    const warten = this.zeile('hinweis', 'Die KI denkt nach …');
    try {
      await this.gespraech.fragen(verbindung.lesen()!, arbeit, this.modus, frage, this.anzeige(abbruch.signal, warten), abbruch.signal);
    } catch (fehler) {
      if (abbruch.signal.aborted) {
        this.zeile('hinweis', 'Angehalten.');
      } else {
        console.error(fehler);
        const meldung = (fehler as Error).message;
        const hilfe = document.createElement('button');
        hilfe.type = 'button';
        hilfe.textContent = 'Fehlersuche';
        // Die Fehlersuche ist eine eigene Erweiterung (extensions/hilfe) und hört auf dieses Ereignis.
        hilfe.addEventListener('click', () => window.dispatchEvent(new CustomEvent('binfbench:fehlersuche', { detail: { thema: 'ki', meldung } })));
        const zeile = this.zeile('fehler', meldung);
        if (document.body.dataset.fehlersuche === 'an') {
          zeile.append(document.createElement('br'), hilfe);
        }
      }
    } finally {
      warten.remove();
      this.abbruch = null;
      this.zeichnen();
    }
  }

  private zeile(art: string, text: string): HTMLElement {
    const zeile = document.createElement('div');
    zeile.className = `binf-ki-${art}`;
    zeile.textContent = text;
    this.verlauf.append(zeile);
    this.nachUnten();
    return zeile;
  }

  private nachUnten(): void {
    this.verlauf.scrollTop = this.verlauf.scrollHeight;
  }

  private anzeige(signal: AbortSignal, warten: HTMLElement): IAnzeige {
    // „Die KI denkt nach“ steht immer ganz unten.
    const ansEnde = () => {
      this.verlauf.append(warten);
      this.nachUnten();
    };
    return {
      antwort: () => {
        const blase = this.zeile('antwort', '');
        ansEnde();
        let text = '';
        return {
          mehr: teil => {
            text += teil;
            blase.textContent = text;
            this.nachUnten();
          },
          fertig: () => {
            const ansicht = this.rendermime.createRenderer('text/markdown');
            void ansicht.renderModel(new MimeModel({ data: { 'text/markdown': text } })).then(() => {
              MessageLoop.sendMessage(ansicht, Widget.Msg.BeforeAttach);
              blase.replaceChildren(ansicht.node);
              MessageLoop.sendMessage(ansicht, Widget.Msg.AfterAttach);
              this.nachUnten();
            });
          }
        };
      },
      hinweis: text => {
        this.zeile('schritt', text);
        ansEnde();
      },
      erlauben: (frage, code, ja) =>
        new Promise((fertig, ablehnen) => {
          const karte = this.zeile('karte', '');
          const satz = document.createElement('p');
          satz.textContent = frage;
          const vorschau = document.createElement('pre');
          vorschau.textContent = code;
          const antworten = (wert: boolean) => {
            karte.replaceWith(this.zeile(wert ? 'schritt' : 'hinweis', wert ? `${ja}: erlaubt` : `${ja}: abgelehnt`));
            warten.hidden = false;
            ansEnde();
            fertig(wert);
          };
          const knopf = (name: string, wert: boolean) => {
            const k = document.createElement('button');
            k.type = 'button';
            k.textContent = name;
            k.className = wert ? 'binf-ki-ja' : '';
            k.addEventListener('click', () => antworten(wert));
            return k;
          };
          karte.append(satz, vorschau, knopf(ja, true), knopf('Nicht', false));
          warten.hidden = true;
          this.nachUnten();
          signal.addEventListener('abort', () => {
            karte.remove();
            ablehnen(signal.reason);
          });
        })
    };
  }
}
