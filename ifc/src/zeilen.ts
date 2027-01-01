/** „So steht es in der Datei“: die Zeile zum gewählten Bauteil, mit Verweisen zum Weiterklicken */
import type { IfcDataStore } from '@ifc-lite/parser';

import { deutsch, einzahl } from './begriffe.ts';
import type { Modell } from './lesen.ts';
import { el, knopf, satz, taste } from './oberflaeche.ts';

const HOECHSTENS = 1500; // Zeichen je Wert. Körper aus vielen Punkten sind sonst nicht zu lesen.
const WERTE: Record<string, string> = { '$': 'nicht angegeben', '*': 'wird berechnet', '.T.': 'Ja', '.F.': 'Nein', '.U.': 'unbekannt' };

/** Zerlegt in Texte in Hochkommas, Verweise und den Rest. Ein # in einem Text ist kein Verweis. */
const teile = (text: string) => text.match(/'(?:[^']|'')*'|#\d+|[^'#]+|./gs) ?? [];

/** Wo steht das Objekt, und wer verweist darauf? Ein Durchgang durch die ganze Datei, Texte und Kommentare zählen nicht mit. */
function suchen(store: IfcDataStore, id: number, ab: number): { zeile: number; von: number[] } {
  return store.source.withMaterialized(b => {
    const von = new Set<number>();
    let zeile = 1, eigen = 0, anfang = true;
    for (let i = 0; i < b.length; i++) {
      const c = b[i];
      if (c === 10) {
        zeile += i < ab ? 1 : 0;
      } else if (c === 39) {
        while (++i < b.length && b[i] !== 39);
      } else if (c === 59) {
        anfang = true;
      } else if (c === 35) {
        let n = 0;
        while (b[i + 1] >= 48 && b[i + 1] <= 57) {
          n = n * 10 + b[++i] - 48;
        }
        if (anfang) {
          eigen = n;
          anfang = false;
        } else if (n === id) {
          von.add(eigen);
        }
      }
    }
    return { zeile, von: [...von] };
  });
}

/** Die Werte einer Zeile, getrennt an den Kommas der obersten Ebene */
function werte(text: string): string[] {
  const r: string[] = [];
  let tief = 0, wert = '';
  for (const t of teile(text)) {
    if (t[0] === "'" || t[0] === '#') {
      wert += t;
      continue;
    }
    for (const c of t) {
      tief += c === '(' ? 1 : c === ')' ? -1 : 0;
      if (c === ',' && !tief) {
        r.push(wert.trim());
        wert = '';
      } else {
        wert += c;
      }
    }
  }
  return [...r, wert.trim()];
}

/** Umlaute stehen in der Datei verschlüsselt: \X2\00FC\X0\ ist ein ü. */
const klartext = (t: string) => t.replace(/\\X2\\([0-9A-F]+)\\X0\\/g, (_, h: string) => h.replace(/.{4}/g, x => String.fromCharCode(parseInt(x, 16)))).replace(/\\X\\([0-9A-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));

export function dateizeilen(m: Modell, start: number): HTMLElement {
  const node = el('div', 'zeilen'), weg: number[] = [];
  const art = (id: number) => m.store.entityIndex.byId.get(id)?.type ?? '';
  const klasse = (id: number) => m.klassenname(art(id));
  const verweis = (id: number, wort = `#${id}`) => knopf(wort, () => zeigen(id), 'verweis', klasse(id));
  const mitVerweisen = (text: string): (Node | string)[] => [...teile(text.slice(0, HOECHSTENS)).map(t => (/^#\d+$/.test(t) ? verweis(Number(t.slice(1))) : t)), ...(text.length > HOECHSTENS ? [` … (${(text.length - HOECHSTENS).toLocaleString('de-DE')} weitere Zeichen)`] : [])];

  function zeigen(id: number): void {
    const stelle = m.store.entityIndex.byId.get(id);
    if (!stelle) {
      return;
    }
    const da = weg.indexOf(id);
    da < 0 ? weg.push(id) : weg.splice(da + 1);
    const roh = m.store.source.decodeUtf8(stelle.byteOffset, stelle.byteOffset + stelle.byteLength), innen = roh.slice(roh.indexOf('(') + 1, roh.lastIndexOf(')')), namen = m.attribute(stelle.type);
    const { zeile, von } = suchen(m.store, id, stelle.byteOffset), k = klasse(id), wort = einzahl(k);
    const code = el('code', '', ...mitVerweisen(roh));
    code.tabIndex = 0;
    const liste = el('dl', '', ...werte(innen).flatMap((w, i) => {
      const ziel = /^#\d+$/.test(w) ? Number(w.slice(1)) : 0, name = namen[i] ?? `Wert ${i + 1}`, d = deutsch(name);
      return [el('dt', '', name, ...(d ? [el('small', '', d)] : [])), el('dd', '', ...(ziel ? [verweis(ziel, `#${ziel} ${klasse(ziel)}`)] : WERTE[w] ? [w, el('small', '', WERTE[w])] : mitVerweisen(w)), ...(w.includes('\\X') ? [el('small', '', `gelesen: ${klartext(w)}`)] : []))];
    }));
    const her = el('div', 'verweise', ...von.slice(0, 40).map(x => verweis(x, `#${x} ${klasse(x)}`)), ...(von.length > 40 ? [el('small', '', `und ${(von.length - 40).toLocaleString('de-DE')} weitere`)] : []));
    node.replaceChildren(
      ...(weg.length > 1 ? [el('div', 'leiste', taste('links', 'Zurück', () => zeigen(weg[weg.length - 2])), el('small', '', weg.slice(-4).map(x => `#${x}`).join(' › ')))] : [satz('Eine IFC-Datei ist ein Text. Jede Zeile beschreibt ein Objekt, eine Nummer mit # verweist auf eine andere Zeile. Klick darauf, um ihr zu folgen.')]),
      el('p', '', el('strong', '', k), ...(wort && wort !== k.replace(/^Ifc/, '').replace(/([a-z])([A-Z])/g, '$1 $2') ? [` (${wort})`] : []), el('small', '', ` Zeile ${zeile.toLocaleString('de-DE')} in ${m.name}`)),
      code, el('strong', '', 'Was die Werte bedeuten'), liste,
      el('strong', '', 'Wer verweist auf diese Zeile?'), von.length ? her : satz('Niemand.')
    );
  }
  zeigen(start);
  return node;
}
