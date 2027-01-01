/** Wo stecken Bauteile ineinander oder stehen zu eng? Gerechnet wird mit den echten Körpern, nicht mit Kästen. */
import type { Clash, ClashElement } from '@ifc-lite/clash';

import type { Anmerkungen } from './anmerkungen.ts';
import { ANFANGS_AUS, einzahl, mehrzahl, menge } from './begriffe.ts';
import { bildknopf, bildreihe, el, hinweis, knopf, portionsweise, satz, symbol, taste } from './oberflaeche.ts';
import type { IWerkzeug } from './pruefen.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

interface IFund {
  a: ITeil;
  b: ITeil;
  tief: number;
}
const cm = (m: number) => `${(Math.abs(m) * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} cm`;

export class Kollisionen implements IWerkzeug {
  readonly titel = 'Kollisionen';
  readonly hilfe = 'Findet Stellen, an denen Bauteile ineinanderstecken, zum Beispiel ein Rohr in einer Wand ohne Durchbruch. Gewollte Paare wie Tür und Wand zählen nicht.';
  readonly node = el('div', 'stapel');
  readonly aktionen = el('span', 'aktionen');
  lage: IWerkzeug['lage'] = null;
  private a = el('select');
  private b = el('select');
  private art: 'hard' | 'clearance' = 'hard';
  private mass = el('input');
  private stand = el('p', 'stand');
  private liste = el('div');
  private technik = el('div');
  private halt: AbortController | null = null;
  private los: HTMLButtonElement;

  constructor(private u: Umgebung, private anmerkungen: Anmerkungen, technikLaden: () => void, private geaendert: () => void) {
    const { a, b, mass } = this;
    this.stand.setAttribute('role', 'status');
    a.setAttribute('aria-label', 'Diese Bauteile');
    b.setAttribute('aria-label', 'gegen diese');
    Object.assign(mass, { type: 'number', min: '0', max: '500', step: '0.5', value: '1' });
    const masstext = el('span', '', 'tiefer als');
    const art = bildreihe<'hard' | 'clearance'>('Wonach suchen?', [['hard', 'kollision', 'Überschneidung', 'Bauteile stecken ineinander'], ['clearance', 'messen', 'Zu eng', 'Der Abstand ist kleiner als verlangt']], 'hard', w => {
      this.art = w;
      masstext.textContent = w === 'hard' ? 'tiefer als' : 'näher als';
      mass.value = w === 'hard' ? '1' : '5';
    });
    this.los = taste('ausfuehren', 'Suchen', () => (this.halt ? this.halt.abort() : this.suchen()), '', 'haupt');
    this.technik.className = 'angebot';
    this.technik.append(satz('Im Haustechnik-Modell stecken Planungsfehler. Findest du sie?'), taste('haus', 'Haustechnik dazuladen', technikLaden));
    this.node.append(this.technik, el('div', 'paar', a, symbol('kollision'), b), el('div', 'leiste enge', art, el('label', 'mass', masstext, mass, 'cm'), this.los), this.stand, this.liste);
    u.bei(['modelle'], () => this.auswahl());
    this.auswahl();
  }

  leeren(): void {
    this.liste.replaceChildren();
    this.stand.textContent = '';
    this.lage = null;
    this.geaendert();
  }

  private auswahl(): void {
    const { u } = this, an = u.modelle.filter(m => m.an);
    const arten = [...new Set(u.teile.map(t => t.klasse))].filter(k => !ANFANGS_AUS.has(k)).sort((x, y) => mehrzahl(x).localeCompare(mehrzahl(y), 'de'));
    [this.a, this.b].forEach((s, i) => {
      const alt = s.value;
      const gruppe = (name: string, o: HTMLOptionElement[]) => {
        const g = el('optgroup');
        g.label = name;
        g.append(...o);
        return g;
      };
      s.replaceChildren(new Option('alle Bauteile', '*'), ...(an.length > 1 ? [gruppe('Modell', an.map(m => new Option(m.name, `m:${m.summe}`)))] : []), gruppe('Bauteilart', arten.map(k => new Option(mehrzahl(k), `k:${k}`))));
      const da = [...s.options].some(o => o.value === alt);
      // Bei zwei Modellen ist fast immer gemeint: das eine gegen das andere.
      s.value = an.length > 1 && (!da || alt === '*') ? `m:${an[i].summe}` : da ? alt : '*';
    });
    this.technik.hidden = !(u.modelle.length === 1 && u.modelle[0].name === 'beispielhaus.ifc');
    this.leeren();
  }

  private menge(wahl: string): ITeil[] {
    const alle = this.u.teile.filter(t => !ANFANGS_AUS.has(t.klasse));
    return wahl === '*' ? alle : alle.filter(t => (wahl[0] === 'm' ? t.modell.summe : t.klasse) === wahl.slice(2));
  }

  private async suchen(): Promise<void> {
    const { u } = this;
    const schluessel = (t: ITeil) => `${t.modell.summe}/${t.id}`;
    const [a, b] = [this.menge(this.a.value), this.menge(this.b.value)], alle = [...new Set([...a, ...b])], je = new Map(alle.map(t => [schluessel(t), t]));
    const mass = Math.max(0, Number(this.mass.value) || 0) / 100, hart = this.art === 'hard';
    const halt = (this.halt = new AbortController());
    this.leeren();
    this.beschriften('Abbrechen');
    this.stand.textContent = 'Wird gesucht …';
    try {
      const { clashMemberKey, createClashEngine, makeExclusionSet, qualifiedKey } = await import('@ifc-lite/clash');
      const elemente: ClashElement[] = alle.map(t => {
        const { ecken, dreiecke } = u.szene.koerper(t);
        return { key: schluessel(t), ref: t.nr, model: 'alle', tag: t.klasse, bounds: { min: t.kiste.min.toArray(), max: t.kiste.max.toArray() }, positions: ecken, indices: dreiecke };
      });
      // Eine Tür steckt immer in ihrer Wand, und eine Treppe in ihren Stufen. Das ist so gewollt.
      const gewollt: [string, string][] = alle.flatMap(t => t.modell.traeger(t.id).map(w => [qualifiedKey('alle', schluessel(t)), qualifiedKey('alle', `${t.modell.summe}/${w}`)] as [string, string]));
      const mitglied = (t: ITeil) => clashMemberKey('alle', t.nr), gesehen = new Set<string>();
      const r = await createClashEngine({ backend: 'ts' }).run(elemente, [{
        id: 'suche', name: 'Suche', a: '*', membersA: a.map(mitglied), ...(this.a.value === this.b.value ? {} : { b: '*', membersB: b.map(mitglied) }), mode: hart ? 'hard' : 'clearance', ...(hart ? { tolerance: Math.max(0.001, mass) } : { clearance: mass })
      }], { exclusions: makeExclusionSet(gewollt), signal: halt.signal, maxCandidatePairs: 200_000, onProgress: f => (this.stand.textContent = `Wird gesucht … ${f.total ? Math.round((100 * f.done) / f.total) : 0} %`) });
      const funde = r.clashes.filter((c: Clash) => (hart ? c.status === 'hard' && Math.abs(c.distance) >= mass : c.status !== 'touch' || mass > 0)).map(c => ({ a: je.get(c.a.key)!, b: je.get(c.b.key)!, tief: c.distance })).sort((x, y) => x.tief - y.tief)
        .filter(f => {
          const paar = [f.a.nr, f.b.nr].sort().join();
          return f.a !== f.b && !gesehen.has(paar) && gesehen.add(paar);
        });
      this.zeigen(funde, hart, !!r.truncated);
    } catch (e) {
      if (!halt.signal.aborted) {
        console.error(e);
      }
      this.stand.textContent = halt.signal.aborted ? 'Abgebrochen.' : 'Die Suche ist an diesem Modell gescheitert. Schränke sie auf einzelne Bauteilarten ein.';
    } finally {
      this.halt = null;
      this.beschriften('Suchen');
    }
  }
  private beschriften(text: string): void {
    this.los.querySelector('span')!.textContent = text;
  }

  private zeigen(funde: IFund[], hart: boolean, gekuerzt: boolean): void {
    this.stand.textContent = (funde.length ? `${menge(funde.length, 'Stelle', 'Stellen')} gefunden.` : 'Nichts gefunden. Hier passt alles.') + (gekuerzt ? ' Es gab zu viele Paare, die Suche ist nicht vollständig.' : '');
    this.lage = { lage: funde.length ? 'schlecht' : 'gut', kurz: funde.length ? menge(funde.length, 'Stelle', 'Stellen') : 'nichts gefunden' };
    this.geaendert();
    const name = (t: ITeil) => t.modell.nameVon(t.id) || einzahl(t.klasse);
    const text = (f: IFund) => (f.tief < 0 ? `${cm(f.tief)} ineinander` : f.tief === 0 && hart ? 'berühren sich' : `${cm(f.tief)} Abstand`);
    const hin = (f: IFund) => {
      this.u.hinsehen([f.a, f.b], [f.a, f.b].sort((x, y) => x.umfang - y.umfang).slice(0, 1), true);
    };
    portionsweise(this.liste, funde.length, i => {
      const f = funde[i], k = knopf('', () => hin(f), 'fund');
      k.append(el('span', 'name', el('span', 'eins', name(f.a)), el('span', 'andere', name(f.b))), el('span', 'marke', cm(f.tief)));
      k.dataset.tipp = text(f);
      return el('div', 'zeile', k, bildknopf('notiz', 'Anmerken', async () => {
        hin(f);
        await this.anmerkungen.neu({ titel: `${name(f.a)} und ${name(f.b)}`, text: `Kollision: ${text(f)}.`, art: 'Issue', teile: [f.a, f.b] });
        hinweis('Anmerkung angelegt.');
      }, 'Als Anmerkung festhalten'));
    }, 50);
  }
}
