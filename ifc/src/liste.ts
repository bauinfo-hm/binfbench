/** Die Tabelle unter dem Modell: filtern, gruppieren, sortieren, Spalten wählen und das Modell nach einer Spalte einfärben */
import { alsCsv } from './befund.ts';
import { ANFANGS_AUS, deutsch, einzahl, mehrzahl, menge, zahl } from './begriffe.ts';
import { FARBEN } from './farben.ts';
import { Kosten } from './kosten.ts';
import { bildknopf, bildreihe, bildtaste, el, hinweis, knopf, kopfzeile, portionsweise, satz, symbol } from './oberflaeche.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

interface ISpalte {
  name: string;
  original: string;
  einheit: string;
  /** Mengen darf man addieren, einen U-Wert nicht. */
  summe: boolean;
  werte: Map<ITeil, unknown>;
}
const AUSWAHL = '*auswahl', ALLE = '*alle', SPALTEN = 'binf-ifc-spalten';
const OHNE_SUMME = ['Width', 'Height', 'Depth', 'Thickness'];
/** Von hell nach dunkel, auch ohne Farbsehen in der richtigen Reihenfolge */
const STUFEN = ['#fde725', '#7ad151', '#22a884', '#2a788e', '#440154'];
const zelle = (w: unknown): string => (w === true ? 'Ja' : w === false ? 'Nein' : typeof w === 'number' ? zahl(w) : w === undefined || w === null ? '' : String(w));

export class Liste {
  readonly node = el('div', 'liste');
  private wahl = el('select');
  private suche = el('input');
  private gruppe = el('select');
  private inhalt = el('div', 'tabelle');
  private zahl = el('small');
  private alle: ITeil[] = [];
  private spalten: ISpalte[] = [];
  /** Namen der gezeigten Spalten, je Bauteilart gemerkt */
  private gezeigt = new Set<string>();
  private gemerkt: Record<string, string[]> = {};
  private folge: { spalte: string; ab: boolean } | null = null;
  private zu = new Set<string>();
  private zeilen = new Map<ITeil, HTMLElement>();
  private alt = '';
  private kosten: Kosten;
  private was: 'teile' | 'kosten' = 'teile';
  private spaltenwahl = el('div', 'spaltenwahl');
  private uhr = 0;

  constructor(private u: Umgebung, private schliessen: () => void) {
    try {
      this.gemerkt = JSON.parse(localStorage.getItem(SPALTEN) ?? '{}');
    } catch { /* beschädigt: dann die übliche Auswahl */ }
    this.wahl.setAttribute('aria-label', 'Welche Bauteile?');
    this.wahl.addEventListener('change', () => this.sammeln());
    Object.assign(this.suche, { type: 'search', placeholder: 'Filtern', autocomplete: 'off' });
    this.suche.setAttribute('aria-label', 'Zeilen filtern');
    this.suche.dataset.tipp = 'Zeigt nur Zeilen, in denen der Text vorkommt.\nMit Spalte: Material: Beton';
    this.suche.addEventListener('input', () => {
      clearTimeout(this.uhr);
      this.uhr = window.setTimeout(() => this.zeichnen(), 150);
    });
    this.gruppe.setAttribute('aria-label', 'Gruppieren nach');
    this.gruppe.addEventListener('change', () => {
      this.zu.clear();
      this.zeichnen();
    });
    this.spaltenwahl.hidden = true;
    this.kosten = new Kosten(u);
    this.bauen();
    u.bei(['modelle', 'auswahl'], () => this.node.offsetParent && this.zeigen());
  }

  private bauen(): void {
    const teile = this.was === 'teile';
    const umschalter = bildreihe<'teile' | 'kosten'>('Was?', [['teile', 'tabelle', 'Bauteile', 'Alle Bauteile mit ihren Angaben'], ['kosten', 'euro', 'Mengen und Kosten', 'Mengen zusammenfassen und mit Preisen rechnen']], this.was, w => {
      this.was = w;
      this.bauen();
      this.zeigen();
    });
    const spalten = bildtaste('spalten', 'Spalten', () => this.spaltenZeigen(this.spaltenwahl.hidden), 'Auswählen, welche Angaben in der Tabelle stehen');
    const kopf = kopfzeile('Liste', teile ? '' : Kosten.hilfe, teile ? el('span', 'aktionen breit', this.wahl, this.suche, this.gruppe, this.zahl, el('span', 'dehnen'), spalten,
      bildtaste('nurdas', 'Nur diese zeigen', () => this.u.nurZeigen(this.gefiltert()), 'Im Modell alles ausblenden, was nicht in der Tabelle steht'), bildtaste('zeiger', 'Alle auswählen', () => this.u.waehlen(this.gefiltert()), 'Alle Zeilen im Modell auswählen'),
      bildtaste('sichern', 'Als CSV speichern', () => this.csv(), 'Die Tabelle, wie sie hier steht, für Excel oder Python')) : this.kosten.leiste, bildknopf('beenden', 'Liste schließen', this.schliessen, 'Schließen'));
    kopf.querySelector('h2')!.replaceWith(umschalter);
    this.node.replaceChildren(kopf, ...(teile ? [this.spaltenwahl, this.inhalt] : [this.kosten.node]));
  }

  zeigen(): void {
    if (this.was === 'kosten') {
      return this.kosten.zeigen();
    }
    const { u, wahl } = this, je = new Map<string, number>();
    u.teile.forEach(t => je.set(t.klasse, (je.get(t.klasse) ?? 0) + 1));
    const jetzt = wahl.value, stand = `${u.modelle.map(m => m.summe + m.an)} ${u.auswahl.length > 1}`;
    if (stand !== this.alt) {
      this.alt = stand;
      wahl.replaceChildren(...(u.auswahl.length > 1 ? [new Option('Nur die Auswahl', AUSWAHL)] : []), new Option('Alle Bauteile', ALLE), ...[...je].sort((a, b) => mehrzahl(a[0]).localeCompare(mehrzahl(b[0]), 'de')).map(([k, n]) => new Option(`${mehrzahl(k)} (${n})`, k)));
      wahl.value = je.has(jetzt) || jetzt === ALLE ? jetzt : je.has('IfcWall') ? 'IfcWall' : ALLE;
      this.sammeln();
    } else if (jetzt === AUSWAHL) {
      this.sammeln();
    }
    this.markieren();
  }

  /** Liest alle Angaben zu den gewählten Bauteilen. Bei „Alle Bauteile“ nur die gemeinsamen, sonst dauert es bei großen Modellen zu lange. */
  private sammeln(): void {
    const { u } = this, art = this.wahl.value, gemischt = art === AUSWAHL || art === ALLE;
    this.alle = art === AUSWAHL ? [...u.auswahl] : art === ALLE ? u.teile.filter(t => !ANFANGS_AUS.has(t.klasse)) : u.teile.filter(t => t.klasse === art);
    const mengen = new Map<string, ISpalte>(), sonst = new Map<string, ISpalte>();
    for (const t of art === ALLE ? [] : this.alle) {
      for (const s of t.modell.saetze(t.id)) {
        const ziel = s.art === 'mengen' ? mengen : sonst;
        for (const w of s.werte) {
          const sp = ziel.get(w.name) ?? { name: deutsch(w.name) || w.name, original: w.name, einheit: w.einheit, summe: s.art === 'mengen' && !OHNE_SUMME.includes(w.name), werte: new Map<ITeil, unknown>() };
          ziel.set(w.name, sp);
          sp.werte.has(t) || sp.werte.set(t, w.roh);
        }
      }
    }
    const fest = (name: string, wert: (t: ITeil) => string): ISpalte => ({ name, original: '', einheit: '', summe: false, werte: new Map(this.alle.map(t => [t, wert(t)])) });
    const da = (s: ISpalte) => [...s.werte.values()].some(w => w !== '' && w !== undefined && w !== null);
    const vorn = [fest('Name', t => t.modell.nameVon(t.id)), ...(gemischt ? [fest('Bauteilart', t => einzahl(t.klasse))] : []), fest('Geschoss', t => t.modell.geschoss(t.id)), fest('Typ', t => t.modell.typ(t.id)), fest('Material', t => t.modell.material(t.id)),
      ...(u.modelle.length > 1 ? [fest('Modell', t => t.modell.name)] : [])].filter((s, i) => !i || da(s));
    this.spalten = [...vorn, ...[...mengen.values(), ...sonst.values()].filter(da)];
    const voll = (s: ISpalte) => s.werte.size >= this.alle.length / 2;
    this.gezeigt = new Set(this.gemerkt[art] ?? [...vorn, ...[...mengen.values()].filter(voll).slice(0, 4), ...[...sonst.values()].filter(voll).slice(0, 4)].map(s => s.name));
    this.gezeigt.add('Name');
    const nach = this.gruppe.value;
    this.gruppe.replaceChildren(new Option('ohne Gruppen', ''), ...this.spalten.slice(1).filter(s => !s.summe).map(s => new Option(`nach ${s.name}`, s.name)));
    this.gruppe.value = [...this.gruppe.options].some(o => o.value === nach) ? nach : '';
    this.folge = null;
    this.spaltenwahl.hidden || this.spaltenZeigen(true);
    this.zeichnen();
  }

  private get sichtbar(): ISpalte[] {
    return this.spalten.filter(s => this.gezeigt.has(s.name));
  }

  private spaltenZeigen(an: boolean): void {
    this.spaltenwahl.hidden = !an;
    this.spaltenwahl.replaceChildren(...(an ? this.spalten.slice(1).map(s => {
      const h = el('input'), l = el('label', 'haken', h, s.name);
      Object.assign(h, { type: 'checkbox', checked: this.gezeigt.has(s.name) });
      if (s.original) {
        l.dataset.tipp = s.original;
      }
      h.addEventListener('change', () => {
        h.checked ? this.gezeigt.add(s.name) : this.gezeigt.delete(s.name);
        this.gemerkt[this.wahl.value] = [...this.gezeigt];
        localStorage.setItem(SPALTEN, JSON.stringify(this.gemerkt));
        this.zeichnen();
      });
      return l;
    }) : []));
  }

  /** Was der Filter übrig lässt, in der gewählten Reihenfolge */
  private gefiltert(): ITeil[] {
    const text = this.suche.value.trim().toLowerCase(), [, feld, rest] = /^([^:]+):\s*(.+)$/.exec(text) ?? [];
    const genau = feld ? this.spalten.find(s => s.name.toLowerCase() === feld.trim() || s.original.toLowerCase() === feld.trim()) : undefined, wo = genau ? [genau] : this.sichtbar, such = genau ? rest : text;
    const teile = such ? this.alle.filter(t => wo.some(s => zelle(s.werte.get(t)).toLowerCase().includes(such))) : [...this.alle];
    const f = this.folge, s = f && this.spalten.find(x => x.name === f.spalte);
    if (s) {
      teile.sort((a, b) => {
        const x = s.werte.get(a), y = s.werte.get(b), leer = Number(zelle(x) === '') - Number(zelle(y) === '');
        return leer || (typeof x === 'number' && typeof y === 'number' ? x - y : zelle(x).localeCompare(zelle(y), 'de', { numeric: true })) * (f.ab ? -1 : 1);
      });
    }
    return teile;
  }

  private zeichnen(): void {
    const teile = this.gefiltert(), { sichtbar: spalten } = this;
    this.zeilen.clear();
    this.zahl.textContent = teile.length === this.alle.length ? menge(teile.length, 'Zeile', 'Zeilen') : `${zahl(teile.length)} von ${zahl(this.alle.length)}`;
    if (!teile.length) {
      return this.inhalt.replaceChildren(satz(this.alle.length ? 'Nichts passt zum Filter.' : 'Keine Bauteile.'));
    }
    const kopf = el('tr', '', ...spalten.map(s => {
      const f = this.folge?.spalte === s.name ? this.folge : null, k = knopf('', () => {
        this.folge = !f ? { spalte: s.name, ab: false } : f.ab ? null : { spalte: s.name, ab: true };
        this.zeichnen();
      }, 'sortieren');
      k.removeAttribute('title');
      k.dataset.tipp = `${s.original && s.original !== s.name ? `${s.original}\n` : ''}Klick sortiert`;
      k.append(s.name, ...(s.einheit ? [el('small', '', ` ${s.einheit}`)] : []), ...(f ? [symbol(f.ab ? 'ab' : 'auf')] : []));
      const th = el('th', '', el('span', 'spaltenkopf', k, bildknopf('farbe', `Nach ${s.name} einfärben`, () => this.faerben(s), 'Modell nach dieser Spalte einfärben')));
      th.scope = 'col';
      th.setAttribute('aria-sort', !f ? 'none' : f.ab ? 'descending' : 'ascending');
      return th;
    }));
    const summe = (name: string, t: ITeil[], klasse: string, vorn?: HTMLElement) => el('tr', klasse, ...spalten.map((s, i) => {
      if (!i) {
        return el('td', '', vorn ?? name);
      }
      const da = s.summe ? t.filter(x => typeof s.werte.get(x) === 'number') : [];
      return da.length ? el('td', 'zahl', zahl(da.reduce((n, x) => n + (s.werte.get(x) as number), 0))) : el('td');
    }));
    const zeile = (t: ITeil) => {
      const z = el('tr', '', ...spalten.map((s, j) => {
        const w = s.werte.get(t);
        return j ? el('td', typeof w === 'number' ? 'zahl' : '', zelle(w)) : el('td', '', knopf(zelle(w) || 'ohne Namen', () => undefined, 'blatt'));
      }));
      z.addEventListener('click', e => (e.ctrlKey || e.metaKey || e.shiftKey ? this.u.waehlen([t], true) : this.u.hinsehen([t])));
      this.zeilen.set(t, z);
      return z;
    };
    const rumpf: HTMLElement[] = [], nach = this.spalten.find(s => s.name === this.gruppe.value);
    if (nach) {
      const je = new Map<string, ITeil[]>();
      teile.forEach(t => {
        const g = zelle(nach.werte.get(t)) || 'keine Angabe';
        je.get(g)?.push(t) ?? je.set(g, [t]);
      });
      for (const [name, t] of [...je].sort((a, b) => a[0].localeCompare(b[0], 'de', { numeric: true }))) {
        const offen = !this.zu.has(name), k = knopf('', () => {
          offen ? this.zu.add(name) : this.zu.delete(name);
          this.zeichnen();
        }, 'gruppenkopf');
        k.append(symbol(offen ? 'ab' : 'weiter'), el('strong', '', name), el('span', 'marke', zahl(t.length)));
        k.setAttribute('aria-expanded', String(offen));
        const b = el('tbody', '', summe(name, t, 'gruppenzeile', k));
        if (offen) {
          portionsweise(b, t.length, i => zeile(t[i]), 50);
        }
        rumpf.push(b);
      }
    } else {
      const b = el('tbody');
      portionsweise(b, teile.length, i => zeile(teile[i]), 100);
      rumpf.push(b);
    }
    this.inhalt.replaceChildren(el('table', '', el('thead', '', kopf), ...rumpf, ...(spalten.some(s => s.summe) ? [el('tfoot', '', summe(`Summe über ${menge(teile.length, 'Bauteil', 'Bauteile')}`, teile, 'summe'))] : [])));
    this.markieren();
  }

  /** Zahlen in fünf Stufen, alles andere nach Wert */
  private faerben(s: ISpalte): void {
    const teile = this.gefiltert(), da = teile.filter(t => zelle(s.werte.get(t)) !== ''), ohne = teile.filter(t => !da.includes(t)), zahlen = da.map(t => s.werte.get(t)).filter(w => typeof w === 'number');
    const einheit = s.einheit && ` ${s.einheit}`, verschieden = new Set(zahlen).size, gruppen: { name: string; farbe: string; teile: ITeil[] }[] = [];
    if (zahlen.length === da.length && verschieden > 5) {
      const von = Math.min(...zahlen), stufe = (Math.max(...zahlen) - von) / 5;
      STUFEN.forEach((farbe, i) => gruppen.push({ name: `${zahl(von + i * stufe)} bis ${zahl(von + (i + 1) * stufe)}${einheit}`, farbe, teile: da.filter(t => Math.min(4, Math.floor(((s.werte.get(t) as number) - von) / stufe)) === i) }));
    } else {
      const je = new Map<string, ITeil[]>();
      da.forEach(t => {
        const w = zelle(s.werte.get(t)) + einheit;
        je.get(w)?.push(t) ?? je.set(w, [t]);
      });
      const folge = [...je].sort((a, b) => b[1].length - a[1].length), rest = folge.splice(FARBEN.length).flatMap(x => x[1]);
      folge.forEach(([name, t], i) => gruppen.push({ name, farbe: FARBEN[i], teile: t }));
      rest.length && gruppen.push({ name: 'Übrige', farbe: '#6b6b73', teile: rest });
    }
    ohne.length && gruppen.push({ name: 'keine Angabe', farbe: '#a3a3ab', teile: ohne });
    this.u.ergebnisFaerben({ titel: s.name, gruppen: gruppen.filter(g => g.teile.length) });
  }

  private markieren(): void {
    const s = new Set(this.u.auswahl);
    let erste: HTMLElement | null = null;
    this.zeilen.forEach((z, t) => {
      z.setAttribute('aria-selected', String(s.has(t)));
      erste ??= s.has(t) ? z : null;
    });
    if (erste && s.size === 1 && !(erste as HTMLElement).contains(document.activeElement)) {
      (erste as HTMLElement).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  private csv(): void {
    const teile = this.gefiltert(), { sichtbar: spalten } = this, art = this.wahl.value, name = art === AUSWAHL ? 'Auswahl' : art === ALLE ? 'Bauteile' : mehrzahl(art);
    if (teile.length) {
      alsCsv(`${name}.csv`, [[...spalten.map(s => (s.original || s.name) + (s.einheit ? ` [${s.einheit}]` : '')), 'GlobalId'], ...teile.map(t => [...spalten.map(s => {
        const w = s.werte.get(t);
        return typeof w === 'number' ? w : zelle(w);
      }), t.modell.guid(t.id)])]);
      hinweis(`In Python liest du die Tabelle so ein: pd.read_csv("${name}.csv", sep=";", decimal=",")`, 15_000);
    }
  }
}
