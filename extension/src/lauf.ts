import { Dialog, type ISessionContext, showDialog } from '@jupyterlab/apputils';
import type { Cell } from '@jupyterlab/cells';
import type { CodeCell } from '@jupyterlab/cells';
import type { Kernel, KernelMessage } from '@jupyterlab/services';
import { Widget } from '@lumino/widgets';

export type Stand = 'python' | 'wartet' | 'rechnet';

const TEXTE: Record<Stand, [string, string]> = {
  python: ['', 'Python startet noch. Danach geht es von selbst los.'],
  wartet: ['⋯', 'Wartet, bis die Zellen davor fertig sind.'],
  rechnet: ['■', 'Rechnet gerade. Klicken zum Anhalten.']
};
/** Kurze Zellen sollen nicht flackern. */
const ERST_NACH = 200;

const dauer = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

async function anhalten(kontext: ISessionContext): Promise<void> {
  const text = new Widget();
  for (const absatz of [
    'Python lässt sich im Browser nur anhalten, indem es neu startet. Dein Code und deine Texte bleiben, aber alle Variablen sind danach leer.',
    'Führe die Zellen danach von oben noch einmal aus.'
  ]) {
    const p = document.createElement('p');
    p.textContent = absatz;
    text.node.append(p);
  }
  const wahl = await showDialog({
    title: 'Berechnung anhalten?',
    body: text,
    buttons: [Dialog.cancelButton({ label: 'Weiterrechnen' }), Dialog.warnButton({ label: 'Anhalten' })]
  });
  if (wahl.button.accept) {
    await kontext.session?.kernel?.restart();
  }
}

/** Zeigt links neben einer Zelle, ob sie rechnet oder wartet und wie lange schon. */
export class Laufanzeige {
  constructor(private _zelle: Cell, kontext: ISessionContext) {
    this._node.className = 'binf-lauf';
    this._knopf.type = 'button';
    this._knopf.addEventListener('click', e => {
      e.stopPropagation(); // Ein Klick neben die Zelle führt sie sonst aus.
      if (this._stand === 'rechnet') {
        void anhalten(kontext);
      }
    });
    this._zeit.className = 'binf-lauf-zeit';
    this._node.append(this._zeit, this._ring, this._knopf);
    this._uhr = window.setInterval(() => this._zeigen(), 250);
  }

  setzen(stand: Stand): void {
    if (stand !== this._stand) {
      this._stand = stand;
      this._seit = Date.now();
    }
  }

  /** Merkt am Kernel, wann diese Zelle an der Reihe ist. */
  verfolgen(kernel: Kernel.IKernelConnection | null | undefined): void {
    this._kernel = kernel ?? null;
    this._kernel?.iopubMessage.connect(this._nachricht, this);
  }

  ende(): void {
    clearInterval(this._uhr);
    this._kernel?.iopubMessage.disconnect(this._nachricht, this);
    this._node.remove();
  }

  private _nachricht(_: unknown, msg: KernelMessage.IIOPubMessage): void {
    const eigene = (this._zelle as CodeCell).outputArea?.future?.msg.header.msg_id;
    if (msg.header.msg_type === 'status' && eigene && (msg.parent_header as KernelMessage.IHeader).msg_id === eigene) {
      if ((msg as KernelMessage.IStatusMsg).content.execution_state === 'busy') {
        this.setzen('rechnet');
      }
    }
  }

  private _zeigen(): void {
    const vergangen = Date.now() - this._seit;
    const feld = this._zelle.node.querySelector('.jp-InputArea');
    if (vergangen < ERST_NACH || !feld) {
      return;
    }
    const [zeichen, hilfe] = TEXTE[this._stand];
    if (this._node.dataset.stand !== this._stand) {
      this._node.dataset.stand = this._stand;
      this._knopf.textContent = zeichen;
      this._knopf.title = hilfe;
      this._knopf.setAttribute('aria-label', hilfe);
    }
    this._zeit.textContent = this._stand !== 'wartet' && vergangen >= 2000 ? dauer(vergangen) : '';
    if (this._node.parentElement !== feld) {
      feld.append(this._node); // Zellen außerhalb des Bildes baut JupyterLab erst später auf.
    }
  }

  private _node = document.createElement('div');
  private _ring = document.createElement('i');
  private _knopf = document.createElement('button');
  private _zeit = document.createElement('span');
  private _stand: Stand = 'wartet';
  private _seit = Date.now();
  private _kernel: Kernel.IKernelConnection | null = null;
  private _uhr: number;
}
