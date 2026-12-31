import { CodeCell } from '@jupyterlab/cells';
import { NotebookActions, type NotebookPanel } from '@jupyterlab/notebook';

import { gemeinteZelle, IZelle, ohneFarben } from './text';

const MAX_AUSGABE = 1000;
const MAX_GESAMT = 24_000;

export function lesen(panel: NotebookPanel): IZelle[] {
  return panel.content.widgets.map(({ model }) => {
    const zelle = model.toJSON();
    const text = (wert: unknown) => (Array.isArray(wert) ? wert.join('') : String(wert ?? ''));
    let ausgabe = '';
    let fehler = '';
    for (const o of (zelle.outputs ?? []) as any[]) {
      if (o.output_type === 'error') {
        fehler = o.traceback?.length ? o.traceback.join('\n') : `${o.ename}: ${o.evalue}`;
      } else {
        ausgabe += (o.data?.['image/png'] ? '[Diagramm] ' : '') + text(o.text ?? o.data?.['text/plain']) + '\n';
      }
    }
    return {
      id: model.id,
      art: model.type === 'code' ? 'code' : 'text',
      inhalt: text(zelle.source),
      ausgabe: ohneFarben(ausgabe).trim(),
      fehler: ohneFarben(fehler).trim()
    };
  });
}

/** Wählt die Zelle aus, um die es vermutlich geht, damit alle dasselbe meinen. */
export function auswaehlen(panel: NotebookPanel): void {
  const ziel = gemeinteZelle(lesen(panel), panel.content.activeCellIndex);
  if (ziel >= 0) {
    zeigen(panel, ziel);
  }
}

function zeigen(panel: NotebookPanel, index: number): void {
  panel.content.activeCellIndex = index;
  void panel.content.scrollToItem(index, 'center');
}

/** Das Notebook als Text für die KI. Lange Notebooks werden vorne gekürzt. */
export function abschrift(panel: NotebookPanel): string {
  const kurz = (t: string) => (t.length > MAX_AUSGABE ? `[…]${t.slice(-MAX_AUSGABE)}` : t);
  const teile = lesen(panel).map((z, i) =>
    [
      `### Zelle ${z.id} (${z.art === 'code' ? 'Code' : 'Text'}${i === panel.content.activeCellIndex ? ', ausgewählt' : ''})`,
      z.inhalt || '(leer)',
      z.ausgabe && `Ausgabe:\n${kurz(z.ausgabe)}`,
      z.fehler && `Fehlermeldung:\n${kurz(z.fehler)}`
    ]
      .filter(Boolean)
      .join('\n')
  );
  const alles = teile.join('\n\n');
  return alles.length > MAX_GESAMT ? `[Anfang gekürzt]\n${alles.slice(-MAX_GESAMT)}` : alles;
}

const stelle = (panel: NotebookPanel, id: string): number => {
  const index = panel.content.widgets.findIndex(z => z.model.id === id);
  if (index < 0) {
    throw new Error(`Die Zelle ${id} gibt es nicht.`);
  }
  return index;
};

export function inhalt(panel: NotebookPanel, id: string): string {
  return panel.content.widgets[stelle(panel, id)].model.sharedModel.getSource();
}

export function anlegen(panel: NotebookPanel, art: string, quelle: string, nach?: string): string {
  const modell = panel.content.model!.sharedModel;
  const vorher = nach ? stelle(panel, nach) : panel.content.widgets.length - 1;
  // Eine leere Zelle an der Stelle wird gefüllt statt übersprungen.
  const leer = panel.content.widgets[vorher];
  const ersetzen = leer?.model.type === 'code' && art === 'code' && !leer.model.sharedModel.getSource().trim();
  if (ersetzen) {
    leer.model.sharedModel.setSource(quelle);
    zeigen(panel, vorher);
    return leer.model.id;
  }
  const zelle = modell.insertCell(vorher + 1, {
    cell_type: art === 'code' ? 'code' : 'markdown',
    source: quelle,
    metadata: art === 'code' ? { trusted: true } : {}
  });
  const neu = panel.content.widgets[vorher + 1];
  if (art !== 'code') {
    (neu as unknown as { rendered: boolean }).rendered = true;
  }
  zeigen(panel, vorher + 1);
  return zelle.getId();
}

export function aendern(panel: NotebookPanel, id: string, quelle: string): void {
  const index = stelle(panel, id);
  panel.content.widgets[index].model.sharedModel.setSource(quelle);
  zeigen(panel, index);
}

export async function ausfuehren(panel: NotebookPanel, id: string): Promise<string> {
  const index = stelle(panel, id);
  const zelle = panel.content.widgets[index];
  if (!(zelle instanceof CodeCell)) {
    return 'Das ist eine Textzelle, da gibt es nichts auszuführen.';
  }
  zeigen(panel, index);
  // Derselbe Weg wie Umschalt+Enter, damit die Zelle wartet, bis Python bereit ist.
  await NotebookActions.runCells(panel.content, [zelle], panel.sessionContext);
  const { ausgabe, fehler } = lesen(panel)[stelle(panel, id)];
  return fehler ? `Fehlermeldung:\n${fehler.slice(-2000)}` : ausgabe.slice(-2000) || 'Lief ohne Ausgabe durch.';
}
