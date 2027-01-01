/**
 * Material einer Live-Runde: Die Lehrperson verteilt das Notebook ohne Lösungen und Notizen, dazu auf Wunsch Dateien aus
 * demselben Ordner. Wer beitritt, bekommt es in den Ordner „Live-Material“. Ausgeführt wird dabei nichts.
 */
import { Dialog } from '@jupyterlab/apputils';
import { PathExt } from '@jupyterlab/coreutils';
import type { INotebookContent } from '@jupyterlab/nbformat';
import type { Contents } from '@jupyterlab/services';
import { Widget } from '@lumino/widgets';

import { el } from './bau.ts';
import { type IArbeit, leeresSkript, lesen, MERKMAL, notebookAus, quelltext, textAus, zusammenbauen } from './format.ts';
import { MODELLE, modelleBeilegen } from './modell.ts';
import { DATENBANK, quelleZu } from './sql.ts';

/** Mehr nimmt der Dienst je Runde nicht an */
const GRENZE = 5e6;
const ORDNER = 'Live-Material';
const MERKER = 'binfbench-live-material';

interface IDatei {
  name: string;
  art: 'notebook' | 'text' | 'base64';
  inhalt: any;
}
export interface IPaket {
  titel: string;
  dateien: IDatei[];
}

// ---- Lehrende ---------------------------------------------------------------------------------

/** Was beim Vorführen entsteht oder Lösungen enthält, geht nie mit. */
const NIE = /\.lektion$|_(vorfuehrung|meine_lektion|mitschrift)(_bis_[^/]*)?\.ipynb$|_arbeit\.db$|_auswertung_[\d-]+(_\d+)?\.md$|^\./;
const stammVon = (pfad: string) => pfad.replace(/_(vorfuehrung|meine_lektion)(_bis_[^/]*)?\.ipynb$/, '');

/** Das Notebook zum Verteilen, frisch aus der Lektion gebaut. So kann aus der laufenden Vorführung nichts hineingeraten. */
export async function skriptZu(contents: Contents.IManager, pfad: string): Promise<{ name: string; skript: INotebookContent }> {
  const stamm = stammVon(pfad);
  const lektion = lesen(textAus(await contents.get(`${stamm}.lektion`, { content: true, type: 'file', format: 'text' })));
  const quelle = await quelleZu(contents, PathExt.dirname(pfad), lektion);
  let n = 0;
  const skript = await modelleBeilegen(leeresSkript(zusammenbauen(lektion, quelle, () => `zelle-${++n}`)), lektion, contents, PathExt.dirname(pfad));
  return { name: `${PathExt.basename(stamm)}.ipynb`, skript };
}

/** Dateien neben der Lektion, die man mitgeben kann. Vorgeschlagen ist, was der Code beim Namen nennt. */
export async function daneben(contents: Contents.IManager, pfad: string, skript: INotebookContent): Promise<{ name: string; gross: number; gebraucht: boolean }[]> {
  const ordner = await contents.get(PathExt.dirname(pfad), { content: true });
  const meta = skript.metadata as any as { [MERKMAL]: IArbeit; [DATENBANK]?: { datenbank: string }; [MODELLE]?: object };
  // Datenbank und Modelle einer Lektion stecken schon im Notebook.
  const original = new Set([`${PathExt.basename(stammVon(pfad))}.ipynb`, meta[MERKMAL].quelle, meta[DATENBANK]?.datenbank, ...Object.keys(meta[MODELLE] ?? {})]);
  const code = skript.cells.map(z => quelltext(z as any)).join('\n');
  return (ordner.content as Contents.IModel[]).filter(d => d.type !== 'directory' && !NIE.test(d.name) && !original.has(d.name))
    .map(d => ({ name: d.name, gross: d.size ?? 0, gebraucht: !d.name.endsWith('.ipynb') && code.includes(d.name) }));
}

/** Packt alles zusammen. Ist es zu groß, sagt der Fehler, was zu tun ist. */
export async function packen(contents: Contents.IManager, pfad: string, name: string, skript: INotebookContent, namen: string[]): Promise<string> {
  const dateien: IDatei[] = [{ name, art: 'notebook', inhalt: skript }];
  for (const n of namen) {
    const m = await contents.get(PathExt.join(PathExt.dirname(pfad), n), { content: true });
    dateien.push(n.endsWith('.ipynb') ? { name: n, art: 'notebook', inhalt: notebookAus(m) } : { name: n, art: m.format === 'base64' ? 'base64' : 'text', inhalt: m.content });
  }
  const text = JSON.stringify({ titel: (skript.metadata as any as { [MERKMAL]: IArbeit })[MERKMAL].titel, dateien } satisfies IPaket);
  if (new Blob([text]).size > GRENZE) {
    throw new Error('Zusammen sind die Dateien zu groß, höchstens 5 MB gehen mit. Lass große Dateien weg.');
  }
  return text;
}

class Liste extends Widget implements Dialog.IBodyWidget<string[] | null> {
  private haken: [string, HTMLInputElement][] = [];
  constructor(name: string, dateien: { name: string; gross: number }[], gewaehlt: string[] | null) {
    super();
    this.addClass('binf-live-material');
    const zeile = (text: string, an: boolean, hinweis = '') => {
      const feld = el('input');
      feld.type = 'checkbox';
      feld.checked = an;
      this.haken.push([text, feld]);
      return el('label', '', feld, el('span', '', text), ...(hinweis ? [el('small', '', hinweis)] : []));
    };
    this.node.append(el('p', '', 'Das bekommt jeder, der beitritt, auch wer später kommt.'), zeile(name, !!gewaehlt, 'ohne Lösungen und Notizen'),
      ...dateien.map(d => zeile(d.name, !!gewaehlt?.includes(d.name), `${Math.max(1, Math.round(d.gross / 1000))} kB`)),
      el('small', '', 'Andere Notebooks gehen so mit, wie sie sind. Lektionen und dein Original bleiben hier.'));
    // Ohne das Notebook gibt es auch nichts dazu.
    const [[, erstes], ...rest] = this.haken;
    const koppeln = () => rest.forEach(([, f]) => (f.disabled = !erstes.checked));
    erstes.addEventListener('change', koppeln);
    koppeln();
  }
  getValue(): string[] | null {
    const [[, erstes], ...rest] = this.haken;
    return erstes.checked ? rest.filter(([, f]) => f.checked).map(([n]) => n) : null;
  }
}
/** null: nichts verteilen. undefined: abgebrochen. */
export async function auswaehlen(name: string, dateien: { name: string; gross: number }[], gewaehlt: string[] | null): Promise<string[] | null | undefined> {
  const { button, value } = await new Dialog({
    title: 'Was bekommen die Studierenden?', body: new Liste(name, dateien, gewaehlt),
    buttons: [Dialog.cancelButton({ label: 'Abbrechen' }), Dialog.okButton({ label: 'Übernehmen' })]
  }).launch();
  return button.accept ? value : undefined;
}

// ---- Studierende --------------------------------------------------------------------------------

/** Was von außen kommt, wird nie Teil eines Pfads, der aus dem Ordner herausführt. */
const sauber = (name: unknown) => String(name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80);

export function paketLesen(text: string): IPaket {
  const p = JSON.parse(text);
  if (!Array.isArray(p?.dateien) || !p.dateien.length || p.dateien.length > 200) {
    throw new Error('Kein Material');
  }
  return {
    titel: sauber(p.titel) || 'Vorlesung',
    dateien: p.dateien.map((d: any): IDatei => {
      const name = String(d?.name);
      if (!['notebook', 'text', 'base64'].includes(d.art) || name.endsWith('.lektion')) {
        throw new Error('Unzulässige Datei im Material');
      }
      if (d.art !== 'notebook') {
        return { name: kurz(name), art: d.art, inhalt: String(d.inhalt) };
      }
      if (!Array.isArray(d.inhalt?.cells)) {
        throw new Error('Kein Notebook');
      }
      // Gespeicherte Ausgaben und die Angabe „vertrauenswürdig“ gelten nur für Notebooks aus diesem Browser.
      const cells = d.inhalt.cells.map((z: any) => ({ ...z, metadata: { ...z?.metadata, trusted: undefined } }));
      return { name: kurz(name), art: 'notebook', inhalt: JSON.parse(JSON.stringify({ ...d.inhalt, cells })) };
    })
  };
}
/** Lange Dateinamen kürzen, die Endung bleibt */
function kurz(name: string): string {
  const s = sauber(name.length > 80 ? name.slice(0, 60) + PathExt.extname(name).slice(0, 15) : name);
  return s || 'Datei';
}

async function pruefsumme({ art, inhalt }: IDatei): Promise<string> {
  // Bei Notebooks zählen nur die Zellen. Ausgaben und Metadaten ändern sich schon beim Öffnen.
  const text = art === 'notebook' ? JSON.stringify(inhalt.cells.map((z: any) => [z.cell_type, quelltext(z)])) : String(inhalt);
  const summe = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...summe.slice(0, 18)));
}
const mitZusatz = (pfad: string, zusatz: string) => `${pfad.slice(0, pfad.length - PathExt.extname(pfad).length)}_${zusatz}${PathExt.extname(pfad)}`;

/**
 * Legt das Material ab und sagt, wo das Notebook liegt. Woran jemand gearbeitet hat, bleibt unangetastet: Dann kommt eine
 * neue Fassung daneben. `offen` meldet, ob eine Datei gerade geöffnet ist.
 */
export async function ablegen(contents: Contents.IManager, paket: IPaket, offen: (pfad: string) => boolean): Promise<string> {
  const ordner = `${ORDNER}/${paket.titel}`;
  for (const pfad of [ORDNER, ordner]) {
    await contents.get(pfad, { content: false }).catch(() => contents.save(pfad, { type: 'directory', name: PathExt.basename(pfad), path: pfad }));
  }
  const da = new Set(((await contents.get(ordner, { content: true })).content as Contents.IModel[]).map(d => d.name));
  let merk: Record<string, { pfad: string; summe: string }> = {};
  try {
    merk = JSON.parse(localStorage.getItem(MERKER) ?? '{}');
  } catch {
    // Neu anfangen. Vorhandenes gilt dann als bearbeitet und bleibt.
  }
  const summeVon = async (name: string, art: IDatei['art']) => {
    const m = await contents.get(`${ordner}/${name}`, { content: true });
    return pruefsumme({ name, art: m.type === 'notebook' ? 'notebook' : art, inhalt: m.content });
  };
  let haupt = '';
  for (const d of paket.dateien) {
    const ziel = `${ordner}/${d.name}`;
    const neu = await pruefsumme(d);
    const alt = merk[ziel];
    let pfad = ziel;
    let schreiben = true;
    if (alt && da.has(PathExt.basename(alt.pfad)) && alt.summe === neu) {
      pfad = alt.pfad; // schon ausgeteilt, seitdem nichts Neues
      schreiben = false;
    } else if (da.has(d.name)) {
      const jetzt = await summeVon(d.name, d.art).catch(() => '');
      if (jetzt === neu) {
        schreiben = false;
      } else if (jetzt !== alt?.summe || alt.pfad !== ziel || offen(ziel)) {
        for (let i = 1; da.has(PathExt.basename(pfad)); i++) {
          pfad = mitZusatz(ziel, i === 1 ? 'neu' : `neu${i}`);
        }
      }
    }
    if (schreiben) {
      await contents.save(pfad, { type: d.art === 'notebook' ? 'notebook' : 'file', format: d.art === 'notebook' ? 'json' : d.art, name: PathExt.basename(pfad), path: pfad, content: d.inhalt });
      da.add(PathExt.basename(pfad));
    }
    merk[ziel] = { pfad, summe: neu };
    haupt ||= pfad;
  }
  localStorage.setItem(MERKER, JSON.stringify(merk));
  return haupt;
}
