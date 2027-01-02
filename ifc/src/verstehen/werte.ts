/** Eine Zeile aufgeschlüsselt: welcher Wert an welcher Stelle steht, was er heißt und welche Klasse ihn mitbringt */
import { el, knopf, satz } from '../oberflaeche.ts';
import { type Datei, klartext } from './step.ts';
import { attributwort, wasIst, wortZu } from './woerter.ts';

const ZEICHEN: Record<string, string> = { '$': 'nicht angegeben', '*': 'wird berechnet', '.T.': 'Ja', '.F.': 'Nein', '.U.': 'unbekannt' };
const HOECHSTENS = 600;

export function werte(d: Datei, id: number | null, zeigen: (id: number) => void): HTMLElement {
  const z = id === null ? undefined : d.zeilen.get(id);
  if (!z) {
    return el('div', 'werte', satz('Klick in eine Zeile oder auf ein Bauteil. Hier steht dann, was jeder Wert bedeutet.'));
  }
  const verweis = (ziel: number) => {
    const k = knopf(`#${ziel}`, () => zeigen(ziel), 'verweis');
    k.removeAttribute('title');
    k.dataset.tipp = [d.zeilen.get(ziel)?.klasse ?? 'gibt es nicht', d.name(ziel)].filter(Boolean).join('\n');
    return k;
  };
  const a = d.attribute(z.klasse), wort = wortZu(z.klasse), kopf = el('header', '', el('strong', '', `#${z.id} ${z.klasse}`), ...(wort ? [` ${wort}`] : []));
  const erklaert = wasIst(z.klasse), zeilen: HTMLElement[] = [];
  let aus = '';
  z.werte.forEach((w, i) => {
    const x = a[i];
    if (x && x.aus !== aus && d.istEin(z.klasse, 'IfcRoot')) {
      const k = el('tr', 'aus', el('th', '', `aus ${x.aus}`));
      k.firstElementChild!.setAttribute('colspan', '3');
      zeilen.push(k);
    }
    aus = x?.aus ?? aus;
    const kurz = w.text.slice(0, HOECHSTENS), teile = kurz.match(/'(?:[^']|'')*'?|#\d+|[^'#]+|#/gs) ?? [], klar = /\\X/.test(w.text) ? klartext(w.text) : '', e = attributwort(x?.name ?? '');
    const name = el('th', '', x?.name ?? '?');
    name.scope = 'row';
    name.append(...(e ? [el('small', '', e)] : []));
    zeilen.push(el('tr', '', el('td', 'nr', String(i + 1)), name, el('td', '', ...teile.map(t => (/^#\d+$/.test(t) ? verweis(Number(t.slice(1))) : t)), ...(w.text.length > HOECHSTENS ? [' …'] : []), ...(ZEICHEN[w.text] ? [el('small', '', ZEICHEN[w.text])] : []), ...(klar ? [el('small', '', `gelesen: ${klar}`)] : []))));
  });
  return el('div', 'werte', kopf, ...(erklaert ? [satz(erklaert)] : []), el('table', '', el('colgroup', '', el('col', 'nr'), el('col', 'name'), el('col')), el('tbody', '', ...zeilen)));
}
