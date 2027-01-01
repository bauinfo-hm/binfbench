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

/** Auf einen Blick: ein Ring mit den Anteilen, daneben die Zahlen. Die Zeichen stehen dabei, damit es nicht an der Farbe hängt. */
export function bilanz(teile: [lage: Lage, anzahl: number, wort: string][]): HTMLElement {
  const da = teile.filter(t => t[1]), summe = da.reduce((n, t) => n + t[1], 0), halter = el('div', 'ring');
  let ab = 0;
  halter.innerHTML = `<svg viewBox="0 0 36 36" aria-hidden="true">${da.map(([lage, n]) => {
    const teil = (100 * n) / summe, luecke = da.length > 1 ? 1.5 : 0, bogen = `<circle cx="18" cy="18" r="15.915" data-lage="${lage}" stroke-dasharray="${Math.max(0.5, teil - luecke)} ${100 - Math.max(0.5, teil - luecke)}" stroke-dashoffset="${25 - ab}"/>`;
    ab += teil;
    return bogen;
  }).join('')}</svg>`;
  return el('div', 'bilanz', halter, el('ul', '', ...da.map(([lage, n, wort]) => {
    const z = el('li', '', symbol(ZEICHEN[lage]), el('strong', '', n.toLocaleString('de-DE')), ` ${wort}`);
    z.dataset.lage = lage;
    return z;
  })));
}

/** inhalt wird erst beim Aufklappen gebaut. zeigen läuft bei jedem Aufklappen und hebt im Modell hervor, worum es geht. */
export function befund(u: Umgebung, lage: Lage, titel: string, zahl: string, funde: IFund[], inhalt: () => Node[], zeigen?: () => void): HTMLElement {
  const d = el('details', 'pruefung', el('summary', '', symbol(ZEICHEN[lage]), el('span', 'name', titel), ...(zahl ? [el('span', 'marke', zahl)] : [])));
  d.dataset.lage = lage;
  d.name = 'befund';
  d.addEventListener('toggle', () => {
    if (d.open) {
      zeigen?.();
    }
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
