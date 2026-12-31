/**
 * Welcher Bildschirm zeigt was? Eine Skizze der angeschlossenen Bildschirme zum Anklicken, wie sie nebeneinander stehen.
 * Bildschirme verraten nur Chrome und Edge, und nur mit Erlaubnis. In den anderen Browsern zieht man das Fenster selbst.
 */
import { Dialog } from '@jupyterlab/apputils';
import { Widget } from '@lumino/widgets';

import { el, knopf } from './bau.ts';

export interface IBildschirm extends Screen {
  label: string;
  left: number;
  top: number;
  availLeft: number;
  availTop: number;
  isPrimary: boolean;
  isInternal: boolean;
}
interface IDetails extends EventTarget {
  screens: IBildschirm[];
  currentScreen: IBildschirm;
}
export interface IWahl {
  publikum: IBildschirm | null;
  referent: IBildschirm | null;
}

const WAHL = 'binfbench-lektion-bildschirme';
const fenster = window as unknown as { getScreenDetails?(): Promise<IDetails> };
const anzeige = screen as Screen & EventTarget & { isExtended?: boolean };
let details: IDetails | null = null;

export const waehlbar = (): boolean => !!fenster.getScreenDetails;
/** Daran ist derselbe Bildschirm nach dem Umstecken wiederzuerkennen. */
const bekannt = new WeakMap<IBildschirm, string>();
const kennung = (b: IBildschirm | null): string => {
  if (!b) {
    return '';
  }
  // Ein abgezogener Bildschirm verliert seine Angaben, deshalb zählt, was er beim ersten Mal war.
  bekannt.has(b) || bekannt.set(b, `${b.label}|${b.width}x${b.height}`);
  return bekannt.get(b)!;
};
export const hier = (): IBildschirm | null => details?.currentScreen ?? null;
export const finden = (b: IBildschirm | null): IBildschirm | null =>
  (b && (details?.screens.find(x => x === b) ?? details?.screens.find(x => kennung(x) === kennung(b)))) || null;

/** Meldet sich, wenn ein Bildschirm dazukommt oder wegfällt. */
export function beiAenderung(tun: () => void): () => void {
  const quellen: EventTarget[] = details ? [details] : [];
  quellen.forEach(q => q.addEventListener('screenschange', tun));
  return () => quellen.forEach(q => q.removeEventListener('screenschange', tun));
}

function vorschlag(d: IDetails): IWahl {
  const alt = JSON.parse(localStorage.getItem(WAHL) ?? '{}') as { publikum?: string; referent?: string };
  const suche = (k?: string) => d.screens.find(b => kennung(b) === k) ?? null;
  let publikum = suche(alt.publikum);
  let referent = d.screens.find(b => kennung(b) === alt.referent && b !== publikum) ?? null;
  if (!publikum || !referent) {
    referent = d.currentScreen;
    const andere = d.screens.filter(b => b !== referent);
    publikum = andere.find(b => !b.isInternal && !b.isPrimary) ?? andere[0] ?? null;
  }
  return { publikum, referent };
}

class Auswahl extends Widget implements Dialog.IBodyWidget<IWahl> {
  private wahl: IWahl = { publikum: null, referent: null };
  private ende: () => void = () => undefined;
  private lage: 'fragt' | 'verboten' | 'spaeter' | 'da' = 'fragt';

  constructor(private jetzt: IWahl | null) {
    super();
    this.addClass('binf-bildschirme');
    this.node.setAttribute('aria-live', 'polite');
    anzeige.addEventListener('change', this.suchen);
    void this.suchen();
  }
  dispose(): void {
    anzeige.removeEventListener('change', this.suchen);
    this.ende();
    super.dispose();
  }
  getValue(): IWahl {
    return this.wahl;
  }

  private suchen = async () => {
    // Ein einzelner Bildschirm ist auch ohne Erlaubnis zu erkennen.
    if (anzeige.isExtended || details) {
      try {
        if (!details) {
          this.lage = 'fragt';
          this.malen();
        }
        details = await fenster.getScreenDetails!();
        this.lage = 'da';
        this.ende();
        this.ende = beiAenderung(() => this.vorschlagen());
      } catch {
        const erlaubt = await navigator.permissions.query({ name: 'window-management' as PermissionName }).catch(() => null);
        this.lage = erlaubt?.state === 'denied' ? 'verboten' : 'spaeter';
      }
    } else {
      this.lage = 'da';
    }
    if (!this.isDisposed) {
      this.vorschlagen();
    }
  };

  private vorschlagen(): void {
    if (details && details.screens.length > 1) {
      const publikum = finden(this.jetzt?.publikum ?? null);
      const referent = finden(this.jetzt?.referent ?? null);
      this.wahl = publikum && referent && publikum !== referent ? { publikum, referent } : vorschlag(details);
    } else {
      this.wahl = { publikum: null, referent: null };
    }
    this.malen();
  }

  /** Jeder Bildschirm hat eine Aufgabe. Wer den des anderen nimmt, tauscht. */
  private setzen(rolle: keyof IWahl, b: IBildschirm): void {
    const andere = rolle === 'publikum' ? 'referent' : 'publikum';
    if (this.wahl[andere] === b) {
      this.wahl[andere] = this.wahl[rolle];
    }
    this.wahl[rolle] = b;
    this.malen();
  }

  private malen(): void {
    const { publikum, referent } = this.wahl;
    if (this.lage === 'fragt') {
      this.node.replaceChildren(el('p', '', 'Dein Browser fragt, ob die BINF Bench deine Bildschirme sehen darf. Klick dort auf „Zulassen“.'));
      return;
    }
    if (this.lage !== 'da') {
      this.node.replaceChildren(
        el('p', '', this.lage === 'verboten'
          ? 'Der Browser darf deine Bildschirme nicht zeigen. Klick links neben der Adresse auf das Symbol und erlaube „Fensterverwaltung“. Oder starte so und zieh das Fenster für die Studierenden selbst auf den Beamer.'
          : 'Damit du die Bildschirme auswählen kannst, braucht dein Browser einmal deine Erlaubnis.'),
        knopf('Bildschirme suchen', () => this.suchen()));
      return;
    }
    const alle = details?.screens ?? [];
    if (alle.length < 2) {
      this.node.replaceChildren(
        el('p', '', el('strong', '', 'Dein Computer meldet nur einen Bildschirm.')),
        el('p', '', 'Schließ den Beamer an und stell die Anzeige auf „Erweitern“. Er erscheint dann von selbst hier.'),
        el('ul', '', el('li', '', 'Windows: Windows-Taste und P, dann „Erweitern“'), el('li', '', 'Mac: Systemeinstellungen, Displays, bei „Verwenden als“ nicht „Synchronisieren“')),
        el('p', '', 'Du kannst auch so starten und beide Ansichten auf diesem Bildschirm ausprobieren.'));
      return;
    }

    const links = Math.min(...alle.map(b => b.left));
    const oben = Math.min(...alle.map(b => b.top));
    const breite = Math.max(...alle.map(b => b.left + b.width)) - links;
    const hoehe = Math.max(...alle.map(b => b.top + b.height)) - oben;
    const skizze = el('div', 'binf-bildschirme-skizze');
    skizze.style.aspectRatio = `${breite} / ${hoehe}`;
    skizze.style.width = `min(100%, ${Math.round((280 * breite) / hoehe)}px)`;
    const name = (b: IBildschirm) => `${alle.indexOf(b) + 1}. ${b.label || (b.isInternal ? 'Eingebaut' : 'Bildschirm')}`;
    for (const b of alle) {
      const rolle = b === publikum ? 'Studierende' : b === referent ? 'Du' : '';
      const k = knopf('', () => this.setzen('publikum', b), '', 'Diesen Bildschirm den Studierenden zeigen');
      k.append(el('strong', '', rolle || 'frei'), el('span', '', name(b)), ...(b === details!.currentScreen ? [el('small', '', 'hier bist du gerade')] : []));
      k.dataset.rolle = b === publikum ? 'publikum' : b === referent ? 'referent' : '';
      Object.assign(k.style, {
        left: `${((b.left - links) / breite) * 100}%`, top: `${((b.top - oben) / hoehe) * 100}%`,
        width: `${(b.width / breite) * 100}%`, height: `${(b.height / hoehe) * 100}%`
      });
      skizze.append(k);
    }
    const zeile = (text: string, rolle: keyof IWahl) => {
      const gruppe = el('div', 'binf-lektion-leiste', ...alle.map(b => {
        const k = knopf(name(b), () => this.setzen(rolle, b));
        k.setAttribute('aria-pressed', String(this.wahl[rolle] === b));
        k.dataset.rolle = rolle;
        return k;
      }));
      gruppe.setAttribute('role', 'group');
      gruppe.setAttribute('aria-label', text);
      return el('div', 'binf-bildschirme-zeile', el('span', '', text), gruppe);
    };
    const { activeElement } = document;
    const stelle = [...this.node.querySelectorAll('button')].indexOf(activeElement as HTMLButtonElement);
    this.node.replaceChildren(skizze, zeile('Die Studierenden sehen die Lektion auf', 'publikum'), zeile('Du siehst Notizen und Ablauf auf', 'referent'),
      ...(referent !== details!.currentScreen ? [el('p', '', 'Die BINF Bench zieht dafür als Vollbild auf den anderen Bildschirm um.')] : []));
    if (stelle >= 0) {
      this.node.querySelectorAll('button')[stelle]?.focus();
    }
  }
}

/** Fragt, wer auf welchem Bildschirm was sieht. null heißt abgebrochen. */
export async function waehlen(jetzt: IWahl | null = null): Promise<IWahl | null> {
  const dialog = new Dialog<IWahl>({
    title: 'Wer sieht was?',
    body: new Auswahl(jetzt),
    buttons: [Dialog.cancelButton({ label: 'Abbrechen' }), Dialog.okButton({ label: jetzt ? 'Übernehmen' : 'Vorführung starten' })],
    defaultButton: 1
  });
  dialog.addClass('binf-bildschirme-dialog');
  const { button, value } = await dialog.launch();
  if (!button.accept || !value) {
    return null;
  }
  if (value.publikum && value.referent) {
    localStorage.setItem(WAHL, JSON.stringify({ publikum: kennung(value.publikum), referent: kennung(value.referent) }));
  }
  return value;
}
