/**
 * An einer Live-Runde teilnehmen: eine schmale Leiste am unteren Rand mit der Frage und vier Rückmeldungen. Das eigene
 * Notebook bleibt offen und bedienbar. Verschickt werden nur A bis F und die festen Signale, nie Code oder Dateinamen.
 */
import type { ILabShell, JupyterFrontEnd } from '@jupyterlab/application';
import { InputDialog, Notification } from '@jupyterlab/apputils';
import { BoxLayout, Widget } from '@lumino/widgets';

import { bildknopf, el, knopf, satz, symbol, tooltips } from './bau.ts';
import { DIENST, ENDE, type ILage, Leitung, SIGNALE } from './leitung.ts';

const RUNDE = 'binfbench-live-teilnahme';
const NUMMER = 'binfbench-live-nummer';
/** So lange gilt ein Signal beim Dienst */
const KLINGT_AB = 120_000;
const SCHLUSS: Record<number, string> = {
  [ENDE.runde]: 'Die Live-Runde ist beendet.',
  [ENDE.gesperrt]: 'Die Live-Runde nimmt gerade niemanden mehr auf. Frag kurz vorn nach.',
  [ENDE.keineRunde]: 'Diese ID gibt es gerade nicht. Vergleiche sie mit der ID auf dem Beamer.',
  [ENDE.ersetzt]: 'Du nimmst jetzt in einem anderen Fenster an der Live-Runde teil.',
  [ENDE.voll]: 'Die Live-Runde ist voll.'
};

/** Zufallsnummer dieses Fensters gegen doppelte Stimmen. Sie verschwindet mit dem Fenster. */
const nummer = () => {
  const neu = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
  return (sessionStorage[NUMMER] ??= neu) as string;
};

export class Teilnahme extends Widget {
  private static laufende: Teilnahme | null = null;
  static get laeuft(): boolean {
    return !!Teilnahme.laufende;
  }

  static verlassen(): void {
    Teilnahme.laufende?.dispose();
  }

  /** Fragt nach der ID, wenn sie nicht schon im Link stand. */
  static async beitreten(app: JupyterFrontEnd, id: string | null, geaendert: () => void): Promise<void> {
    let titel = 'An einer Live-Runde teilnehmen';
    for (;;) {
      const text = id ?? (await InputDialog.getText({ title: titel, label: 'Die ID steht auf dem Beamer. Dein Name und dein Code werden nicht übertragen.', placeholder: 'ABC 234', okLabel: 'Teilnehmen', cancelLabel: 'Abbrechen' })).value;
      if (text === null) {
        return;
      }
      id = text.toUpperCase().replace(/[^0-9A-Z]/g, '');
      if (/^[2-9A-HJKMNP-Z]{6}$/.test(id)) {
        break;
      }
      id = null;
      titel = 'Die ID hat sechs Zeichen, ohne 0, 1, I, L und O';
    }
    Teilnahme.verlassen();
    Teilnahme.laufende = new Teilnahme(app, id, geaendert);
    geaendert();
  }

  /** Nach dem Neuladen wieder dabei, oder über einen Link mit ?live=ID */
  static fortsetzen(app: JupyterFrontEnd, geaendert: () => void): void {
    const ausLink = new URLSearchParams(location.search).get('live');
    const id = ausLink ?? (sessionStorage[RUNDE] as string | undefined);
    if (id) {
      void Teilnahme.beitreten(app, id, geaendert);
    }
  }

  private leitung: Leitung;
  private lage: ILage | null = null;
  private wahl: string | null = null;
  private signale = new Map<string, number>();
  private frage = el('div', 'binf-live-frage');
  private knoepfe = new Map<string, HTMLButtonElement>();
  private tipp = tooltips(this.node);
  private innen = el('div', 'binf-live-innen');
  /** JupyterLab verteilt den Platz nach der Mindesthöhe, nicht nach dem Inhalt. */
  private hoehe = new ResizeObserver(() => {
    this.node.style.minHeight = `${Math.min(this.innen.offsetHeight + 3, innerHeight * 0.45)}px`;
    this.parent?.fit();
  });

  private constructor(app: JupyterFrontEnd, id: string, private geaendert: () => void) {
    super();
    this.id = 'binf-live-leiste';
    this.addClass('binf-lektion-seite');
    this.node.setAttribute('role', 'region');
    this.node.setAttribute('aria-label', 'Live-Runde');
    this.frage.setAttribute('aria-live', 'polite');
    const signale = el('div', 'binf-live-signale');
    signale.setAttribute('role', 'group');
    signale.setAttribute('aria-label', 'Rückmeldung geben');
    for (const [s, text, zeichen] of SIGNALE) {
      const k = bildknopf(zeichen, text, () => {
        const an = !this.signale.has(s);
        if (this.leitung.senden(an ? s : `${s}-aus`)) {
          this.signalSetzen(s, an);
        }
      }, `${text}. Vorn kommt nur die Anzahl an.`);
      k.setAttribute('aria-pressed', 'false');
      this.knoepfe.set(s, k);
      signale.append(k);
    }
    this.innen.append(this.frage, signale, bildknopf('beenden', 'Live-Runde verlassen', () => this.dispose()));
    this.node.append(this.innen);
    // Wer gerade programmiert, tippt nach einem Klick hier gleich weiter.
    this.node.addEventListener('mousedown', e => (e.target as Element).closest('button') && e.preventDefault());
    const rahmen = (app.shell as ILabShell).layout as BoxLayout;
    BoxLayout.setStretch(this, 0);
    rahmen.addWidget(this);
    this.hoehe.observe(this.innen);
    sessionStorage[RUNDE] = id;
    this.melden('Verbindet …');
    this.leitung = new Leitung(id, `G${nummer()}`, {
      nachricht: m => {
        if (m.art === 'da') {
          this.wahl = m.wahl;
          SIGNALE.forEach(([s]) => this.signalSetzen(s, m.signale.includes(s)));
        } else if (m.neu) {
          this.wahl = null;
        }
        this.lage = m.lage;
        this.zeigen();
      },
      getrennt: (versuch, warOffen) => this.melden(!warOffen && versuch > 2 ? 'Keine Verbindung. Dein Netz lässt sie offenbar nicht durch, am Handy geht es auch über mobile Daten.' : 'Verbindet …'),
      ende: code => {
        this.dispose();
        Notification.info(SCHLUSS[code] ?? 'Die Verbindung zur Live-Runde wurde getrennt. Tritt einfach noch einmal bei.', { autoClose: 8000 });
      }
    });
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.leitung.beenden();
    this.hoehe.disconnect();
    this.signale.forEach(u => clearTimeout(u));
    this.tipp.weg();
    sessionStorage.removeItem(RUNDE);
    Teilnahme.laufende = null;
    super.dispose();
    this.geaendert();
  }

  private melden(text: string): void {
    this.frage.replaceChildren(el('p', '', symbol('live'), text));
  }

  private signalSetzen(s: string, an: boolean): void {
    clearTimeout(this.signale.get(s));
    this.signale.delete(s);
    if (an) {
      this.signale.set(s, window.setTimeout(() => this.signalSetzen(s, false), KLINGT_AB));
    }
    this.knoepfe.get(s)!.setAttribute('aria-pressed', String(an));
  }

  private zeigen(): void {
    const { lage } = this;
    if (!lage) {
      return this.melden('Du bist dabei. Sobald vorn eine Frage läuft, antwortest du hier.');
    }
    const fokus = this.frage.contains(document.activeElement);
    const antworten = el('div', 'binf-lektion-auswahl', ...lage.antworten.map((a, i) => {
      const b = 'ABCDEF'[i];
      const k = knopf('', () => {
        if (this.leitung.senden(b)) {
          this.wahl = b;
          this.zeigen();
        }
      });
      k.append(el('b', '', b), ...satz(a).childNodes);
      k.disabled = !lage.offen;
      k.setAttribute('aria-pressed', String(this.wahl === b));
      if (lage.richtig === i + 1) {
        k.dataset.richtig = 'true';
        k.append(el('span', '', ' ✓'));
      }
      return k;
    }));
    const stand = lage.offen ? (this.wahl ? 'Gezählt. Du kannst dich noch umentscheiden.' : '') : lage.richtig && this.wahl ? (this.wahl === 'ABCDEF'[lage.richtig - 1] ? 'Richtig.' : 'Das kam anders heraus.') : 'Die Abstimmung ist geschlossen.';
    const titel = satz(lage.frage);
    titel.prepend(symbol('live'));
    this.frage.replaceChildren(titel, antworten, el('small', '', stand));
    if (fokus) {
      antworten.querySelector<HTMLElement>('[aria-pressed=true]')?.focus();
    }
  }
}

export const kannLive = (): boolean => !!DIENST;
