import { el } from './bau.ts';
import type { Wert } from './texte.ts';

export interface IRasterOptionen {
  /** Text im Spaltenkopf unter dem Namen */
  typen?: string[];
  sortiert?: { spalte: number; ab: boolean };
  sortieren?: (spalte: number) => void;
  /** Speichert eine Eingabe. Gibt false zurück, wenn das nicht ging. */
  aendern?: (zeile: number, spalte: number, eingabe: string) => Promise<boolean>;
  aenderbar?: (spalte: number) => boolean;
  waehlen?: (zeile: number) => void;
}

function zelle(td: HTMLElement, wert: Wert): void {
  td.className = '';
  if (wert === null) {
    td.textContent = 'NULL';
    td.className = 'binf-sql-null';
  } else if (wert instanceof Uint8Array) {
    td.textContent = `Binärdaten (${wert.length} Bytes)`;
    td.className = 'binf-sql-null';
  } else {
    const text = String(wert);
    td.textContent = text.length > 500 ? `${text.slice(0, 500)} …` : text;
    if (typeof wert !== 'string') {
      td.className = 'binf-sql-zahl';
    } else if (text.length > 60) {
      td.title = text.slice(0, 2000);
    }
  }
}

/** Zeigt Zeilen als Tabelle, auf Wunsch zum Bearbeiten. */
export function raster(spalten: string[], zeilen: Wert[][], optionen: IRasterOptionen = {}): HTMLElement {
  const { typen, sortiert, sortieren, aendern, aenderbar, waehlen } = optionen;
  const kopf = el('tr');
  spalten.forEach((name, i) => {
    const th = el('th');
    th.scope = 'col';
    const inhalt = [el('span', '', name), ...(typen?.[i] ? [el('small', '', typen[i])] : [])];
    if (sortieren) {
      const k = el('button', '', ...inhalt);
      k.type = 'button';
      k.title = `Nach „${name}“ sortieren`;
      k.addEventListener('click', () => sortieren(i));
      th.append(k);
      if (sortiert?.spalte === i) {
        th.ariaSort = sortiert.ab ? 'descending' : 'ascending';
      }
    } else {
      th.append(...inhalt);
    }
    kopf.append(th);
  });
  const koerper = el('tbody');
  zeilen.forEach((werte, z) => {
    const tr = el('tr');
    werte.forEach((wert, s) => {
      const td = el('td');
      zelle(td, wert);
      if (aendern && !(wert instanceof Uint8Array) && (aenderbar?.(s) ?? true)) {
        td.tabIndex = 0;
        const oeffnen = () => {
          if (td.querySelector('input')) {
            return;
          }
          const alt = wert === null ? '' : String(wert);
          const feld = el('input');
          feld.value = alt;
          feld.setAttribute('aria-label', spalten[s]);
          td.replaceChildren(feld);
          feld.focus();
          feld.select();
          let zu = false;
          const schliessen = async (speichern: boolean) => {
            if (zu) {
              return;
            }
            zu = true;
            const neu = feld.value;
            if (!speichern || neu === alt || !(await aendern(z, s, neu))) {
              zelle(td, wert);
              td.focus();
            }
          };
          feld.addEventListener('keydown', e => {
            e.stopPropagation();
            if (e.key === 'Enter' || e.key === 'Escape') {
              e.preventDefault();
              void schliessen(e.key === 'Enter');
            }
          });
          feld.addEventListener('blur', () => void schliessen(true));
        };
        td.addEventListener('dblclick', oeffnen);
        td.addEventListener('keydown', e => {
          if (e.target === td && (e.key === 'Enter' || e.key === 'F2')) {
            e.preventDefault();
            oeffnen();
          }
        });
      }
      tr.append(td);
    });
    if (waehlen) {
      const auswaehlen = () => {
        koerper.querySelector('[aria-selected]')?.removeAttribute('aria-selected');
        tr.setAttribute('aria-selected', 'true');
        waehlen(z);
      };
      tr.addEventListener('click', auswaehlen);
      tr.addEventListener('focusin', auswaehlen);
    }
    koerper.append(tr);
  });
  return el('div', 'binf-sql-raster', el('table', '', el('thead', '', kopf), koerper));
}
