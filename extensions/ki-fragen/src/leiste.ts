import { IRenderMimeRegistry, MimeModel } from '@jupyterlab/rendermime';
import { LabIcon } from '@jupyterlab/ui-components';
import type { INotebookTracker } from '@jupyterlab/notebook';
import { MessageLoop } from '@lumino/messaging';
import { Widget } from '@lumino/widgets';

import { FUNKTIONEN, Modus } from './funktionen';
import { Gespraech, IAnzeige } from './gespraech';
import { kopierenUndOeffnen } from './kopieren';
import { auswaehlen } from './notebook';
import * as verbindung from './verbindung';

const MERKER = 'binfbench-ki-modus';

const symbol = new LabIcon({
  name: 'binfbench-ki:sprechblase',
  svgstr:
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" viewBox="0 0 24 24"><path class="jp-icon3" fill="#616161" d="M3 3h18v14H9l-6 5zm3 4v2h12V7zm0 4v2h8v-2z"/></svg>'
});

const EINLEITUNG: Record<Modus, string> = {
  lernen: 'Die KI hilft dir beim Verstehen. Die Lösung schreibst du selbst.',
  bauen: 'Du beschreibst, die KI schreibt Zellen ins Notebook. Bevor etwas läuft, fragt sie dich.'
};

export class Leiste extends Widget {
  private gespraech = new Gespraech();
  private abbruch: AbortController | null = null;
  private modus: Modus;

  constructor(private notebooks: INotebookTracker, private rendermime: IRenderMimeRegistry) {
    super();
    this.id = 'binf-ki-leiste';
    this.title.icon = symbol;
    this.title.caption = 'KI-Hilfe';
    this.node.innerHTML = `
      <header>
        <h2>KI-Hilfe</h2>
        <button type="button" data-tun="leeren" title="Gespräch löschen und neu anfangen">Neu</button>
        <button type="button" data-tun="verbinden"></button>
      </header>
      <div class="binf-ki-modus" role="group" aria-label="Modus">
        <button type="button" data-modus="lernen">Lernen</button>
        <button type="button" data-modus="bauen">Bauen</button>
      </div>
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
    this.zeichnen();
  }

  private get eingabe(): HTMLTextAreaElement {
    return this.node.querySelector('textarea')!;
  }

  private get verlauf(): HTMLElement {
    return this.node.querySelector('.binf-ki-verlauf')!;
  }

  /** Bringt Knöpfe und Beschriftungen auf den aktuellen Stand. */
  private zeichnen(): void {
    for (const k of this.node.querySelectorAll<HTMLButtonElement>('[data-modus]')) {
      k.setAttribute('aria-pressed', String(k.dataset.modus === this.modus));
      k.disabled = this.abbruch !== null;
    }
    this.node.querySelector('.binf-ki-einleitung')!.textContent = EINLEITUNG[this.modus];
    this.node.querySelector('[data-tun=verbinden]')!.textContent = verbindung.lesen() ? 'Trennen' : 'Verbinden';
    this.node.querySelector('[type=submit]')!.textContent = this.abbruch ? 'Stopp' : 'Senden';
    this.eingabe.placeholder =
      this.modus === 'lernen' ? 'Was möchtest du verstehen?' : 'Zum Beispiel: ein Programm, das die Durchbiegung eines Trägers berechnet';
    this.node.querySelector('.binf-ki-funktionen')!.replaceChildren(
      ...FUNKTIONEN[this.modus].map(f => {
        const knopf = document.createElement('button');
        knopf.type = 'button';
        knopf.textContent = f.name;
        knopf.title = f.hilfe;
        knopf.disabled = this.abbruch !== null;
        knopf.addEventListener('click', () => (f.text ? void this.senden(f.text) : this.eingabe.focus()));
        return knopf;
      })
    );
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
    const panel = this.notebooks.currentWidget;
    if (!panel) {
      this.zeile('fehler', 'Öffne zuerst ein Notebook.');
      return;
    }
    auswaehlen(panel);
    if (!verbindung.lesen()) {
      const ergebnis = await verbindung.herstellen();
      this.zeichnen();
      if (ergebnis === 'kopieren') {
        await kopierenUndOeffnen(panel, this.modus, frage);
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
      await this.gespraech.fragen(verbindung.lesen()!, panel, this.modus, frage, this.anzeige(abbruch.signal, warten), abbruch.signal);
    } catch (fehler) {
      if (abbruch.signal.aborted) {
        this.zeile('hinweis', 'Angehalten.');
      } else {
        console.error(fehler);
        this.zeile('fehler', (fehler as Error).message);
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
