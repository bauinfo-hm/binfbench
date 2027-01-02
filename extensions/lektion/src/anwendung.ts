/** Eine Anwendung der BINF Bench neben dem Schritt, heute „Bilder erkennen“ aus „KI erleben“. */
import { PageConfig, URLExt } from '@jupyterlab/coreutils';

import { el } from './bau.ts';
import { Fenster, Verbindung } from './fenster.ts';
import type { IAnwendung } from './format.ts';

/** Nur was hier steht, darf eine Lektion öffnen. Adressen aus einer Lektion öffnet sie nie. */
export const ANWENDUNGEN: Record<string, { titel: string; pfad: string; zeichen: string; beispiel: string; beispielName: string }> = {
  'ki-bilder': { titel: 'Bilder erkennen', pfad: 'ki/bilder/index.html', zeichen: 'binfKi', beispiel: 'ki/bilder/beispiele/risse.json', beispielName: 'Beispiel: Risse im Beton' }
};

export class Anwendungsfenster extends Fenster {
  private geladen: string | null = null;
  private daten: Blob | null = null;
  private lauf = 0;

  constructor(readonly art: string, private holen: (name: string) => Promise<Blob>, knoepfe: HTMLElement[]) {
    super(ANWENDUNGEN[art].titel, ANWENDUNGEN[art].pfad, ANWENDUNGEN[art].zeichen, knoepfe);
    this.name.textContent = ANWENDUNGEN[art].titel;
  }

  /** Ohne `start` geht es dort weiter, wo der Schritt davor aufgehört hat. */
  async zeigen({ datei = '', start }: IAnwendung, vonVorn = false): Promise<void> {
    const lauf = ++this.lauf;
    try {
      if (this.geladen !== datei || vonVorn) {
        this.melden('Die Fotos werden geladen …');
        const daten = datei ? await this.holen(datei) : await fetch(URLExt.join(PageConfig.getBaseUrl(), ANWENDUNGEN[this.art].beispiel)).then(a => {
          if (!a.ok) {
            throw new Error('Das Beispiel lädt nicht. Prüf deine Internetverbindung.');
          }
          return a.blob();
        });
        if (lauf !== this.lauf) {
          return;
        }
        this.geladen = null;
        await this.tun('satz', { daten });
        [this.geladen, this.daten] = [datei, daten];
      }
      if (start && lauf === this.lauf) {
        this.melden('Die KI wird vorbereitet …');
        await this.tun('zustand', { zustand: start });
      }
      if (lauf === this.lauf) {
        this.melden('');
        this.geaendert?.();
      }
    } catch (fehler) {
      if (lauf === this.lauf) {
        this.melden((fehler as Error).message);
      }
    }
  }
  lesen = async (): Promise<object> => (await this.tun('zustandLesen')).zustand;

  /** Dieselbe Anwendung noch einmal im Fenster für den Beamer, gleichgehalten über ihren Zustand */
  get spiegelbar(): Blob | null {
    return this.geladen === null ? null : this.daten;
  }
}

export class Anwendungsspiegel {
  readonly rahmen: HTMLIFrameElement;
  private verbindung: Verbindung;
  private daten: Blob | null = null;
  private laeuft = false;
  private nochmal = false;

  constructor(readonly quelle: Anwendungsfenster, fenster: Window) {
    this.rahmen = fenster.document.importNode(el('iframe'));
    this.verbindung = new Verbindung(this.rahmen, ANWENDUNGEN[quelle.art].pfad, ANWENDUNGEN[quelle.art].zeichen, () => undefined, fenster);
  }
  async angleichen(): Promise<void> {
    this.nochmal = true;
    if (this.laeuft) {
      return;
    }
    this.laeuft = true;
    try {
      while (this.nochmal) {
        this.nochmal = false;
        const daten = this.quelle.spiegelbar;
        if (!daten) {
          break;
        }
        if (daten !== this.daten) {
          await this.verbindung.tun('satz', { daten });
          this.daten = daten;
        }
        await this.verbindung.tun('zustand', { zustand: await this.quelle.lesen() });
      }
    } catch (fehler) {
      console.warn(fehler);
    }
    this.laeuft = false;
  }
  weg(): void {
    this.verbindung.weg();
    this.rahmen.remove();
  }
}
