/** Bereich „Live“: teilnehmen, oder im Dozentenmodus eine Runde leiten */
import { beiWechsel, istDozent, schalten } from '../../extensions/lektion/src/dozent.ts';
import { DIENST } from '../../extensions/lektion/src/leitung.ts';
import type { Anmerkungen } from './anmerkungen.ts';
import { Folgen } from './folgen.ts';
import { el, knopf, satz } from './oberflaeche.ts';
import type { Umgebung } from './umgebung.ts';
import { Vorn } from './vorn.ts';

export interface IWerkzeug {
  anmerkungen: Anmerkungen;
  oeffnen(dateien: { name: string; daten: Blob; quelle?: string }[]): Promise<boolean>;
  ausNetz(adresse: string, name?: string): Promise<boolean>;
  /** Den Bereich nach vorn holen, etwa bei einer neuen Frage */
  zeigen(): void;
  geaendert(laeuft: boolean): void;
}
export const MERKER = 'binf-ifc-live';
export const FALSCH = 'Die ID hat sechs Zeichen, ohne 0, 1, I, L und O.';
const kennung = (text: string): string | null => text.toUpperCase().replace(/[^0-9A-Z]/g, '').match(/^[2-9A-HJKMNP-Z]{6}$/)?.[0] ?? null;

export class LiveBereich {
  readonly node = el('section', 'tafel');
  private folgen: Folgen | null = null;
  private vorn: Vorn;

  constructor(private u: Umgebung, private w: IWerkzeug) {
    this.vorn = new Vorn(u, w, () => this.bauen());
    beiWechsel(() => this.bauen());
    const alt = JSON.parse(sessionStorage.getItem(MERKER) ?? 'null') as { folgen?: string; vorn?: object } | null;
    if (alt?.folgen) {
      this.beitreten(alt.folgen);
    } else if (alt?.vorn && istDozent()) {
      void this.vorn.starten();
    }
    this.bauen();
  }

  beitreten(text: string): void {
    const id = kennung(text);
    if (!id) {
      return this.bauen(FALSCH);
    }
    this.folgen?.beenden();
    this.folgen = new Folgen(this.u, id, this.w, schluss => {
      this.folgen = null;
      this.bauen(schluss);
    });
    this.bauen();
  }

  private bauen(meldung = ''): void {
    if (this.folgen) {
      return this.node.replaceChildren(this.folgen.node);
    }
    if (this.vorn.laeuft) {
      return this.node.replaceChildren(this.vorn.node);
    }
    const feld = el('input', 'kennung'), stand = el('p', 'stand', meldung);
    Object.assign(feld, { type: 'text', maxLength: 9, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'ABC 234' });
    stand.setAttribute('role', 'status');
    const form = el('form', '', el('label', '', 'ID vom Beamer', feld), el('button', 'haupt', 'Teilnehmen'), stand);
    form.addEventListener('submit', e => {
      e.preventDefault();
      this.beitreten(feld.value);
    });
    const dozent = istDozent();
    this.node.replaceChildren(el('h2', '', 'Live-Runde'), ...(DIENST
      ? [satz('Alle sehen dasselbe Modell aus demselben Blickwinkel wie vorn. Du kannst jederzeit selbst weiterdrehen und mit einem Klick zurückkommen.'), form, el('small', '', 'Freiwillig und ohne Namen.')]
      : [satz('Live-Runden sind auf dieser Seite nicht eingerichtet.')]),
    ...(dozent ? [el('hr'), this.vorn.start, knopf('Dozentenmodus ausschalten', () => schalten(false))]
      : [el('details', '', el('summary', '', 'Für Lehrende'), el('div', 'darunter', satz('Im Dozentenmodus leitest du eine Runde, verteilst Modelle und steuerst den Beamer.'), knopf('Dozentenmodus einschalten', () => schalten(true))))]));
  }
}
