import { IRenderMimeRegistry, MimeModel } from '@jupyterlab/rendermime';
import { LabIcon } from '@jupyterlab/ui-components';
import type { JupyterFrontEnd } from '@jupyterlab/application';
import type { INotebookTracker } from '@jupyterlab/notebook';
import { ISignal, Signal } from '@lumino/signaling';
import { Message, MessageLoop } from '@lumino/messaging';
import { Widget } from '@lumino/widgets';

import type { IAnzeige, IArbeit } from './arbeit';
import { BEISPIEL, EINLEITUNG, FUNKTIONEN, IFunktion, Modus, UEBEN } from './funktionen';
import { Gespraech } from './gespraech';
import { kopierenUndOeffnen } from './kopieren';
import { notebookArbeit } from './notebook';
import { sqlArbeit } from './sql';
import { Ueben } from './ueben';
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
  /** „Üben“ hat ein eigenes Gespräch je Aufgabe und hängt nicht am offenen Dokument. */
  private modus: Modus | 'ueben';
  private ueben: Ueben;
  private uebung = new Gespraech();
  private shell: JupyterFrontEnd.IShell;
  private _umgeschaltet = new Signal<this, void>(this);

  constructor(app: JupyterFrontEnd, private notebooks: INotebookTracker, private rendermime: IRenderMimeRegistry) {
    super();
    const shell = (this.shell = app.shell);
    this.id = 'binf-ki-leiste';
    this.title.icon = symbol;
    this.title.caption = 'KI fragen';
    this.node.innerHTML = `
      <div class="binf-ki-kopf">
        <h2>KI fragen</h2>
        <button type="button" data-tun="leeren" title="Gespräch löschen und neu anfangen">Neues Gespräch</button>
        <button type="button" data-tun="verbinden"></button>
      </div>
      <div class="binf-ki-modus" role="group" aria-label="Modus">
        <button type="button" data-modus="lernen">Lernen</button>
        <button type="button" data-modus="bauen">Bauen</button>
        <button type="button" data-modus="ueben">Üben</button>
      </div>
      <p class="binf-ki-worum"></p>
      <p class="binf-ki-einleitung"></p>
      <div class="binf-ki-funktionen"></div>
      <div class="binf-ki-verlauf" role="log" aria-live="polite"></div>
      <form>
        <textarea rows="3" aria-label="Nachricht an die KI"></textarea>
        <button type="submit"></button>
      </form>`;
    const gemerkt = localStorage.getItem(MERKER);
    this.modus = gemerkt === 'bauen' || gemerkt === 'ueben' ? gemerkt : 'lernen';
    this.ueben = new Ueben(app, notebooks, () => this.zeichnen());
    this.node.querySelector('.binf-ki-funktionen')!.before(this.ueben.node);

    this.node.addEventListener('click', e => {
      const knopf = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (knopf?.dataset.modus) {
        this.modus = knopf.dataset.modus as Modus | 'ueben';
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
    const { modus } = this;
    const uebt = modus === 'ueben';
    this.ueben.node.hidden = !uebt;
    this.node.querySelector<HTMLElement>('.binf-ki-worum')!.hidden = uebt;
    if (uebt) {
      this.uebenZeichnen();
      return;
    }
    const { arbeit } = this;
    const thema = arbeit?.thema ?? 'python';
    const laeuft = this.abbruch !== null;
    // In der Datenbankansicht gibt es nichts, wohin die KI schreiben könnte.
    const nurOeffnen = thema === 'datenbank' && modus === 'bauen';
    this.node.querySelector('.binf-ki-worum')!.textContent = arbeit ? `Es geht um: ${arbeit.name}` : 'Öffne ein Notebook, eine SQL-Datei oder eine Datenbank.';
    this.node.querySelector('.binf-ki-einleitung')!.textContent = arbeit ? EINLEITUNG[thema][modus] : '';
    this.knoepfe(laeuft, !!arbeit && !nurOeffnen, BEISPIEL[thema][modus]);
    this.eingabe.disabled = nurOeffnen;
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

  /** Modus, Verbindung und Eingabefeld sehen in jedem Modus gleich aus. */
  private knoepfe(laeuft: boolean, bereit: boolean, beispiel: string): void {
    for (const k of this.node.querySelectorAll<HTMLButtonElement>('[data-modus]')) {
      k.setAttribute('aria-pressed', String(k.dataset.modus === this.modus));
      k.disabled = laeuft;
    }
    this.node.querySelector('[data-tun=verbinden]')!.textContent = verbindung.lesen() ? 'Trennen' : 'Verbinden';
    const senden = this.node.querySelector<HTMLButtonElement>('[type=submit]')!;
    senden.textContent = laeuft ? 'Stopp' : 'Senden';
    senden.disabled = !laeuft && !bereit;
    this.eingabe.disabled = false;
    this.eingabe.placeholder = beispiel;
  }

  private uebenZeichnen(): void {
    const laeuft = this.abbruch !== null;
    const { ueben } = this;
    const { aufgabe } = ueben;
    if (this.isVisible) {
      ueben.oeffnen();
    }
    ueben.sperren(laeuft);
    this.knoepfe(laeuft, aufgabe !== null, UEBEN.eingabe);
    this.node.querySelector('.binf-ki-einleitung')!.textContent = aufgabe ? '' : UEBEN.einleitung; // danach zählt der Platz fürs Gespräch
    const neu = { name: aufgabe ? 'Nächste Aufgabe' : 'Neue Aufgabe', hilfe: 'Die KI denkt sich eine Aufgabe zum gewählten Bereich aus', tun: () => this.neueAufgabe(), haupt: !aufgabe, gesperrt: !ueben.bereit };
    const eintraege: { name: string; hilfe: string; tun: () => unknown; haupt?: boolean; gesperrt?: boolean }[] = aufgabe
      ? [
          { name: 'Im Notebook lösen', hilfe: 'Schreibt die Aufgabe in dein Notebook „Meine Aufgaben“, mit Platz für deine Lösung', tun: () => this.imNotebook() },
          { name: 'Tipp geben', hilfe: 'Ein kleiner Hinweis, keine Lösung', tun: () => this.zurAufgabe('Gib mir einen Tipp für den nächsten Schritt.') },
          { name: 'Lösung prüfen', hilfe: 'Rückmeldung zu deiner Lösung im Notebook oder zum Text unten', tun: () => this.pruefen() },
          { name: 'Lösung zeigen', hilfe: 'Zeigt eine Musterlösung mit Erklärung', tun: () => this.zurAufgabe('Zeig mir eine Musterlösung und erkläre sie kurz.') },
          neu
        ]
      : [neu];
    this.node.querySelector('.binf-ki-funktionen')!.replaceChildren(
      ...eintraege.map(({ name, hilfe, tun, haupt, gesperrt }) => {
        const knopf = document.createElement('button');
        knopf.type = 'button';
        knopf.textContent = name;
        knopf.title = hilfe;
        knopf.disabled = laeuft || !!gesperrt;
        knopf.classList.toggle('binf-ki-ja', !!haupt);
        knopf.addEventListener('click', () => void tun());
        return knopf;
      })
    );
  }

  private async neueAufgabe(): Promise<void> {
    if (this.abbruch) {
      return;
    }
    const vorher = this.uebung;
    this.uebung = new Gespraech(); // Die alte Aufgabe soll die neue nicht färben.
    const antwort = await this.schicken(this.ueben.arbeitFuerNeue(), this.uebung, 'lernen', this.ueben.neueFrage());
    if (antwort) {
      this.ueben.gestellt(antwort);
      this.zeichnen();
    } else {
      this.uebung = vorher;
    }
  }

  private async zurAufgabe(frage: string): Promise<void> {
    await this.schicken(await this.ueben.arbeitFuerAufgabe(), this.uebung, 'lernen', frage);
  }

  private async pruefen(): Promise<void> {
    const antwort = this.eingabe.value.trim();
    if (antwort) {
      await this.zurAufgabe(`Prüf bitte meine Antwort: ${antwort}`);
    } else if (await this.ueben.hatLoesung()) {
      await this.zurAufgabe('Prüf bitte meine Lösung im Notebook.');
    } else {
      this.zeile('hinweis', 'Schreib deine Antwort unten ins Feld oder klick auf „Im Notebook lösen“.');
      this.eingabe.focus();
    }
  }

  private async imNotebook(): Promise<void> {
    try {
      await this.ueben.imNotebook();
    } catch (fehler) {
      console.error(fehler);
      this.zeile('fehler', 'Die Aufgabe ließ sich nicht ins Notebook schreiben. Versuch es noch einmal.');
    }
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
    this.uebung = new Gespraech();
    this.ueben.leeren();
    this.verlauf.replaceChildren();
    this.zeichnen();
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
    if (this.modus === 'ueben') {
      if (this.ueben.aufgabe) {
        await this.zurAufgabe(frage);
      }
      return;
    }
    const { arbeit } = this;
    if (arbeit) {
      await this.schicken(arbeit, this.gespraech, this.modus, frage);
    }
  }

  /** Liefert die Antwort oder null, wenn keine kam. */
  private async schicken(arbeit: IArbeit, gespraech: Gespraech, modus: Modus, frage: string): Promise<string | null> {
    if (this.abbruch) {
      return null;
    }
    arbeit.vorbereiten();
    if (!verbindung.lesen()) {
      const ergebnis = await verbindung.herstellen();
      this.zeichnen();
      if (ergebnis === 'kopieren') {
        await kopierenUndOeffnen(arbeit, modus, frage);
      }
      if (ergebnis !== 'verbunden') {
        return null;
      }
    }
    this.zeile('frage', frage);
    this.eingabe.value = '';
    const abbruch = (this.abbruch = new AbortController());
    this.zeichnen();
    const warten = this.zeile('hinweis', 'Die KI denkt nach …');
    try {
      return await gespraech.fragen(verbindung.lesen()!, arbeit, modus, frage, this.anzeige(abbruch.signal, warten), abbruch.signal);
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
    return null;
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
