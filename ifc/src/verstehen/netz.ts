/** Wer hängt mit wem zusammen? Zeilen als Kästen, Verweise als Pfeile, beschriftet mit dem Attribut, in dem sie stehen. */
import { el, knopf } from '../oberflaeche.ts';
import type { Datei } from './step.ts';
import { wasIst, wortZu } from './woerter.ts';

type Sorte = 'objekt' | 'beziehung' | 'merkmal' | 'form' | 'sonst';
const SORTEN: [Sorte, string][] = [['objekt', 'Objekt'], ['beziehung', 'Beziehung'], ['merkmal', 'Merkmal'], ['form', 'Ort und Form'], ['sonst', 'Sonstiges']];
const ZUR_FORM = ['IfcRepresentationItem', 'IfcRepresentation', 'IfcProductRepresentation', 'IfcObjectPlacement', 'IfcProfileDef', 'IfcRepresentationMap'];
export function sorte(d: Datei, klasse: string): Sorte {
  const ist = (x: string) => d.istEin(klasse, x);
  return ist('IfcRelationship') ? 'beziehung' : ist('IfcPropertyDefinition') || ist('IfcProperty') || ist('IfcPhysicalQuantity') ? 'merkmal' : ist('IfcObjectDefinition') ? 'objekt' : ZUR_FORM.some(ist) ? 'form' : 'sonst';
}
/** Lange Klassennamen dürfen nur zwischen den Wörtern umbrechen. */
const umbruch = (k: string): (Node | string)[] => k.split(/(?<=[a-z])(?=[A-Z])/).flatMap((x, i) => (i ? [document.createElement('wbr'), x] : [x]));

const HOECHSTENS = 6;
/** Die Nachbarn einer Zeile. Steht eine Beziehung dazwischen, auch das, was auf ihrer anderen Seite hängt. */
export function nachbarn(d: Datei, id: number): { spalten: number[][]; mehr: number } {
  const z = d.zeilen.get(id);
  let mehr = 0;
  const kurz = (l: number[], da = new Set<number>([id])) => {
    const r = [...new Set(l)].filter(x => !da.has(x) && d.zeilen.has(x));
    mehr += Math.max(0, r.length - HOECHSTENS);
    return r.slice(0, HOECHSTENS);
  };
  if (!z) {
    return { spalten: [], mehr };
  }
  if (sorte(d, z.klasse) === 'beziehung') {
    const a = d.attribute(z.klasse), links = z.verweise.filter(v => a[v.wert]?.name.startsWith('Relating')).map(v => v.ziel);
    return { spalten: [kurz(links), [id], kurz(z.verweise.map(v => v.ziel), new Set([id, ...links]))], mehr };
  }
  const her = kurz(d.von.get(id) ?? []), weiter = kurz(z.verweise.map(v => v.ziel), new Set([id, ...her]));
  const drueben = kurz(her.filter(x => sorte(d, d.zeilen.get(x)!.klasse) === 'beziehung').flatMap(x => {
    const r = d.zeilen.get(x)!, a = d.attribute(r.klasse), ich = a[r.verweise.find(v => v.ziel === id)!.wert]?.name ?? '';
    // Nur die andere Seite. Die Geschwister auf derselben Seite wären zu viele.
    return r.verweise.filter(v => (a[v.wert]?.name ?? '') !== ich).map(v => v.ziel);
  }), new Set([id, ...her, ...weiter]));
  return { spalten: [drueben, her, [id], weiter], mehr };
}

const SVG = 'http://www.w3.org/2000/svg';
export class Netz {
  readonly node = el('div', 'netz');
  private flaeche = el('div', 'netzflaeche');
  private kaesten = new Map<number, HTMLElement>();
  private kanten: { von: number; nach: number; name: string }[] = [];
  private jetzt: number | null = null;

  constructor(private zeigen: (id: number) => void) {
    this.node.append(this.flaeche);
    new ResizeObserver(() => this.linien()).observe(this.flaeche);
  }

  bauen(d: Datei, spalten: number[][], jetzt: number | null, mehr = 0): void {
    const da = new Set(spalten.flat());
    this.jetzt = jetzt;
    this.kaesten.clear();
    this.kanten = [];
    for (const id of da) {
      const z = d.zeilen.get(id);
      if (!z) {
        continue;
      }
      const a = d.attribute(z.klasse), s = sorte(d, z.klasse), name = d.name(id), wort = wortZu(z.klasse);
      const k = knopf('', () => this.zeigen(id), `kasten ${s}`);
      k.append(el('small', '', `#${id}`), el('strong', '', ...umbruch(z.klasse)), ...(name ? [el('span', '', name)] : []));
      k.removeAttribute('title');
      k.dataset.tipp = [wort, wasIst(z.klasse)].filter(Boolean).join('\n') || z.klasse;
      k.setAttribute('aria-current', String(id === jetzt));
      this.kaesten.set(id, k);
      for (const v of z.verweise) {
        if (da.has(v.ziel) && v.ziel !== id && !this.kanten.some(x => x.von === id && x.nach === v.ziel)) {
          this.kanten.push({ von: id, nach: v.ziel, name: a[v.wert]?.name ?? '' });
        }
      }
    }
    // So viel Abstand, dass der längste Name dazwischen passt
    this.flaeche.style.setProperty('--luft', `${Math.max(64, 14 + 6.3 * Math.max(0, ...this.kanten.map(k => k.name.length)))}px`);
    const sorten = new Set([...this.kaesten.keys()].map(id => sorte(d, d.zeilen.get(id)!.klasse)));
    this.flaeche.replaceChildren(...spalten.map(s => el('div', 'spalte', ...[...new Set(s)].map(id => this.kaesten.get(id)).filter(k => !!k))).filter(s => s.childElementCount));
    this.node.querySelector('.netzlegende')?.remove();
    this.node.append(el('p', 'netzlegende', ...SORTEN.filter(([s]) => sorten.has(s)).map(([s, wort]) => el('span', s, el('i'), wort)), el('span', '', 'Pfeil: verweist auf'), ...(mehr ? [el('span', '', `${mehr.toLocaleString('de-DE')} weitere nicht gezeigt`)] : [])));
    this.linien();
    const k = jetzt !== null && this.kaesten.get(jetzt);
    if (k) {
      // Nur hier drin rollen, nicht die ganze Seite
      this.node.scrollLeft = k.offsetLeft - (this.node.clientWidth - k.offsetWidth) / 2;
      this.node.scrollTop = k.offsetTop - (this.node.clientHeight - k.offsetHeight) / 2;
    }
  }

  private linien(): void {
    this.flaeche.querySelectorAll('svg, .kante').forEach(x => x.remove());
    const r = this.flaeche.getBoundingClientRect();
    if (!r.width || !this.kanten.length) {
      return;
    }
    const svg = document.createElementNS(SVG, 'svg'), worte = new Map<string, { x: number; y: number; n: number; name: string; an: boolean }>();
    svg.setAttribute('width', String(r.width));
    svg.setAttribute('height', String(r.height));
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<defs><marker id="netzspitze" viewBox="0 0 8 8" refX="7.5" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" fill="context-stroke"/></marker></defs>';
    for (const k of this.kanten) {
      const a = this.kaesten.get(k.von)!.getBoundingClientRect(), b = this.kaesten.get(k.nach)!.getBoundingClientRect();
      const rechts = b.left > a.right - 2, links = b.right < a.left + 2, x1 = (rechts ? a.right : links ? a.left : a.right) - r.left, x2 = (rechts ? b.left : links ? b.right : b.right) - r.left, y1 = a.top + a.height / 2 - r.top, y2 = b.top + b.height / 2 - r.top;
      const m = (x1 + x2) / 2, pfad = document.createElementNS(SVG, 'path'), an = k.von === this.jetzt || k.nach === this.jetzt;
      pfad.setAttribute('d', rechts || links ? `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}` : `M${x1} ${y1}C${x1 + 30} ${y1} ${x2 + 30} ${y2} ${x2} ${y2}`);
      pfad.setAttribute('marker-end', 'url(#netzspitze)');
      pfad.classList.toggle('an', an);
      svg.append(pfad);
      // Führt ein Attribut zu mehreren Zeilen, steht sein Name nur einmal da, in der Mitte zwischen ihnen.
      const schluessel = `${k.von}|${k.name}|${rechts ? 1 : links ? 2 : 3}`, w = worte.get(schluessel) ?? { x: 0, y: 0, n: 0, name: k.name, an };
      w.x += rechts || links ? m : x1 + 24;
      w.y += (y1 + y2) / 2;
      w.n++;
      worte.set(schluessel, w);
    }
    this.flaeche.prepend(svg);
    const belegt: [number, number][] = [];
    for (const w of [...worte.values()].sort((a, b) => a.y / a.n - b.y / b.n)) {
      const x = w.x / w.n;
      let y = w.y / w.n;
      while (belegt.some(([p, q]) => Math.abs(p - x) < 90 && Math.abs(q - y) < 15)) {
        y += 4;
      }
      belegt.push([x, y]);
      const e = el('span', `kante ${w.an ? 'an' : ''}`, w.name);
      e.style.left = `${x}px`;
      e.style.top = `${y}px`;
      this.flaeche.append(e);
    }
  }
}
