/**
 * Ein IFC-Modell neben dem Schritt einer Lektion. Gezeichnet wird es von der IFC-Modell-Umgebung, eingebettet in einem
 * Rahmen, der über alle Schritte stehen bleibt. Die Nachrichten beschreibt docs/entwickeln.md, „Das Modell in eine andere
 * Seite einbetten“.
 */
import { PathExt } from '@jupyterlab/coreutils';
import type { INotebookContent } from '@jupyterlab/nbformat';
import type { Contents } from '@jupyterlab/services';

import { istDozent } from './dozent.ts';
import { einstellen, Fenster } from './fenster.ts';
import { dateienVon, type IAnsicht, type ILektion } from './format.ts';

/** Gepackte Modelle und Fotosätze im Notebook zum Weitergeben: Name und Inhalt */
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
    throw new Error(`Die Datei „${name}“ fehlt. Sie gehört in denselben Ordner wie die Lektion.`);
  }
  return new Blob([m.format === 'base64' ? Uint8Array.from(atob(m.content), z => z.charCodeAt(0)) : m.content]);
};

/** Studierende bekommen nur ein Notebook, also stecken die Modelle darin. */
export async function modelleBeilegen(notebook: INotebookContent, lektion: ILektion, contents: Contents.IManager, ordner: string): Promise<INotebookContent> {
  const namen = [...new Set(lektion.schritte.flatMap(dateienVon))];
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
    throw new Error(`Modelle und Fotosätze sind zusammen zu groß zum Weitergeben: gepackt ${Math.ceil(summe / 1e6)} MB, höchstens 8 MB gehen. Nimm kleinere Dateien.`);
  }
  return { ...notebook, metadata: { ...notebook.metadata, [MODELLE]: dabei as any } };
}

/** Welche Dateien mit dieser Endung im Ordner liegen */
export const dateienIn = async (contents: Contents.IManager, ordner: string, endung: RegExp): Promise<string[]> =>
  ((await contents.get(ordner, { content: true })).content as Contents.IModel[]).filter(d => d.type !== 'directory' && endung.test(d.name)).map(d => d.name).sort();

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

export class Modellfenster extends Fenster {
  auswahl: IBauteil[] = [];
  private geladen = '';
  private lauf = 0;

  constructor(private holen: (name: string) => Promise<Blob>, knoepfe: HTMLElement[]) {
    super('IFC-Modell', 'ifc/index.html', 'binfIfc', knoepfe);
    this.melden('Das Modell wird geladen …');
  }
  protected ereignis(art: string, daten: any): void {
    if (art === 'auswahl') {
      this.auswahl = daten.auswahl;
      this.geaendert?.();
    }
    super.ereignis(art, daten);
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

  /** Das Bild für den Beamer. Gezeichnet wird nur, wenn sich etwas ändert, deshalb einmal anstoßen. */
  private bildstrom: MediaStream | null = null;
  strom(): MediaStream | null {
    const bild = this.verbindung.rahmen.contentDocument?.querySelector<HTMLCanvasElement>('canvas.modellbild');
    if (!this.bildstrom && bild && this.geladen) {
      this.bildstrom = bild.captureStream();
    }
    return this.bildstrom;
  }
  /** Was als Text über dem Bild liegt und deshalb im Strom fehlt: Legende und Maßzahl, deren Ort als Anteil von Breite und Höhe */
  beiwerk(): { titel: string; legende: [farbe: string, name: string][]; mass: { text: string; x: number; y: number } | null } {
    const d = this.verbindung.rahmen.contentDocument;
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

/** Lehrende stellen die Ansicht eines Schritts ein oder wählen die gesuchten Bauteile. */
export function modellEinstellen(holen: (name: string) => Promise<Blob>, wunsch: IModellwunsch, suchen: boolean): Promise<{ ansicht: IAnsicht; auswahl: string[] } | null> {
  let fenster: Modellfenster;
  const bauen = (knoepfe: HTMLElement[]) => {
    fenster = new Modellfenster(holen, knoepfe);
    void fenster.zeigen({ ...wunsch, werkzeuge: Object.keys(WERKZEUGE) });
    return fenster;
  };
  const lesen = async () => ({ ansicht: (await fenster.tun('ansichtLesen')).ansicht as IAnsicht, auswahl: fenster.auswahl.map(a => a.guid) });
  return einstellen(bauen, 'Dreh, schneide und färbe das Modell so, wie es im Schritt zu sehen sein soll.', suchen ? 'Auswahl als Lösung übernehmen' : 'Ansicht übernehmen', lesen, suchen ? () => {
    const n = fenster.auswahl.length;
    return { hinweis: n ? `${n} gewählt` : 'Klick die gesuchten Bauteile an, mehrere mit Strg oder ⌘.', gut: !!n };
  } : undefined);
}
