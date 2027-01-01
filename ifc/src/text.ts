/** Die Teile von Markdown, die in Aufgaben vorkommen. Baut nur Elemente, HTML aus der Datei kommt nie durch. */
import { el } from './oberflaeche.ts';

function inZeile(text: string): (Node | string)[] {
  const aus: (Node | string)[] = [];
  let rest = text;
  const muster = /`([^`\n]+)`|\*\*(.+?)\*\*|(?<![\w*])\*([^*\s](?:[^*]*[^*\s])?)\*(?!\w)|(?<!\w)_([^_\s](?:[^_]*[^_\s])?)_(?!\w)|!?\[([^\]]*)\]\(([^)\s]+)[^)]*\)|<br ?\/?>/;
  for (let t = rest.match(muster); t; t = rest.match(muster)) {
    aus.push(rest.slice(0, t.index));
    const adresse = t[6] && /^https?:\/\//.test(t[6]) ? t[6] : '';
    if (t[1] !== undefined) {
      aus.push(el('code', '', t[1]));
    } else if (t[2] !== undefined) {
      aus.push(el('strong', '', ...inZeile(t[2])));
    } else if (t[3] ?? t[4]) {
      aus.push(el('em', '', ...inZeile(t[3] ?? t[4])));
    } else if (adresse && !t[0].startsWith('!')) {
      const a = el('a', '', t[5] || adresse);
      Object.assign(a, { href: adresse, target: '_blank', rel: 'noopener noreferrer' });
      aus.push(a);
    } else {
      aus.push(t[5] !== undefined ? t[5] : el('br'));
    }
    rest = rest.slice(t.index! + t[0].length);
  }
  return [...aus, rest].filter(x => x !== '');
}

/** extra baut zu einem Codeblock etwas dazu, zum Beispiel Knöpfe */
export function markdown(text: string, extra?: (code: string, sprache: string) => Node[]): HTMLElement {
  const wurzel = el('div', 'markdown'), zeilen = text.replace(/\r/g, '').split('\n');
  let ziel: HTMLElement = wurzel, i = 0;
  const passt = (muster: RegExp) => zeilen[i]?.match(muster) ?? null;
  while (i < zeilen.length) {
    let t: RegExpMatchArray | null;
    if (!zeilen[i].trim()) {
      i++;
    } else if ((t = passt(/^\s*(```+|~~~+)\s*([\w-]*)/))) {
      const code: string[] = [], ende = t[1].slice(0, 3), sprache = t[2];
      while (++i < zeilen.length && !zeilen[i].trimStart().startsWith(ende)) {
        code.push(zeilen[i]);
      }
      i++;
      ziel.append(el('div', 'codeblock', el('pre', '', code.join('\n')), ...(extra?.(code.join('\n'), sprache) ?? [])));
    } else if ((t = passt(/^(#{1,6})\s+(.+?)\s*#*$/))) {
      ziel.append(el(t[1].length < 2 ? 'h3' : 'h4', '', ...inZeile(t[2])));
      i++;
    } else if ((t = passt(/^\s*<details>\s*(?:<summary>(.*?)<\/summary>)?\s*$/))) {
      // So stehen Tipps auch in Jupyter zum Aufklappen.
      const summe = t[1] ?? passtNaechste(/^\s*<summary>(.*?)<\/summary>\s*$/) ?? 'Mehr', d = el('details', '', el('summary', '', ...inZeile(summe)));
      ziel.append(d);
      ziel = d;
      i++;
    } else if (passt(/^\s*<\/details>\s*$/)) {
      ziel = wurzel;
      i++;
    } else if (passt(/^\s*([-*_])(\s*\1){2,}\s*$/)) {
      ziel.append(el('hr'));
      i++;
    } else if (passt(/^\s*(?:[-*+]|\d+[.)])\s+/)) {
      const geordnet = !!passt(/^\s*\d/), l = el(geordnet ? 'ol' : 'ul');
      while ((t = passt(/^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/)) || (l.lastChild && passt(/^\s{2,}\S/))) {
        if (t) {
          const punkt = el('li', t[1].length > 1 ? 'tiefer' : '', ...inZeile(t[2].replace(/^\[[ x]\] /i, '')));
          l.append(punkt);
        } else {
          (l.lastChild as HTMLElement).append(' ', ...inZeile(zeilen[i].trim()));
        }
        i++;
      }
      ziel.append(l);
    } else if (passt(/^\s*\|.*\|\s*$/) && /^\s*\|[\s:|-]+\|\s*$/.test(zeilen[i + 1] ?? '')) {
      const spalten = (z: string) => z.trim().replace(/^\||\|$/g, '').split('|').map(x => inZeile(x.trim()));
      const tab = el('table', '', el('thead', '', el('tr', '', ...spalten(zeilen[i]).map(x => el('th', '', ...x))))), rumpf = el('tbody');
      for (i += 2; passt(/^\s*\|.*\|\s*$/); i++) {
        rumpf.append(el('tr', '', ...spalten(zeilen[i]).map(x => el('td', '', ...x))));
      }
      tab.append(rumpf);
      ziel.append(el('div', 'tabellenrand', tab));
    } else if (passt(/^\s*>/)) {
      const teil: string[] = [];
      for (; passt(/^\s*>/); i++) {
        teil.push(zeilen[i].replace(/^\s*> ?/, ''));
      }
      ziel.append(el('blockquote', '', ...inZeile(teil.join(' '))));
    } else {
      const teil: string[] = [];
      do {
        teil.push(zeilen[i++].trim());
      } while (i < zeilen.length && zeilen[i].trim() && !passt(/^\s*(```|~~~|#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||<\/?details)/));
      ziel.append(el('p', '', ...inZeile(teil.join(' '))));
    }
  }
  function passtNaechste(muster: RegExp): string | null {
    const t = zeilen[i + 1]?.match(muster);
    return t ? (i++, t[1]) : null;
  }
  return wurzel;
}

const ERLAUBT = new Set('TABLE THEAD TBODY TFOOT TR TH TD CAPTION DIV P SPAN B STRONG I EM U SMALL SUB SUP BR HR PRE CODE H1 H2 H3 H4 H5 H6 UL OL LI DL DT DD'.split(' '));
/** Tabellen aus pandas und Ähnliches. Übrig bleiben Aufbau und Text, keine Skripte, Bilder, Links oder Stile. */
export function gesaeubert(html: string): HTMLElement {
  const aus = el('div', 'fremdhtml');
  const nimm = (von: Node, zu: Node) => von.childNodes.forEach(k => {
    if (k.nodeType === 3) {
      zu.appendChild(document.createTextNode(k.textContent!));
    } else if (k instanceof Element || k.nodeType === 1) {
      const e = k as Element;
      if (ERLAUBT.has(e.tagName)) {
        const n = document.createElement(e.tagName);
        ['colspan', 'rowspan'].forEach(a => /^\d{1,3}$/.test(e.getAttribute(a) ?? '') && n.setAttribute(a, e.getAttribute(a)!));
        nimm(e, zu.appendChild(n));
      } else if (!/^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT|NOSCRIPT)$/i.test(e.tagName)) {
        nimm(e, zu);
      }
    }
  });
  nimm(new DOMParser().parseFromString(html, 'text/html').body, aus);
  return aus;
}
