/** Unter jeder Zelle, die fahren kann, stehen zwei Knöpfe: „Im Parcours“ und „Auf dem Roboter“. */
import type { Cell, CodeCell } from '@jupyterlab/cells';
import type { NotebookPanel } from '@jupyterlab/notebook';
import { type PanelLayout, Widget } from '@lumino/widgets';

import { el, knopf } from './bau';
import type { Zustand } from './roboter';

interface ITun {
  stand: () => { zustand: Zustand; name: string };
  starten: (panel: NotebookPanel, zelle: CodeCell, wohin: 'parcours' | 'roboter') => Promise<void>;
  verbinden: () => void;
  stopp: () => void;
}

/** fahren(…) oder eine Funktion wie run(bot). Dieselbe Regel wie in pakete/raspbot/src/raspbot/wohin.py. */
const kannFahren = (code: string): boolean => /^(?!\s*(?:def|#))[^#\n]*\bfahren\(/m.test(code) || /^def\s+(?:run\(\s*\w+|\w+\(\s*bot)\s*(?:,[^)]*=[^)]*)?\)/m.test(code);

class Startleiste extends Widget {
  private virtuell = knopf('strecke', 'Im Parcours', () => this.los('parcours'), 'Führt die Zelle aus und lässt den virtuellen Rover fahren');
  private echt = knopf('roboter', 'Auf dem Roboter', () => this.klick());
  private hinweis = el('span', 'binf-s-hinweis');
  private laeuft = false;

  constructor(private panel: NotebookPanel, private zelle: CodeCell, private tun: ITun) {
    super();
    this.addClass('binf-startleiste');
    this.node.setAttribute('role', 'group');
    this.node.setAttribute('aria-label', 'Diese Zelle fahren lassen');
    this.node.append(this.virtuell, this.echt, this.hinweis);
    zelle.model.sharedModel.changed.connect(this.malen, this);
    this.malen();
  }

  dispose(): void {
    if (!this.isDisposed) {
      this.zelle.model?.sharedModel.changed.disconnect(this.malen, this);
      super.dispose();
    }
  }

  private async los(wohin: 'parcours' | 'roboter'): Promise<void> {
    if (this.laeuft) {
      return;
    }
    this.laeuft = true;
    this.malen();
    await this.tun.starten(this.panel, this.zelle, wohin).catch(() => undefined);
    this.laeuft = false;
    this.isDisposed || this.malen();
  }

  private klick(): void {
    const { zustand } = this.tun.stand();
    if (zustand === 'faehrt') {
      this.tun.stopp();
    } else if (zustand === 'bereit') {
      void this.los('roboter');
    } else {
      this.tun.verbinden();
    }
  }

  malen(): void {
    this.node.hidden = !kannFahren(this.zelle.model.sharedModel.getSource());
    const { zustand, name } = this.tun.stand();
    const da = zustand === 'bereit' || zustand === 'faehrt';
    this.virtuell.disabled = this.laeuft;
    this.echt.disabled = this.laeuft && zustand !== 'faehrt';
    this.echt.classList.toggle('binf-s-aus', !da);
    this.echt.classList.toggle('binf-s-stopp', zustand === 'faehrt');
    this.echt.querySelector('span')!.textContent = zustand === 'faehrt' ? 'Roboter stoppen' : 'Auf dem Roboter';
    this.echt.title = zustand === 'faehrt' ? 'Hält den Roboter sofort an' : da ? `Führt die Zelle aus und lässt ${name} wirklich fahren` : 'Dafür muss ein Roboter verbunden sein. Ein Klick öffnet das Verbinden.';
    this.hinweis.textContent = zustand === 'faehrt' ? `${name} fährt` : da ? `${name} ist verbunden` : 'Kein Roboter verbunden';
  }
}

export class Startleisten {
  private alle = new Map<Cell, Startleiste>();
  constructor(private tun: ITun) {}

  anbringen(panel: NotebookPanel): void {
    const ergaenzen = () => {
      for (const zelle of panel.isDisposed ? [] : panel.content.widgets) {
        if (zelle.model.type === 'code' && !this.alle.has(zelle)) {
          const leiste = new Startleiste(panel, zelle as CodeCell, this.tun);
          this.alle.set(zelle, leiste);
          zelle.disposed.connect(() => this.alle.delete(zelle));
          // Was nicht zu sehen ist, baut JupyterLab erst später auf.
          void zelle.ready.then(() => {
            const fach = zelle.layout as PanelLayout | null;
            fach?.insertWidget(fach.widgets.findIndex(w => w.hasClass('jp-Cell-outputWrapper')), leiste);
          });
        }
      }
    };
    ergaenzen();
    panel.content.model?.cells.changed.connect(() => setTimeout(ergaenzen)); // nach dem Notebook, das die Zellen erst baut
  }

  malen(): void {
    this.alle.forEach(l => l.isDisposed || l.malen());
  }
}
