/**
 * Eine eigene Seite der BINF Bench in einem Rahmen neben dem Schritt: das IFC-Modell oder eine Anwendung aus „KI erleben“.
 * Beide sprechen dieselbe Form von Nachrichten, beschrieben in docs/entwickeln.md unter „… in eine andere Seite einbetten“.
 */
import { PageConfig, URLExt } from '@jupyterlab/coreutils';

import { el } from './bau.ts';

const KEIN3D = 'Dieser Browser kann kein 3D zeigen. Schalte in seinen Einstellungen die Grafikbeschleunigung ein oder nimm einen anderen.';

/** Aufträge an eine eingebettete Seite, auf jeden kommt genau eine Antwort. */
export class Verbindung {
  private offen = new Map<number, { gut: (x: any) => void; schlecht: (f: Error) => void }>();
  private nr = 0;
  private bereit: Promise<void>;
  private design = new MutationObserver(() => void this.faerben());
  private hoeren: (e: MessageEvent) => void;
  private post: (ziel: Window, nachricht: object, herkunft: string) => void;

  /** zeichen: woran beide Seiten ihre Nachrichten erkennen. `fenster` ist das, in dem der Rahmen steht. */
  constructor(readonly rahmen: HTMLIFrameElement, pfad: string, private zeichen: string, ereignis: (art: string, daten: any) => void, private fenster: Window = window) {
    // Die eingebettete Seite hört nur auf das Fenster direkt darum herum. Als Absender gilt das, aus dem die Funktion stammt.
    this.post = fenster === window ? (z, n, h) => z.postMessage(n, h) : new (fenster as any).Function('z', 'n', 'h', 'z.postMessage(n, h)');
    let da: () => void, weg: (f: Error) => void;
    this.bereit = new Promise((gut, schlecht) => ([da, weg] = [gut, schlecht]));
    this.bereit.catch(() => undefined);
    const frist = window.setTimeout(() => weg(new Error('Das Fenster lädt nicht. Prüf deine Internetverbindung und lade die Seite neu.')), 60_000);
    this.hoeren = e => {
      if (e.source !== rahmen.contentWindow || e.origin !== location.origin || e.data?.[zeichen] !== 1) {
        return;
      }
      const { art, nr } = e.data;
      if (art === 'bereit' || art === 'ohne3d') {
        clearTimeout(frist);
        art === 'bereit' ? da() : weg(new Error(KEIN3D));
      } else if (this.offen.has(nr)) {
        const { gut, schlecht } = this.offen.get(nr)!;
        this.offen.delete(nr);
        art === 'fehler' ? schlecht(new Error(e.data.text)) : gut(e.data.ergebnis);
      } else {
        ereignis(art, e.data);
      }
    };
    fenster.addEventListener('message', this.hoeren);
    rahmen.src = new URL(`${URLExt.join(PageConfig.getBaseUrl(), pfad)}?eingebettet`, location.href).href;
    this.design.observe(document.documentElement, { attributeFilter: ['data-design'] });
    void this.faerben();
  }

  weg(): void {
    this.fenster.removeEventListener('message', this.hoeren);
    this.design.disconnect();
  }
  async tun(tun: string, dazu: object = {}): Promise<any> {
    await this.bereit;
    return new Promise((gut, schlecht) => {
      this.offen.set(++this.nr, { gut, schlecht });
      this.post(this.rahmen.contentWindow!, { [this.zeichen]: 1, nr: this.nr, tun, ...dazu }, location.origin);
    });
  }
  private faerben(): Promise<unknown> {
    return this.tun('design', { design: document.documentElement.dataset.design === 'dunkel' ? 'dunkel' : 'hell' }).catch(() => undefined);
  }
}

/** Rahmen mit Kopfzeile und Meldung, steht rechts im Notebook oder im Dialog zum Einstellen. */
export abstract class Fenster {
  readonly node = el('aside', 'binf-modell');
  /** Wird gerufen, wenn sich im Fenster etwas ändert */
  geaendert: (() => void) | null = null;
  protected verbindung: Verbindung;
  protected name = el('strong');
  protected fehlt = el('span', 'binf-modell-fehlt');
  private meldung = el('p', 'binf-modell-meldung');

  constructor(titel: string, pfad: string, zeichen: string, knoepfe: HTMLElement[]) {
    const rahmen = el('iframe');
    this.node.setAttribute('aria-label', titel);
    rahmen.title = titel;
    this.node.append(el('div', 'binf-modell-kopf', this.name, this.fehlt, el('span', 'binf-modell-rechts', ...knoepfe)), this.meldung, rahmen);
    for (const art of ['mousedown', 'keydown', 'dblclick', 'contextmenu'] as const) {
      this.node.addEventListener(art, e => e.stopPropagation()); // Gemeint ist nicht das Notebook.
    }
    this.verbindung = new Verbindung(rahmen, pfad, zeichen, (art, daten) => this.ereignis(art, daten));
  }
  protected ereignis(art: string, _daten: any): void {
    if (art === 'geaendert') {
      this.geaendert?.();
    }
  }
  protected melden(text: string): void {
    this.meldung.textContent = text;
    this.meldung.hidden = !text;
  }
  tun(tun: string, dazu: object = {}): Promise<any> {
    return this.verbindung.tun(tun, dazu);
  }
  weg(): void {
    this.verbindung.weg();
    this.node.remove();
  }
}

/** Großes Fenster, in dem Lehrende etwas einstellen. null heißt: nichts ändern. */
export function einstellen<T>(bauen: (knoepfe: HTMLElement[]) => Fenster, text: string, knopf: string, lesen: (f: Fenster) => Promise<T>, pruefen?: () => { hinweis: string; gut: boolean }): Promise<T | null> {
  return new Promise(fertig => {
    const dialog = el('dialog', 'binf-modell-einstellen');
    const hinweis = el('span', 'binf-modell-hinweis', text), ab = el('button', '', 'Abbrechen'), nehmen = el('button', 'binf-lektion-haupt', knopf);
    const fenster = bauen([hinweis, ab, nehmen]);
    const zu = (x: T | null) => {
      fenster.weg();
      dialog.close();
      dialog.remove();
      fertig(x);
    };
    const zeigen = () => {
      const p = pruefen?.();
      hinweis.textContent = p?.hinweis ?? text;
      nehmen.disabled = p?.gut === false;
    };
    ab.addEventListener('click', () => zu(null));
    nehmen.addEventListener('click', () => void lesen(fenster).then(zu, fehler => (hinweis.textContent = (fehler as Error).message)));
    fenster.geaendert = zeigen;
    zeigen();
    dialog.addEventListener('cancel', e => {
      e.preventDefault();
      zu(null);
    });
    dialog.append(fenster.node);
    document.body.append(dialog);
    dialog.showModal();
  });
}
