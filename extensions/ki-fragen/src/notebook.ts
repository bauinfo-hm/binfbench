import { CodeCell } from '@jupyterlab/cells';
import { NotebookActions, type NotebookPanel } from '@jupyterlab/notebook';

import { IArbeit, text, werkzeug } from './arbeit';
import { gemeinteZelle, IZelle, ohneFarben, prompt } from './text';

const MAX_AUSGABE = 1000;
const MAX_GESAMT = 24_000;

/** Eine Zelle aus dem geöffneten Notebook oder aus der Datei */
export function zelleLesen(id: string, zelle: any): IZelle {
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
    id,
    art: zelle.cell_type === 'code' ? 'code' : 'text',
    inhalt: text(zelle.source),
    ausgabe: ohneFarben(ausgabe).trim(),
    fehler: ohneFarben(fehler).trim()
  };
}

const lesen = (panel: NotebookPanel): IZelle[] => panel.content.widgets.map(({ model }) => zelleLesen(model.id, model.toJSON()));

/** Wählt die Zelle aus, um die es vermutlich geht, damit alle dasselbe meinen. */
function auswaehlen(panel: NotebookPanel): void {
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
function abschrift(panel: NotebookPanel): string {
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

function inhalt(panel: NotebookPanel, id: string): string {
  return panel.content.widgets[stelle(panel, id)].model.sharedModel.getSource();
}

function anlegen(panel: NotebookPanel, art: string, quelle: string, nach?: string): string {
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

function aendern(panel: NotebookPanel, id: string, quelle: string): void {
  const index = stelle(panel, id);
  panel.content.widgets[index].model.sharedModel.setSource(quelle);
  zeigen(panel, index);
}

async function ausfuehren(panel: NotebookPanel, id: string): Promise<string> {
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

const WERKZEUGE = [
  werkzeug(
    'zelle_anlegen',
    'Fügt eine neue Zelle ins Notebook ein und liefert ihre Kennung.',
    {
      art: { type: 'string', enum: ['code', 'text'] },
      inhalt: text('Python-Code oder Markdown'),
      nach: text('Kennung der Zelle, hinter der die neue stehen soll. Ohne Angabe kommt sie ans Ende.')
    },
    ['art', 'inhalt']
  ),
  werkzeug(
    'zelle_aendern',
    'Ersetzt den gesamten Inhalt einer vorhandenen Zelle. Die Studierenden müssen zustimmen.',
    { id: text('Kennung der Zelle'), inhalt: text('Der vollständige neue Inhalt') },
    ['id', 'inhalt']
  ),
  werkzeug(
    'zelle_ausfuehren',
    'Führt eine Codezelle aus und liefert Ausgabe oder Fehlermeldung. Die Studierenden müssen zustimmen.',
    { id: text('Kennung der Zelle') },
    ['id']
  )
];

export function notebookArbeit(panel: NotebookPanel): IArbeit {
  const name = panel.title.label;
  return {
    thema: 'python',
    name,
    get geschlossen() {
      return panel.isDisposed;
    },
    vorbereiten: () => auswaehlen(panel),
    abschrift: () => `# Das Notebook „${name}“ in diesem Moment\n\n${abschrift(panel)}`,
    zumKopieren: (modus, frage) => prompt(lesen(panel), panel.content.activeCellIndex, modus, frage),
    werkzeuge: WERKZEUGE,
    anwenden: async (werkzeug, a, anzeige) => {
      switch (werkzeug) {
        case 'zelle_anlegen': {
          const id = anlegen(panel, a.art, String(a.inhalt ?? ''), a.nach || undefined);
          anzeige.hinweis(a.art === 'code' ? 'Neue Codezelle eingefügt' : 'Neue Textzelle eingefügt');
          return `Angelegt mit der Kennung ${id}.`;
        }
        case 'zelle_aendern':
          inhalt(panel, a.id);
          if (!(await anzeige.erlauben('Darf ich diese Zelle so ändern?', String(a.inhalt), 'Ändern'))) {
            return 'Abgelehnt. Frag nach, was stattdessen passieren soll.';
          }
          aendern(panel, a.id, String(a.inhalt));
          return 'Geändert.';
        case 'zelle_ausfuehren':
          if (!(await anzeige.erlauben('Lies den Code kurz durch. Soll ich ihn ausführen?', inhalt(panel, a.id), 'Ausführen'))) {
            return 'Abgelehnt. Frag nach, was unklar ist.';
          }
          return ausfuehren(panel, a.id);
        default:
          return `Das Werkzeug ${werkzeug} gibt es nicht.`;
      }
    }
  };
}
