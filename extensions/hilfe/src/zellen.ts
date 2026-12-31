import type { JupyterFrontEnd } from '@jupyterlab/application';
import { CodeCell } from '@jupyterlab/cells';
import type { INotebookTracker, NotebookPanel } from '@jupyterlab/notebook';

import { el, knopf } from './bau';
import { erklaeren, stelle } from './fehlertexte';
import { beiWechsel, istAn } from './schalter';

interface IFund {
  art: string;
  meldung: string;
  verlauf: string;
}
const KASTEN = 'binf-erklaerung';
/** So beginnt der Satz, wenn pip in der BINF Bench ein Paket nicht findet (pakete/binf/src/binf/paket.py). */
const PIP = /lässt sich hier nicht installieren\. (Entweder|Ein Paket|Es)/;

function fund(zelle: CodeCell): IFund | 'pip' | null {
  const { outputs } = zelle.model;
  for (let i = outputs.length - 1; i >= 0; i--) {
    const o = outputs.get(i).toJSON() as any;
    if (o.output_type === 'error') {
      // Der Kernel meldet die Art als „<class 'NameError'>“ oder mit dem Namen des Moduls davor.
      return { art: String(o.ename ?? '').replace(/^<class '|'>$/g, '').split('.').at(-1)!, meldung: o.evalue ?? '', verlauf: (o.traceback ?? []).join('\n') };
    }
    if (o.output_type === 'stream' && PIP.test([o.text].flat().join(''))) {
      return 'pip';
    }
  }
  return null;
}

/** Zeigt unter einer Fehlermeldung, was sie bedeutet, und auf Wunsch Tipps, einen nach dem anderen. */
export function fehlerErklaeren(app: JupyterFrontEnd, notebooks: INotebookTracker, hilfe: (thema: string, meldung: string) => void): void {
  const { commands } = app;

  const springen = (panel: NotebookPanel, lauf: number, zeile: number) => {
    const index = panel.content.widgets.findIndex(z => z instanceof CodeCell && z.model.executionCount === lauf);
    if (index < 0) {
      return;
    }
    panel.content.activeCellIndex = index;
    panel.content.mode = 'edit';
    void panel.content.scrollToItem(index, 'smart').then(() => {
      const editor = panel.content.widgets[index].editor;
      editor?.setCursorPosition({ line: Math.min(zeile, editor.lineCount) - 1, column: 0 });
      editor?.focus();
    });
  };

  const kasten = (panel: NotebookPanel, zelle: CodeCell, f: IFund | 'pip'): HTMLElement => {
    const box = el('div', KASTEN);
    box.setAttribute('role', 'note');
    const leiste = el('div', 'binf-erklaerung-knoepfe');
    if (f === 'pip') {
      box.append(el('p', '', 'Das Paket ist nicht installiert.'), leiste);
      leiste.append(knopf('Fehlersuche starten', () => hilfe('pakete', '')));
      return box;
    }
    const { heisst, tipps, thema } = erklaeren(f.art, f.meldung);
    const ort = stelle(f.verlauf);
    box.append(el('p', '', '', el('strong', '', 'Was heißt das? '), heisst));
    if (ort) {
      const hier = ort.lauf === zelle.model.executionCount;
      box.append(el('p', '', `${ort.tief ? 'Der Fehler zeigt sich in einer Bibliothek. Ausgelöst hat ihn' : 'Aufgefallen ist es in'} Zeile ${ort.zeile}${hier ? '' : ` der Zelle [${ort.lauf}]`}. Die Ursache kann auch weiter oben liegen.`));
      leiste.append(knopf(`Zu Zeile ${ort.zeile}`, () => springen(panel, ort.lauf, ort.zeile)));
    }
    const liste = el('ol');
    liste.setAttribute('aria-live', 'polite');
    box.append(liste, leiste);
    if (tipps.length) {
      const tipp = knopf('Tipp zeigen', () => {
        liste.append(el('li', '', tipps[liste.childElementCount]));
        tipp.textContent = 'Noch ein Tipp';
        tipp.hidden = liste.childElementCount >= tipps.length;
      });
      leiste.append(tipp);
    }
    if (thema) {
      leiste.append(knopf('Fehlersuche starten', () => hilfe(thema, `${f.art}: ${f.meldung}`)));
    }
    if (tipps.length && commands.hasCommand('binfbench-ki:fragen')) {
      leiste.append(knopf('KI fragen', () => {
        const index = panel.content.widgets.indexOf(zelle);
        panel.content.activeCellIndex = index;
        const offen = document.getElementById('binf-ki-leiste')?.offsetParent;
        return offen ? undefined : commands.execute('binfbench-ki:fragen');
      }));
    }
    return box;
  };

  const auffrischen = (panel: NotebookPanel) => {
    for (const zelle of panel.content.widgets) {
      if (!(zelle instanceof CodeCell) || !zelle.isAttached || !zelle.outputArea) {
        continue;
      }
      const f = istAn() ? fund(zelle) : null;
      const kennung = f === null ? '' : JSON.stringify([f, zelle.model.executionCount]);
      const alt = zelle.outputArea.node.querySelector<HTMLElement>(`:scope > .${KASTEN}`);
      if ((alt?.dataset.kennung ?? '') === kennung) {
        continue;
      }
      alt?.remove();
      if (f) {
        const neu = kasten(panel, zelle, f);
        neu.dataset.kennung = kennung;
        zelle.outputArea.node.append(neu);
      }
    }
  };

  const beobachten = (panel: NotebookPanel) => {
    let geplant = 0;
    const bald = () => {
      clearTimeout(geplant);
      geplant = window.setTimeout(() => panel.isDisposed || auffrischen(panel), 120);
    };
    panel.content.modelContentChanged.connect(bald);
    // Zellen außerhalb des Bildes baut JupyterLab erst beim Hinsehen auf.
    panel.content.node.addEventListener('scroll', bald, { capture: true, passive: true });
    void panel.revealed.then(bald);
    panel.disposed.connect(() => clearTimeout(geplant));
  };
  notebooks.forEach(beobachten);
  beiWechsel(() => notebooks.forEach(auffrischen));
  notebooks.widgetAdded.connect((_, panel) => beobachten(panel));
}
