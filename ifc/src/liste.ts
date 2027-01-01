/** Bauteile einer Art als Tabelle oder Mengen in Gruppen, zum Auswerten und zum Mitnehmen nach Excel oder Python */
import { deutsch, einzahl, mehrzahl, menge, zahl } from './begriffe.ts';
import { alsCsv } from './befund.ts';
import { Kosten } from './kosten.ts';
import { el, hinweis, knopf, portionsweise, reihe, satz, taste } from './oberflaeche.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

interface ISpalte {
  name: string;
  original: string;
  einheit: string;
  /** Mengen darf man addieren, einen U-Wert nicht. */
  summe: boolean;
  werte: unknown[];
}
const AUSWAHL = '*auswahl';

export class Liste {
  readonly node = el('section', 'tafel');
  private wahl = el('select');
  private inhalt = el('div', 'tabelle');
  private teile: ITeil[] = [];
  private spalten: ISpalte[] = [];
  private zeilen = new Map<ITeil, HTMLElement>();
  private alt = '';
  private bauteile = el('div', 'stapel');
  private kosten: Kosten;

  constructor(private u: Umgebung) {
    this.wahl.setAttribute('aria-label', 'Welche Bauteile?');
    this.wahl.addEventListener('change', () => this.bauen());
    this.kosten = new Kosten(u);
    this.kosten.node.hidden = true;
    this.node.append(el('h2', '', 'Liste'), reihe<'teile' | 'kosten'>('Was?', [['teile', 'Bauteile'], ['kosten', 'Mengen und Kosten']], 'teile', w => {
      this.bauteile.hidden = w !== 'teile';
      this.kosten.node.hidden = w === 'teile';
      this.zeigen();
    }), this.bauteile, this.kosten.node);
    this.bauteile.append(satz('Alle Bauteile einer Art mit ihren Eigenschaften und Mengen.'), el('div', 'leiste', this.wahl,
      taste('sichern', 'Als CSV speichern', () => this.csv(), 'Eine Tabelle für Excel oder Python')), this.inhalt);
    u.bei(['modelle', 'auswahl'], () => this.node.isConnected && this.zeigen());
  }

  zeigen(): void {
    if (!this.kosten.node.hidden) {
      return this.kosten.zeigen();
    }
    const { u, wahl } = this;
    const je = new Map<string, number>();
    u.teile.forEach(t => je.set(t.klasse, (je.get(t.klasse) ?? 0) + 1));
    const jetzt = wahl.value, stand = `${[...je].join()} ${u.auswahl.length > 1}`;
    if (stand !== this.alt) {
      this.alt = stand;
      wahl.replaceChildren(...(u.auswahl.length > 1 ? [new Option('Nur die Auswahl', AUSWAHL)] : []), ...[...je].sort((a, b) => mehrzahl(a[0]).localeCompare(mehrzahl(b[0]), 'de')).map(([k, n]) => new Option(`${mehrzahl(k)} (${n})`, k)));
      wahl.value = je.has(jetzt) ? jetzt : je.has('IfcWall') ? 'IfcWall' : wahl.options[0]?.value ?? '';
      this.bauen();
    } else if (jetzt === AUSWAHL) {
      this.bauen();
    }
    this.markieren();
  }

  private bauen(): void {
    const { u } = this, art = this.wahl.value;
    this.teile = art === AUSWAHL ? [...u.auswahl] : u.teile.filter(t => t.klasse === art);
    const { teile } = this;
    const mengen = new Map<string, ISpalte>(), sonst = new Map<string, ISpalte>();
    teile.forEach((t, i) => {
      for (const s of t.modell.saetze(t.id)) {
        const ziel = s.art === 'mengen' ? mengen : sonst;
        for (const w of s.werte) {
          let sp = ziel.get(w.name);
          if (!sp) {
            ziel.set(w.name, (sp = { name: deutsch(w.name) || w.name, original: w.name, einheit: w.einheit, summe: s.art === 'mengen', werte: [] }));
          }
          sp.werte[i] ??= w.roh;
        }
      }
    });
    const fest = (name: string, wert: (t: ITeil) => string): ISpalte => ({ name, original: '', einheit: '', summe: false, werte: teile.map(wert) });
    this.spalten = [
      fest('Name', t => t.modell.nameVon(t.id)), ...(art === AUSWAHL ? [fest('Bauteilart', t => einzahl(t.klasse))] : []), fest('Geschoss', t => t.modell.geschoss(t.id)),
      fest('Typ', t => t.modell.typ(t.id)), fest('Material', t => t.modell.material(t.id)), ...mengen.values(), ...sonst.values(), ...(u.modelle.length > 1 ? [fest('Modell', t => t.modell.name)] : [])
    ].filter((s, i) => !i || s.werte.some(w => w !== '' && w !== undefined && w !== null));
    this.zeichnen();
  }

  private zelle = (w: unknown): string => (w === true ? 'Ja' : w === false ? 'Nein' : typeof w === 'number' ? zahl(w) : w === undefined || w === null ? '' : String(w));

  private zeichnen(): void {
    const { teile, spalten } = this;
    this.zeilen.clear();
    if (!teile.length) {
      return this.inhalt.replaceChildren(satz('Keine Bauteile.'));
    }
    const rumpf = el('tbody');
    const summen = spalten.map(s => (s.summe && !['Width', 'Height', 'Depth', 'Thickness'].includes(s.original) ? s.werte.reduce<number>((a, w) => a + (typeof w === 'number' ? w : 0), 0) : null));
    const tabelle = el('table', '', el('thead', '', el('tr', '', ...spalten.map(s => {
      const k = knopf('', () => this.ordnen(s), '', 'Danach sortieren');
      k.append(s.name, ...(s.einheit ? [` in ${s.einheit}`] : []), ...(s.original && s.original !== s.name ? [el('small', '', s.original)] : []));
      const th = el('th', '', k);
      th.scope = 'col';
      return th;
    })), ...(summen.some(x => x !== null) ? [el('tr', 'summe', ...summen.map((x, i) => el('td', x === null ? '' : 'zahl', i ? (x === null ? '' : zahl(x)) : `Summe über ${menge(teile.length, 'Bauteil', 'Bauteile')}`)))] : [])), rumpf);
    portionsweise(rumpf, teile.length, i => {
      const t = teile[i], z = el('tr', '', ...spalten.map((s, j) => {
        const w = s.werte[i];
        if (j) {
          return el('td', typeof w === 'number' ? 'zahl' : '', this.zelle(w));
        }
        const k = knopf(this.zelle(w) || 'ohne Namen', () => undefined, '', 'Im Modell zeigen');
        k.addEventListener('click', e => {
          const dazu = e.ctrlKey || e.metaKey;
          dazu ? this.u.waehlen([t], true) : this.u.hinsehen([t]);
        });
        return el('td', '', k);
      }));
      this.zeilen.set(t, z);
      return z;
    }, 100);
    this.inhalt.replaceChildren(tabelle);
    this.markieren();
  }

  private ordnen(s: ISpalte): void {
    const folge = this.teile.map((_, i) => i).sort((a, b) => {
      const x = s.werte[a], y = s.werte[b];
      return typeof x === 'number' && typeof y === 'number' ? y - x : this.zelle(x).localeCompare(this.zelle(y), 'de', { numeric: true });
    });
    if (folge.every((x, i) => x === i)) {
      folge.reverse();
    }
    this.teile = folge.map(i => this.teile[i]);
    this.spalten = this.spalten.map(x => ({ ...x, werte: folge.map(i => x.werte[i]) }));
    this.zeichnen();
  }

  private markieren(): void {
    const s = new Set(this.u.auswahl);
    this.zeilen.forEach((z, t) => z.setAttribute('aria-selected', String(s.has(t))));
  }

  private csv(): void {
    const { teile, spalten } = this;
    if (!teile.length) {
      return;
    }
    const name = this.wahl.value === AUSWAHL ? 'Auswahl' : mehrzahl(this.wahl.value);
    alsCsv(`${name}.csv`, [[...spalten.map(s => (s.original || s.name) + (s.einheit ? ` [${s.einheit}]` : '')), 'GlobalId'], ...teile.map((t, i) => [...spalten.map(s => (typeof s.werte[i] === 'number' ? (s.werte[i] as number) : this.zelle(s.werte[i]))), t.modell.guid(t.id)])]);
    hinweis(`In Python liest du die Tabelle so ein: pd.read_csv("${name}.csv", sep=";", decimal=",")`, 15_000);
  }
}
