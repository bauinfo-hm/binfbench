/** Ein aufklappbares Ergebnis mit Bauteilen darunter. So sehen alle Prüfungen gleich aus. */
import { einzahl } from './begriffe.ts';
import type { Modell } from './lesen.ts';
import { el, knopf, portionsweise, speichern, symbol } from './oberflaeche.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

export interface IFund {
  modell: Modell;
  id: number;
  text: string;
}
export type Lage = 'gut' | 'schlecht' | 'hinweis' | 'leer' | 'fehler';
const ZEICHEN: Record<Lage, string> = { gut: 'richtig', schlecht: 'beenden', hinweis: 'warnung', leer: 'pause', fehler: 'pause' };

export const rufname = (m: Modell, id: number): string => m.nameVon(id) || `${einzahl(m.klasseVon(id))} ohne Namen`;
/** Mit Form gehört es ins Bild. Ein Projekt oder Geschoss hat keine. */
export const formen = (u: Umgebung, funde: { modell: Modell; id: number }[]): ITeil[] => [...new Set(funde.map(f => u.szene.teil(f.modell, f.id)).filter(t => !!t))];

/** inhalt wird erst beim Aufklappen gebaut. */
export function befund(u: Umgebung, lage: Lage, titel: string, kurz: string, funde: IFund[], inhalt: () => Node[]): HTMLElement {
  const d = el('details', 'pruefung', el('summary', '', symbol(ZEICHEN[lage]), el('span', 'name', titel, el('small', '', kurz))));
  d.dataset.lage = lage;
  d.addEventListener('toggle', () => {
    if (!d.open || d.childElementCount > 1) {
      return;
    }
    const innen = el('div', 'darunter', ...inhalt());
    if (funde.length) {
      const liste = el('ul');
      portionsweise(liste, funde.length, i => {
        const { modell, id, text } = funde[i];
        return el('li', '', knopf(rufname(modell, id), () => {
          const [f] = formen(u, [funde[i]]);
          f ? u.hinsehen([f]) : u.ansehen(modell, id);
        }, '', 'Im Modell zeigen'), ...(text ? [el('small', 'freitext', text)] : []));
      }, 50);
      innen.append(liste);
    }
    d.append(innen);
  });
  return d;
}

/** Tabelle für Excel. Der Text kommt aus einer fremden Datei, deshalb darf keine Zelle wie eine Formel anfangen. */
export function alsCsv(name: string, zeilen: (string | number)[][]): void {
  const feld = (w: string | number) => (typeof w === 'number' ? String(w).replace('.', ',') : `"${w.replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`);
  speichern(name, new Blob([`\ufeff${zeilen.map(z => z.map(feld).join(';')).join('\r\n')}\r\n`], { type: 'text/csv' }));
}
