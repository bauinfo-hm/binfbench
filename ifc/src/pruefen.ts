/** Linke Seite „Prüfen“: erst die Übersicht über alle vier Prüfungen, dahinter jede für sich */
import type { Anmerkungen } from './anmerkungen.ts';
import type { Lage } from './befund.ts';
import { Check } from './check.ts';
import { Ids } from './ids.ts';
import { Kollisionen } from './kollisionen.ts';
import { bildtaste, el, knopf, kopfzeile, symbol } from './oberflaeche.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';
import { Vergleich } from './vergleich.ts';

/** Was jede Prüfung mitbringt, damit sie in Übersicht und Kopfzeile passt */
export interface IWerkzeug {
  readonly titel: string;
  readonly hilfe: string;
  readonly node: HTMLElement;
  /** Symbole rechts in der Kopfzeile */
  readonly aktionen: HTMLElement;
  /** Letztes Ergebnis für die Übersicht, null: noch nicht geprüft */
  lage: { lage: Lage; kurz: string } | null;
}

export class Pruefen {
  readonly node = el('section', 'tafel');
  private offen: IWerkzeug | null = null;
  private check: Check;
  private ids: Ids;
  private kollisionen: Kollisionen;
  readonly vergleich: Vergleich;
  private werkzeuge: [IWerkzeug, zeichen: string, frage: string][] = [];

  constructor(u: Umgebung, anmerkungen: Anmerkungen, wege: { technik(): void; fassung(): Promise<unknown>; datei(): Promise<unknown> }) {
    const neu = () => !this.offen && this.werkzeuge.length && this.bauen();
    this.check = new Check(u, anmerkungen, neu);
    this.ids = new Ids(u, anmerkungen, neu, () => this.zeige(this.ids));
    this.kollisionen = new Kollisionen(u, anmerkungen, wege.technik, neu);
    this.vergleich = new Vergleich(u, anmerkungen, wege, neu);
    this.werkzeuge = [[this.check, 'pruefen', 'Ist das Modell sauber?'], [this.ids, 'ids', 'Steht drin, was verlangt ist?'], [this.kollisionen, 'kollision', 'Stößt etwas zusammen?'], [this.vergleich, 'vergleich', 'Was hat sich geändert?']];
    this.bauen();
  }

  get datei(): Ids['datei'] {
    return this.ids.datei;
  }
  laden(text: string, name: string, gleich = true): Promise<void> {
    return this.ids.laden(text, name, gleich);
  }
  leeren(): void {
    this.ids.leeren();
    this.kollisionen.leeren();
    this.check.leeren();
    this.zeige(null);
  }
  /** Der Modell-Check braucht keine Angaben, er läuft gleich mit. */
  gezeigt(): void {
    void this.check.gezeigt();
  }

  private zeige(w: IWerkzeug | null): void {
    this.offen = w;
    this.bauen();
    if (w === this.check) {
      this.gezeigt();
    }
  }

  private bauen(): void {
    const w = this.offen;
    if (w) {
      const zurueck = bildtaste('links', 'Alle Prüfungen', () => {
        this.zeige(null);
        this.node.querySelector<HTMLElement>('.kachel')?.focus();
      });
      const kopf = kopfzeile(w.titel, w.hilfe, w.aktionen);
      kopf.prepend(zurueck);
      return this.node.replaceChildren(kopf, w.node);
    }
    const halter = el('div', 'kacheln', ...this.werkzeuge.map(([x, zeichen, frage]) => {
      const k = knopf('', () => this.zeige(x), 'kachel'), lage = el('small', 'lage', x.lage?.kurz ?? frage);
      k.append(symbol(zeichen), el('strong', '', x.titel), lage);
      k.dataset.lage = x.lage?.lage ?? '';
      k.dataset.tipp = frage;
      return k;
    }));
    this.node.replaceChildren(kopfzeile('Prüfen', ''), halter);
  }
}
