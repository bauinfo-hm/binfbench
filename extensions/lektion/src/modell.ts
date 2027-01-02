/**
 * Ein IFC-Modell neben dem Schritt einer Lektion. Gezeichnet wird es von der IFC-Modell-Umgebung, eingebettet in einem
 * Rahmen, der über alle Schritte stehen bleibt. Die Nachrichten beschreibt docs/entwickeln.md, „Das Modell in eine andere
 * Seite einbetten“.
 */
import { PageConfig, PathExt, URLExt } from '@jupyterlab/coreutils';
import type { INotebookContent } from '@jupyterlab/nbformat';
import type { Contents } from '@jupyterlab/services';

import { el, knopf } from './bau.ts';
import { istDozent } from './dozent.ts';
import { type IAnsicht, type ILektion, modelleVon } from './format.ts';

/** Gepackte Modelle im Notebook zum Weitergeben: Name und Inhalt */
export const MODELLE = 'binf_modelle';
/** Zusammen gepackt. Das Notebook wird bei jedem Speichern ganz geschrieben. */
const GRENZE = 8e6;

export const WERKZEUGE: Record<string, string> = {
  waehlen: 'Bauteile wählen', eigenschaften: 'Eigenschaften lesen', uebersicht: 'Auf das ganze Modell zurück', schnitt: 'Schneiden', messen: 'Messen', farben: 'Einfärben', ausblenden: 'Ausblenden'
};

/** Gilt, wenn die Lektion nichts anderes festlegt */
export const VORGABE = ['waehlen', 'eigenschaften', 'uebersicht'];

export interface IBauteil {
  guid: string;
  name: string;
  klasse: string;
  modell: string;
}
export interface IModellwunsch {
  modelle: string[];
  ansicht?: IAnsicht;
  werkzeuge: string[];
}

const packen = async (b: Blob): Promise<string> => {
  const daten = new Uint8Array(await new Response(b.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let text = '';
  for (let i = 0; i < daten.length; i += 32768) {
    text += String.fromCharCode(...daten.subarray(i, i + 32768));
  }
  return btoa(text);
};
const auspacken = (text: string): Promise<Blob> =>
  new Response(new Blob([Uint8Array.from(atob(text), z => z.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).blob();

/** Die Modelle einer Lektion aus dem Notebook selbst oder aus dem Ordner daneben */
export const modellHolen = (contents: Contents.IManager, ordner: string, metadata: any) => async (name: string): Promise<Blob> => {
  const dabei = metadata?.[MODELLE]?.[name];
  if (typeof dabei === 'string') {
    return auspacken(dabei);
  }
  const m = await contents.get(PathExt.join(ordner, name), { content: true, type: 'file' }).catch(() => null);
  if (!m) {
    throw new Error(`Das Modell „${name}“ fehlt. Es gehört in denselben Ordner wie die Lektion.`);
  }
  return new Blob([m.format === 'base64' ? Uint8Array.from(atob(m.content), z => z.charCodeAt(0)) : m.content]);
};

/** Studierende bekommen nur ein Notebook, also stecken die Modelle darin. */
export async function modelleBeilegen(notebook: INotebookContent, lektion: ILektion, contents: Contents.IManager, ordner: string): Promise<INotebookContent> {
  const namen = [...new Set(lektion.schritte.flatMap(modelleVon))];
  if (!namen.length) {
    return notebook;
  }
  const holen = modellHolen(contents, ordner, null);
  const dabei: Record<string, string> = {};
  let summe = 0;
  for (const n of namen) {
    dabei[n] = await packen(await holen(n));
    summe += dabei[n].length;
  }
  if (summe > GRENZE) {
    throw new Error(`Die IFC-Modelle sind zusammen zu groß zum Weitergeben: gepackt ${Math.ceil(summe / 1e6)} MB, höchstens 8 MB gehen. Nimm ein kleineres Modell oder einen Ausschnitt.`);
  }
  return { ...notebook, metadata: { ...notebook.metadata, [MODELLE]: dabei as any } };
}

/** Welche Modelle im Ordner liegen */
export const modelleIn = async (contents: Contents.IManager, ordner: string): Promise<string[]> =>
  ((await contents.get(ordner, { content: true })).content as Contents.IModel[]).filter(d => d.type !== 'directory' && /\.ifc$/i.test(d.name)).map(d => d.name).sort();

/** Was an der Auswahl noch nicht stimmt. null heißt: Genau die gesuchten Bauteile sind gewählt. */
export function auswahlPruefen(gewaehlt: string[], gesucht: string[]): string | null {
  const richtig = gewaehlt.filter(g => gesucht.includes(g)).length;
  const falsch = gewaehlt.length - richtig;
  if (richtig === gesucht.length && !falsch) {
    return null;
  }
  if (!gewaehlt.length) {
    return 'Du hast noch nichts gewählt. Klick im Modell auf die passenden Bauteile.';
  }
  return [richtig ? `${richtig} von ${gesucht.length} gefunden.` : 'Das gesuchte Bauteil ist noch nicht dabei.', falsch ? `${falsch} ${falsch === 1 ? 'gehört' : 'gehören'} nicht dazu.` : ''].filter(Boolean).join(' ');
}

export class Modellfenster {
  readonly node = el('aside', 'binf-modell');
  auswahl: IBauteil[] = [];
  /** Wird gerufen, wenn sich die Auswahl oder die Größe ändert */
  geaendert: (() => void) | null = null;
  private rahmen = el('iframe');
  private meldung = el('p', 'binf-modell-meldung', 'Das Modell wird geladen …');
  private name = el('strong');
  private fehlt = el('span', 'binf-modell-fehlt');
  private offen = new Map<number, { gut: (x: any) => void; schlecht: (f: Error) => void }>();
  private nr = 0;
  private bereit: Promise<void>;
  private geladen = '';
  private lauf = 0;
  private design = new MutationObserver(() => void this.faerben());
  private hoeren: (e: MessageEvent) => void;

  constructor(private holen: (name: string) => Promise<Blob>, knoepfe: HTMLElement[]) {
    this.node.setAttribute('aria-label', 'IFC-Modell');
    this.rahmen.title = 'IFC-Modell';
    this.rahmen.src = URLExt.join(PageConfig.getBaseUrl(), 'ifc/index.html') + '?eingebettet';
    this.node.append(el('div', 'binf-modell-kopf', this.name, this.fehlt, el('span', 'binf-modell-rechts', ...knoepfe)), this.meldung, this.rahmen);
    for (const art of ['mousedown', 'keydown', 'dblclick', 'contextmenu'] as const) {
      this.node.addEventListener(art, e => e.stopPropagation()); // Gemeint ist nicht das Notebook.
    }
    let da: () => void, weg: (f: Error) => void;
    this.bereit = new Promise((gut, schlecht) => ([da, weg] = [gut, schlecht]));
    this.bereit.catch(() => undefined);
    const frist = window.setTimeout(() => weg(new Error('Das Modellfenster lädt nicht. Prüf deine Internetverbindung und lade die Seite neu.')), 60_000);
    this.hoeren = e => {
      if (e.source !== this.rahmen.contentWindow || e.origin !== location.origin || e.data?.binfIfc !== 1) {
        return;
      }
      const { art, nr } = e.data;
      if (art === 'bereit' || art === 'ohne3d') {
        clearTimeout(frist);
        art === 'bereit' ? da() : weg(new Error('Dieser Browser kann kein 3D zeigen. Schalte in seinen Einstellungen die Grafikbeschleunigung ein oder nimm einen anderen.'));
      } else if (art === 'auswahl') {
        this.auswahl = e.data.auswahl;
        this.geaendert?.();
      } else if (art === 'geaendert') {
        this.geaendert?.();
      } else if (this.offen.has(nr)) {
        const { gut, schlecht } = this.offen.get(nr)!;
        this.offen.delete(nr);
        art === 'fehler' ? schlecht(new Error(e.data.text)) : gut(e.data.ergebnis);
      }
    };
    window.addEventListener('message', this.hoeren);
    this.design.observe(document.documentElement, { attributeFilter: ['data-design'] });
    void this.faerben();
  }

  weg(): void {
    window.removeEventListener('message', this.hoeren);
    this.design.disconnect();
    this.node.remove();
  }

  async tun(tun: string, dazu: object = {}): Promise<any> {
    await this.bereit;
    return new Promise((gut, schlecht) => {
      this.offen.set(++this.nr, { gut, schlecht });
      this.rahmen.contentWindow?.postMessage({ binfIfc: 1, nr: this.nr, tun, ...dazu }, location.origin);
    });
  }
  private faerben(): Promise<unknown> {
    return this.tun('design', { design: document.documentElement.dataset.design === 'dunkel' ? 'dunkel' : 'hell' }).catch(() => undefined);
  }

  /** Zeigt Modelle und Ansicht. Lehrende erfahren, wenn es Bauteile der Ansicht im Modell nicht mehr gibt. */
  async zeigen({ modelle, ansicht, werkzeuge }: IModellwunsch): Promise<void> {
    const lauf = ++this.lauf;
    this.name.textContent = modelle.join(', ');
    this.fehlt.textContent = '';
    this.auswahl = [];
    try {
      const neu = modelle.join('/');
      if (this.geladen !== neu) {
        this.melden('Das Modell wird geladen …');
        const dateien = await Promise.all(modelle.map(async name => ({ name, daten: await this.holen(name) })));
        if (lauf !== this.lauf) {
          return;
        }
        this.geladen = '';
        await this.tun('modelle', { modelle: dateien });
        this.geladen = neu;
      }
      if (lauf !== this.lauf) {
        return;
      }
      await this.tun('werkzeuge', { werkzeuge });
      const { fehlen } = await this.tun('ansicht', { ansicht: ansicht ?? { ifcAnsicht: 1 } });
      if (lauf === this.lauf) {
        this.auswahl = (ansicht?.auswahl ?? []).map(guid => ({ guid, name: '', klasse: '', modell: '' }));
        this.melden('');
        this.fehlt.textContent = fehlen && istDozent() ? `${fehlen} ${fehlen === 1 ? 'Bauteil fehlt' : 'Bauteile fehlen'} in diesem Modell` : '';
        this.geaendert?.();
      }
    } catch (fehler) {
      if (lauf === this.lauf) {
        this.melden((fehler as Error).message);
      }
    }
  }
  private melden(text: string): void {
    this.meldung.textContent = text;
    this.meldung.hidden = !text;
  }

  /** Das Bild für den Beamer. Gezeichnet wird nur, wenn sich etwas ändert, deshalb einmal anstoßen. */
  private bildstrom: MediaStream | null = null;
  strom(): MediaStream | null {
    const bild = this.rahmen.contentDocument?.querySelector<HTMLCanvasElement>('canvas.modellbild');
    if (!this.bildstrom && bild && this.geladen) {
      this.bildstrom = bild.captureStream();
    }
    return this.bildstrom;
  }
  /** Was als Text über dem Bild liegt und deshalb im Strom fehlt: Legende und Maßzahl, deren Ort als Anteil von Breite und Höhe */
  beiwerk(): { titel: string; legende: [farbe: string, name: string][]; mass: { text: string; x: number; y: number } | null } {
    const d = this.rahmen.contentDocument;
    const bild = d?.querySelector('canvas.modellbild')?.getBoundingClientRect();
    const zahl = d?.querySelector<HTMLElement>('.masszahl:not([hidden])');
    const ort = zahl?.getBoundingClientRect();
    return {
      titel: d?.querySelector('.legende > p')?.textContent ?? '',
      legende: [...(d?.querySelectorAll<HTMLElement>('.legende button') ?? [])].map(z => [z.querySelector('i')?.style.background ?? '', z.querySelector('span')?.textContent ?? '']),
      mass: bild && zahl && ort ? { text: zahl.textContent ?? '', x: (ort.left + ort.width / 2 - bild.left) / bild.width, y: (ort.top + ort.height / 2 - bild.top) / bild.height } : null
    };
  }
  anstossen(): void {
    void this.tun('neuZeichnen').catch(() => undefined);
  }
}

/** Großes Fenster, in dem Lehrende die Ansicht eines Schritts einstellen. null heißt: nichts ändern. */
export function einstellen(holen: (name: string) => Promise<Blob>, wunsch: IModellwunsch, suchen: boolean): Promise<{ ansicht: IAnsicht; auswahl: string[] } | null> {
  return new Promise(fertig => {
    const dialog = el('dialog', 'binf-modell-einstellen');
    const zu = (x: { ansicht: IAnsicht; auswahl: string[] } | null) => {
      fenster.weg();
      dialog.close();
      dialog.remove();
      fertig(x);
    };
    const hinweis = el('span', 'binf-modell-hinweis');
    const nehmen = knopf(suchen ? 'Auswahl als Lösung übernehmen' : 'Ansicht übernehmen', async () => {
      const { ansicht } = await fenster.tun('ansichtLesen');
      zu({ ansicht, auswahl: fenster.auswahl.map(a => a.guid) });
    }, 'binf-lektion-haupt');
    const fenster = new Modellfenster(holen, [hinweis, knopf('Abbrechen', () => zu(null)), nehmen]);
    const zeigen = () => {
      const n = fenster.auswahl.length;
      hinweis.textContent = suchen ? (n ? `${n} gewählt` : 'Klick die gesuchten Bauteile an, mehrere mit Strg oder ⌘.') : 'Dreh, schneide und färbe das Modell so, wie es im Schritt zu sehen sein soll.';
      nehmen.disabled = suchen && !n;
    };
    fenster.geaendert = zeigen;
    zeigen();
    dialog.addEventListener('cancel', e => {
      e.preventDefault();
      zu(null);
    });
    dialog.append(fenster.node);
    document.body.append(dialog);
    dialog.showModal();
    void fenster.zeigen({ ...wunsch, werkzeuge: Object.keys(WERKZEUGE) });
  });
}
