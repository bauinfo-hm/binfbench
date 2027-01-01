/**
 * An einer Live-Runde teilnehmen: Die Seitenleiste rechts zeigt, was vorn gerade dran ist, zum Mitmachen. Auf dem Handy liegt
 * sie unten. Das eigene Notebook bleibt offen und bedienbar. Verschickt werden kurze feste Zeichen (siehe umfrage.ts) und
 * Kommentare, die jemand selbst absendet, nie Code oder Dateinamen.
 */
import type { ILabShell, JupyterFrontEnd } from '@jupyterlab/application';
import { InputDialog, Notification } from '@jupyterlab/apputils';
import { BoxLayout, Widget } from '@lumino/widgets';

import { bildknopf, el, knopf, satz, symbol, tooltips } from './bau.ts';
import { DIENST, ENDE, Leitung, SIGNALE } from './leitung.ts';
import { Mitgehen } from './mitgehen.ts';
import { codezeilen, ordnen, werte } from './uebungen.ts';
import { buchstabe, type ILage, lageLesen, stimmtBis, werteAls01 } from './umfrage.ts';

const ID = 'binf-live-leiste';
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

const HINWEIS = 'Anonym. Bitte keine Namen oder anderen persönlichen Angaben.';
const breit = () => innerWidth > 700;
const FALSCH = 'Die ID hat sechs Zeichen, ohne 0, 1, I, L und O';
const kennung = (text: string): string | null => text.toUpperCase().replace(/[^0-9A-Z]/g, '').match(/^[2-9A-HJKMNP-Z]{6}$/)?.[0] ?? null;

/** Seitenleiste ohne laufende Runde: die ID eingeben. Bis dahin entsteht keine Verbindung. */
class Beitritt extends Widget {
  private static offen: Beitritt | null = null;
  static weg(): void {
    Beitritt.offen?.dispose();
    Beitritt.offen = null;
  }
  static zeigen(app: JupyterFrontEnd, geaendert: () => void, meldung = ''): void {
    if (!Beitritt.offen || meldung) {
      Beitritt.weg();
      Beitritt.offen = new Beitritt(app, geaendert, meldung);
    }
    app.shell.activateById(ID);
  }

  private feld = el('input');

  private constructor(app: JupyterFrontEnd, geaendert: () => void, text: string) {
    super();
    this.id = ID;
    this.title.label = 'Live';
    this.title.caption = 'Live-Runde';
    this.addClass('binf-lektion-seite');
    this.addClass('binf-live-seitlich');
    const { feld } = this;
    Object.assign(feld, { type: 'text', maxLength: 9, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'ABC 234' });
    const meldung = el('p', 'binf-live-stand', text);
    meldung.setAttribute('role', 'status');
    const form = el('form', '', el('label', '', 'ID vom Beamer', feld), el('button', 'binf-lektion-haupt', 'Teilnehmen'), meldung);
    form.addEventListener('submit', e => {
      e.preventDefault();
      const id = kennung(feld.value);
      if (id) {
        void Teilnahme.beitreten(app, id, geaendert);
      } else {
        meldung.textContent = `${FALSCH}.`;
        feld.focus();
      }
    });
    this.node.append(el('div', 'binf-live-innen', el('header', '', symbol('live'), el('strong', '', 'Live-Runde')),
      el('p', '', 'Läuft in der Vorlesung gerade eine Live-Runde? Dann machst du hier mit: abstimmen, Übungen lösen, Rückmeldung geben. Gibt es ein Notebook dazu, bekommst du es gleich mit.'), form,
      el('small', '', 'Freiwillig und ohne Namen. Dein Code wird nicht übertragen.')));
    app.shell.add(this, 'right', { rank: 50 });
  }

  protected onActivateRequest(): void {
    this.feld.focus();
  }
}

export class Teilnahme extends Widget {
  private static laufende: Teilnahme | null = null;
  static get laeuft(): boolean {
    return !!Teilnahme.laufende;
  }

  /** Seitenleiste zeigen: die laufende Runde oder die Eingabe der ID. Auf dem Handy fragt ein kleines Fenster danach. */
  static oeffnen(app: JupyterFrontEnd, geaendert: () => void): void {
    if (Teilnahme.laufende) {
      Teilnahme.laufende.seitlich ? app.shell.activateById(ID) : Teilnahme.laufende.node.querySelector<HTMLElement>('button')?.focus();
    } else if (breit()) {
      Beitritt.zeigen(app, geaendert);
    } else {
      void Teilnahme.beitreten(app, null, geaendert);
    }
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
      id = kennung(text);
      if (id) {
        break;
      }
      titel = FALSCH;
    }
    Beitritt.weg();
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
  private mitgehen: Mitgehen;
  private lage: ILage | null = null;
  /** Vorn läuft eine Frage, aber diese Seite versteht sie nicht. */
  private unlesbar = false;
  private wahl: string | null = null;
  private signale = new Map<string, number>();
  /** Was in der laufenden Übung eingetragen ist. Bleibt in diesem Fenster. */
  private eingabe: string[] | undefined;
  private seitlich = breit();
  private frage = el('div', 'binf-live-frage');
  private kommentar = el('form', 'binf-live-kommentieren');
  private text = el('textarea');
  private kommentarStand = el('p', 'binf-live-stand');
  private kommentarKnopf!: HTMLButtonElement;
  private knoepfe = new Map<string, HTMLButtonElement>();
  private tipp = tooltips(this.node);
  private innen = el('div', 'binf-live-innen');
  /** JupyterLab verteilt den Platz nach der Mindesthöhe, nicht nach dem Inhalt. */
  private hoehe = new ResizeObserver(() => {
    this.node.style.minHeight = `${Math.min(this.innen.offsetHeight + 3, innerHeight * 0.45)}px`;
    this.parent?.fit();
  });

  private constructor(private app: JupyterFrontEnd, id: string, private geaendert: () => void) {
    super();
    this.id = ID;
    this.title.label = 'Live';
    this.title.caption = 'Live-Runde';
    this.addClass('binf-lektion-seite');
    this.node.setAttribute('role', 'region');
    this.node.setAttribute('aria-label', 'Live-Runde');
    this.frage.setAttribute('aria-live', 'polite');
    const signale = el('div', 'binf-live-signale');
    signale.setAttribute('role', 'group');
    signale.setAttribute('aria-label', 'Rückmeldung geben');
    for (const [s, text, zeichen] of SIGNALE) {
      const k = knopf('', () => {
        const an = !this.signale.has(s);
        if (this.leitung.senden(an ? s : `${s}-aus`)) {
          this.signalSetzen(s, an);
        }
      });
      k.append(symbol(zeichen), el('span', '', text));
      k.setAttribute('aria-label', text);
      k.dataset.tipp = `${text}. Vorn kommt nur die Anzahl an.`;
      k.setAttribute('aria-pressed', 'false');
      this.knoepfe.set(s, k);
      signale.append(k);
    }
    this.mitgehen = new Mitgehen(app, id);
    this.kommentarBauen();
    const verlassen = bildknopf('beenden', 'Live-Runde verlassen', () => this.dispose());
    if (this.seitlich) {
      this.addClass('binf-live-seitlich');
      this.innen.append(el('header', '', symbol('live'), el('strong', '', `Live ${id.slice(0, 3)} ${id.slice(3)}`), verlassen), this.frage, this.mitgehen.node,
        el('h3', '', 'Rückmeldung nach vorn'), signale, this.kommentar);
    } else {
      this.innen.append(this.frage, this.mitgehen.node, signale, this.kommentarKnopf, verlassen);
    }
    this.node.append(this.innen);
    // Wer gerade programmiert, tippt nach einem Klick hier gleich weiter.
    this.node.addEventListener('mousedown', e => (e.target as Element).closest('button') && e.preventDefault());
    if (this.seitlich) {
      app.shell.add(this, 'right', { rank: 50 });
      app.shell.activateById(ID);
    } else {
      BoxLayout.setStretch(this, 0);
      ((app.shell as ILabShell).layout as BoxLayout).addWidget(this);
      this.hoehe.observe(this.innen);
    }
    sessionStorage[RUNDE] = id;
    this.melden('Verbindet …');
    this.leitung = new Leitung(id, `G${nummer()}`, {
      nachricht: m => {
        this.mitgehen.nachricht(m);
        if (m.art === 'da') {
          this.kommentarAn(m.kommentare);
          this.wahl = m.wahl;
          SIGNALE.forEach(([s]) => this.signalSetzen(s, m.signale.includes(s)));
        } else if (m.art === 'kommentare') {
          return this.kommentarAn(m.an);
        } else if (m.art === 'kommentar') {
          return this.kommentarAntwort(m);
        } else if (m.art !== 'lage') {
          return; // Notebook und Stand, oder etwas aus einer neueren Fassung
        } else if (m.neu) {
          this.wahl = null;
          this.eingabe = undefined;
        }
        this.lage = lageLesen(m.lage);
        this.unlesbar = !!m.lage && !this.lage;
        this.zeigen();
        if (this.lage?.offen && this.seitlich && (m.neu || m.art === 'da')) {
          this.app.shell.activateById(ID);
        }
      },
      getrennt: (versuch, warOffen) => this.melden(!warOffen && versuch > 2 ? 'Keine Verbindung. Dein Netz lässt sie offenbar nicht durch, am Handy geht es auch über mobile Daten.' : 'Verbindet …'),
      ende: code => {
        const text = SCHLUSS[code] ?? 'Die Verbindung zur Live-Runde wurde getrennt. Tritt einfach noch einmal bei.';
        const zuSehen = this.seitlich && this.isVisible;
        const angeboten = code === ENDE.runde && this.mitgehen.amEnde(text);
        this.dispose();
        if (zuSehen) {
          Beitritt.zeigen(app, geaendert, text);
        } else if (!angeboten) {
          Notification.info(text, { autoClose: 8000 });
        }
      }
    });
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.leitung.beenden();
    this.mitgehen.aufhoeren();
    this.hoehe.disconnect();
    this.signale.forEach(u => clearTimeout(u));
    this.tipp.weg();
    sessionStorage.removeItem(RUNDE);
    Teilnahme.laufende = null;
    super.dispose();
    this.geaendert();
  }

  // ---- Kommentar ------------------------------------------------------------------------------

  private kommentarBauen(): void {
    const { text, kommentar } = this;
    Object.assign(text, { rows: 2, maxLength: 200, placeholder: 'Frage oder Kommentar' });
    this.kommentarStand.setAttribute('role', 'status');
    text.setAttribute('aria-label', 'Frage oder Kommentar');
    kommentar.append(text, el('button', '', 'Senden'), this.kommentarStand, el('small', '', HINWEIS));
    kommentar.addEventListener('submit', e => {
      e.preventDefault();
      this.kommentarSenden(text.value);
    });
    text.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        kommentar.requestSubmit();
      }
    });
    // Unten auf dem Handy ist kein Platz für ein Feld, dort öffnet ein Knopf ein Fenster.
    this.kommentarKnopf = bildknopf('notiz', 'Frage oder Kommentar schreiben', async () => {
      const { value } = await InputDialog.getText({ title: 'Frage oder Kommentar', label: HINWEIS, okLabel: 'Senden', cancelLabel: 'Abbrechen' });
      this.kommentarSenden(value ?? '');
    });
  }
  private kommentarSenden(text: string): void {
    if (text.trim() && !this.leitung.senden(`K:${text.trim().slice(0, 200)}`)) {
      this.kommentarAntwort({ ok: false, grund: 'Gerade keine Verbindung.' });
    }
  }
  private kommentarAn(an: boolean): void {
    this.kommentar.hidden = this.kommentarKnopf.hidden = !an;
  }
  private kommentarAntwort({ ok, grund }: { ok: boolean; grund?: string }): void {
    const text = ok ? 'Ist vorn angekommen.' : String(grund);
    if (ok) {
      this.text.value = '';
    }
    this.kommentarStand.textContent = text;
    if (!this.seitlich) {
      Notification.emit(text, ok ? 'success' : 'info', { autoClose: 5000 });
    }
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
    if (this.unlesbar) {
      return this.melden('Vorn läuft eine Frage, die hier nicht angezeigt werden kann. Lade die Seite neu, du bleibst dabei.');
    }
    if (!lage) {
      return this.melden('Du bist dabei. Sobald vorn eine Frage läuft, antwortest du hier.');
    }
    const fokus = this.frage.contains(document.activeElement);
    const titel = satz(lage.frage, 'binf-live-titel');
    if (!this.seitlich) {
      titel.prepend(symbol('live'));
    }
    const uebung = this.uebung(lage);
    this.frage.replaceChildren(titel, uebung, satz(this.stand(lage), 'binf-live-stand'));
    if (fokus) {
      uebung.querySelector<HTMLElement>('[aria-pressed=true], .binf-lektion-haupt')?.focus();
    }
  }

  private antworten(zeichen: string | null): void {
    if (this.leitung.senden(zeichen ?? '-')) {
      this.wahl = zeichen;
      this.zeigen();
    }
  }

  private uebung(lage: ILage): HTMLElement {
    const merken = (stand: string[]) => {
      this.eingabe = stand;
    };
    const auswahl = (zeichen: string, marke: string, inhalt: Iterable<Node>) => {
      const k = knopf('', () => this.antworten(zeichen));
      k.append(el('b', '', marke), ...inhalt);
      k.disabled = !lage.offen;
      k.setAttribute('aria-pressed', String(this.wahl === zeichen));
      if (lage.richtig === zeichen) {
        k.dataset.richtig = 'true';
        k.append(el('span', '', ' ✓'));
      }
      return k;
    };
    const abgeben = (text: () => string) => knopf(this.wahl ? 'Noch einmal abgeben' : 'Abgeben', () => this.antworten(text()), 'binf-lektion-haupt');
    switch (lage.art) {
      case 'wahl':
        return el('div', 'binf-lektion-auswahl', ...lage.antworten!.map((a, i) => auswahl(buchstabe(i), buchstabe(i), satz(a).childNodes)));
      case 'zeile':
        return el('div', 'binf-live-code', ...lage.zeilen!.map((z, i) => (z.trim() ? auswahl(String(i + 1), String(i + 1), [el('code', '', z)]) : el('br'))));
      case 'ordnen': {
        // Die Zeilen kommen gemischt an. Ihre Reihenfolge beim Ankommen ist zugleich ihr Buchstabe.
        const code = lage.zeilen!.join('\n');
        const start = lage.zeilen!.map((_, i) => String(i));
        if (codezeilen(code).length !== start.length) {
          return el('p', '', 'Diese Übung lässt sich hier nicht zeigen.');
        }
        const folge = lage.richtig ?? this.wahl;
        this.eingabe ??= folge && folge.length === start.length ? [...folge].map(b => String(b.charCodeAt(0) - 65)) : start;
        const { knoten } = ordnen(code, lage.richtig ? [...lage.richtig].map(b => String(b.charCodeAt(0) - 65)) : this.eingabe, merken, () => undefined);
        knoten.inert = !lage.offen;
        return el('div', '', knoten, ...(lage.offen ? [abgeben(() => this.eingabe!.map(i => buchstabe(Number(i))).join(''))] : []));
      }
      case 'werte': {
        const t = lage.tabelle!;
        const { knoten } = werte(t, lage.richtig ? t.zeilen.length : 0, this.eingabe, merken, () => undefined);
        knoten.inert = !lage.offen && !lage.richtig;
        return el('div', '', knoten, ...(lage.offen ? [abgeben(() => werteAls01(t, this.eingabe ?? []))] : []));
      }
      default: {
        const k = knopf('', () => this.antworten(this.wahl ? null : 'J'), 'binf-live-fertig');
        k.append(symbol('richtig'), el('span', '', 'Ich bin fertig'));
        k.disabled = !lage.offen;
        k.setAttribute('aria-pressed', String(!!this.wahl));
        return k;
      }
    }
  }

  private stand(lage: ILage): string {
    const { wahl } = this;
    const uebung = lage.art === 'ordnen' || lage.art === 'werte';
    if (lage.offen) {
      return lage.art === 'fertig' ? (wahl ? 'Gemeldet. Ein zweiter Klick nimmt es zurück.' : 'Arbeite im Notebook und melde dich hier, wenn du so weit bist.')
        : !wahl ? '' : uebung ? 'Abgegeben. Du kannst noch ändern und neu abgeben.' : 'Gezählt. Du kannst dich noch umentscheiden.';
    }
    if (lage.art === 'werte' && lage.richtig && wahl) {
      return wahl.includes('0') ? `${[...wahl].filter(x => x === '1').length} von ${wahl.length} Werten stimmten.` : 'Alle Werte stimmten.';
    }
    if (!lage.richtig || !wahl) {
      return lage.art === 'fertig' ? 'Weiter geht es vorn.' : uebung || lage.art === 'zeile' ? 'Die Übung ist geschlossen.' : 'Die Abstimmung ist geschlossen.';
    }
    if (lage.art === 'ordnen') {
      const gut = stimmtBis(lage, wahl, lage.richtig);
      return gut === wahl.length ? 'Richtig. So gehört es.' : gut ? `Bei dir passte es bis Zeile ${gut}. So gehört es.` : 'Bei dir passte schon die erste Zeile nicht. So gehört es.';
    }
    return wahl === lage.richtig ? 'Richtig.' : lage.art === 'zeile' ? `Der Fehler steckt in Zeile ${lage.richtig}.` : 'Das kam anders heraus.';
  }
}

export const kannLive = (): boolean => !!DIENST;
