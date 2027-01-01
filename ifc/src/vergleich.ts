/** Was hat sich zwischen zwei Fassungen eines Modells geändert? Zusammen gehört, was dieselbe GlobalId hat. */
import type { Anmerkungen } from './anmerkungen.ts';
import { alsCsv, befund, formen, type IFund, rufname } from './befund.ts';
import { ANFANGS_AUS, deutsch, einzahl, menge, zahl } from './begriffe.ts';
import { GRAU } from './farben.ts';
import type { Modell } from './lesen.ts';
import { bildreihe, bildtaste, el, hinweis, satz, taste } from './oberflaeche.ts';
import type { IWerkzeug } from './pruefen.ts';
import type { ITeil, Szene } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

type Art = 'neu' | 'geaendert' | 'entfernt' | 'gleich';
interface IUnterschied extends IFund {
  art: Art;
  was: string[];
}
const ARTEN: [Art, string, string][] = [['neu', 'neu', '#009e73'], ['geaendert', 'geändert', '#0072b2'], ['entfernt', 'entfernt', '#d55e00'], ['gleich', 'unverändert', GRAU]];
const GENAU = 0.002; // Meter. Darunter liegt es am Runden beim Exportieren.

const meter = (m: number) => `${m.toLocaleString('de-DE', { maximumFractionDigits: 2, minimumFractionDigits: 2 })} m`;
const masse = (t: ITeil) => {
  const { min, max } = t.kiste;
  return [max.x - min.x, max.z - min.z, max.y - min.y].map(x => x.toLocaleString('de-DE', { maximumFractionDigits: 2 })).join(' × ');
};
const anders = (a: number, b: number) => Math.abs(a - b) > 1e-4 + 2e-3 * Math.max(Math.abs(a), Math.abs(b));

function formGeaendert(szene: Szene, a?: ITeil, b?: ITeil): string[] {
  if (!a || !b) {
    return a ? ['hat keine Form mehr'] : b ? ['hat jetzt eine Form'] : [];
  }
  const d = (p: 'min' | 'max') => (['x', 'y', 'z'] as const).map(k => b.kiste[p][k] - a.kiste[p][k]), [von, bis] = [d('min'), d('max')];
  if (von.some((x, i) => Math.abs(x - bis[i]) > GENAU)) {
    return [`Größe (Breite × Tiefe × Höhe): vorher ${masse(a)} m, jetzt ${masse(b)} m`];
  }
  const weg = Math.hypot(...von), hoehe = Math.abs(von[1]), flach = Math.hypot(von[0], von[2]), [x, y] = [szene.inhalt(a), szene.inhalt(b)];
  return [...(weg <= GENAU ? [] : [hoehe > GENAU && flach <= GENAU ? `um ${meter(hoehe)} nach ${von[1] > 0 ? 'oben' : 'unten'} verschoben` : `um ${meter(weg)} verschoben`]),
    ...(anders(x[0], y[0]) || anders(x[1], y[1]) ? ['Form geändert, zum Beispiel durch eine andere Öffnung'] : [])];
}

/** Alle Angaben eines Bauteils mit lesbarem Namen */
function angaben(m: Modell, id: number): Map<string, { roh: unknown; text: string }> {
  const r = new Map<string, { roh: unknown; text: string }>(), dazu = (k: string, roh: unknown, text = String(roh ?? '')) => r.set(k, { roh, text: text || 'keine Angabe' });
  dazu('Name', m.nameVon(id));
  dazu('Bauteilart', m.klasseVon(id));
  dazu('Genauere Art', m.vordefiniert(id));
  dazu('Typ', m.typ(id));
  dazu('Material', m.material(id));
  dazu('Geschoss', m.geschoss(id));
  for (const s of m.saetze(id)) {
    for (const w of s.werte) {
      const d = deutsch(w.name);
      dazu(`${d ? `${d} (${w.name})` : w.name} in ${s.name}`, w.roh, w.wert);
    }
  }
  return r;
}
function angabenGeaendert(a: [Modell, number], b: [Modell, number]): string[] {
  const x = angaben(...a), y = angaben(...b);
  return [...new Set([...x.keys(), ...y.keys()])].flatMap(k => {
    const v = x.get(k), n = y.get(k);
    const gleich = v && n && (typeof v.roh === 'number' && typeof n.roh === 'number' ? Math.abs(v.roh - n.roh) <= 1e-6 * Math.max(1, Math.abs(v.roh)) : v.text === n.text);
    return gleich ? [] : [!v ? `${k}: neu, ${n!.text}` : !n ? `${k}: fehlt jetzt, vorher ${v.text}` : `${k}: vorher ${v.text}, jetzt ${n.text}`];
  });
}

export class Vergleich implements IWerkzeug {
  readonly titel = 'Fassungen';
  readonly hilfe = 'Zeigt, was zwischen zwei Fassungen desselben Modells neu, geändert oder weg ist. Bauteile erkennt der Vergleich an ihrer eindeutigen Kennung (GlobalId).';
  readonly node = el('div');
  readonly aktionen = el('span', 'aktionen');
  lage: IWerkzeug['lage'] = null;
  private alt = el('select');
  private neu = el('select');
  private stand = el('p', 'stand');
  private wahl = el('div');
  private zuwenig = el('div');
  private inhalt = el('div');
  private funde: IUnterschied[] = [];
  private paar: [Modell, Modell] | null = null;
  private lauf = 0;
  private beispiel: HTMLElement;

  constructor(private u: Umgebung, private anmerkungen: Anmerkungen, wege: { fassung(): Promise<unknown>; datei(): Promise<unknown> }, private geaendert: () => void) {
    this.stand.setAttribute('role', 'status');
    const { alt, neu } = this;
    this.beispiel = el('div', 'angebot', satz('Vom Beispielhaus gibt es eine umgeplante Fassung. Was ist anders?'), taste('haus', 'Umgeplante Fassung dazuladen', async () => {
      if (await wege.fassung()) {
        await this.vergleichen();
      }
    }));
    this.zuwenig.append(taste('dateien', 'Zweite Fassung öffnen', () => wege.datei(), '', 'haupt'));
    this.wahl.append(el('label', '', 'Vorher', alt), el('label', '', 'Nachher', neu), el('div', 'leiste', taste('ausfuehren', 'Vergleichen', () => this.vergleichen(), '', 'haupt'), bildtaste('seitewechseln', 'Tauschen', () => {
      [alt.value, neu.value] = [neu.value, alt.value];
      this.leeren();
    })));
    [alt, neu].forEach(s => s.addEventListener('change', () => this.leeren()));
    this.node.append(this.beispiel, this.zuwenig, this.wahl, this.stand, this.inhalt);
    [this.node, this.wahl, this.zuwenig, this.inhalt, this.beispiel].forEach(x => x.classList.add('stapel'));
    u.bei(['modelle'], () => this.auswahl());
    this.auswahl();
  }

  /** Für die Eigenschaften rechts: Was hat sich an diesem Bauteil geändert? */
  zu(t: ITeil): string[] | null {
    const f = this.funde.find(x => x.modell === t.modell && x.id === t.id);
    return !f || f.art === 'gleich' ? null : f.art === 'neu' ? ['Dieses Bauteil ist neu.'] : f.art === 'entfernt' ? ['Dieses Bauteil gibt es nicht mehr.'] : f.was;
  }

  leeren(): void {
    this.lauf++;
    this.funde = [];
    this.paar = null;
    this.stand.textContent = '';
    this.inhalt.replaceChildren();
    this.aktionen.replaceChildren();
    this.lage = null;
    this.geaendert();
  }

  private auswahl(): void {
    const { modelle } = this.u;
    if (this.paar && !this.paar.every(m => modelle.includes(m))) {
      this.leeren();
    }
    const vorher = [this.alt.value, this.neu.value], da = vorher[0] !== vorher[1] && vorher.every(s => modelle.some(m => m.summe === s));
    // „Haus_v01“ kommt vor „Haus_v02“, egal in welcher Reihenfolge sie geöffnet wurden.
    const ohne = (m: Modell) => m.name.replace(/\.\w+$/, ''), folge = [...modelle].sort((a, b) => ohne(a).localeCompare(ohne(b), 'de', { numeric: true }));
    [this.alt, this.neu].forEach((s, i) => {
      s.replaceChildren(...modelle.map(m => new Option(m.name, m.summe)));
      s.value = da ? vorher[i] : folge[i]?.summe ?? '';
    });
    this.wahl.hidden = modelle.length < 2;
    this.zuwenig.hidden = modelle.length > 1;
    this.beispiel.hidden = !(modelle.some(m => m.name === 'beispielhaus.ifc') && !modelle.some(m => m.name === 'beispielhaus-v02.ifc'));
  }

  private async vergleichen(): Promise<void> {
    this.leeren();
    const { u, lauf } = this, [alt, neu] = [this.alt.value, this.neu.value].map(s => u.modelle.find(m => m.summe === s));
    if (!alt || !neu || alt === neu) {
      this.stand.textContent = 'Wähle zwei verschiedene Modelle.';
      return;
    }
    // Öffnungen sieht man an der Wand, in der sie sitzen.
    const ids = (m: Modell) => [...new Set([...m.gliederung.map(k => k.id), ...u.szene.von(m).filter(t => t.klasse !== 'IfcOpeningElement' && t.klasse !== 'IfcVirtualElement').map(t => t.id)])];
    const von = ids(alt), je = new Map<string, number[]>();
    von.forEach(id => (je.get(alt.guid(id)) ?? je.set(alt.guid(id), []).get(alt.guid(id))!).push(id));
    const nach = ids(neu), funde: IUnterschied[] = [], geblieben = new Set<number>();
    let uhr = performance.now(), i = 0;
    for (const id of nach) {
      i++;
      const davor = je.get(neu.guid(id))?.shift();
      if (davor === undefined) {
        funde.push({ art: 'neu', modell: neu, id, was: [], text: einzahl(neu.klasseVon(id)) });
      } else {
        geblieben.add(davor);
        const was = [...formGeaendert(u.szene, u.szene.teil(alt, davor), u.szene.teil(neu, id)), ...angabenGeaendert([alt, davor], [neu, id])];
        funde.push({ art: was.length ? 'geaendert' : 'gleich', modell: neu, id, was, text: was.join('\n') });
      }
      if (performance.now() - uhr > 50) {
        this.stand.textContent = `Wird verglichen … ${Math.round((100 * i) / nach.length)} %`;
        await new Promise(f => setTimeout(f));
        uhr = performance.now();
        if (lauf !== this.lauf) {
          return;
        }
      }
    }
    von.filter(id => !geblieben.has(id)).forEach(id => funde.push({ art: 'entfernt', modell: alt, id, was: [], text: einzahl(alt.klasseVon(id)) }));
    this.funde = funde;
    this.paar = [alt, neu];
    this.zeigen(geblieben.size);
  }

  private zeigen(gemeinsam: number): void {
    const { u, funde } = this, je = (a: Art) => funde.filter(f => f.art === a), [alt, neu] = this.paar!;
    if (!gemeinsam) {
      this.leeren();
      this.stand.textContent = 'Keine Kennung kommt in beiden Modellen vor.';
      this.inhalt.append(satz('Entweder sind es verschiedene Modelle, oder das Programm hat beim Exportieren alle GlobalIds neu vergeben. Dann kann kein Programm die Bauteile einander zuordnen. Exportiere deshalb immer aus derselben Datei und lösche und zeichne Bauteile nicht neu, wenn du sie nur ändern willst.'));
      return;
    }
    const unterschiede = funde.length - je('gleich').length;
    this.stand.textContent = unterschiede ? '' : 'Die beiden Fassungen sind gleich.';
    this.lage = { lage: unterschiede ? 'hinweis' : 'gut', kurz: unterschiede ? `${zahl(unterschiede)} ${unterschiede === 1 ? 'Änderung' : 'Änderungen'}` : 'gleich' };
    const sicht = (was: 'vergleich' | 'vorher' | 'nachher') => {
      const teile = (m: Modell) => u.szene.von(m).filter(t => !ANFANGS_AUS.has(t.klasse));
      [alt, neu].forEach(m => !m.an && u.schalten(m, true));
      u.waehlen([]);
      u.nurZeigen(was === 'vorher' ? teile(alt) : [...teile(neu), ...(was === 'vergleich' ? formen(u, je('entfernt')).filter(t => !ANFANGS_AUS.has(t.klasse)) : [])]);
      was === 'vergleich' ? u.ergebnisFaerben({ titel: `${alt.name} und ${neu.name} im Vergleich`, gruppen: ARTEN.map(([a, name, farbe]) => ({ name, farbe, teile: formen(u, je(a)).filter(t => !ANFANGS_AUS.has(t.klasse)) })) }) : u.einfaerben('');
    };
    this.inhalt.append(bildreihe('Ansicht', [['vergleich', 'vergleich', 'Unterschiede', 'Beide übereinander, Änderungen in Farbe'], ['vorher', 'links', 'Vorher'], ['nachher', 'weiter', 'Nachher']], 'vergleich', sicht),
      el('div', '', ...ARTEN.slice(0, 3).map(([a, wort, farbe]) => {
        const f = je(a), d = befund(u, f.length ? 'hinweis' : 'leer', wort[0].toUpperCase() + wort.slice(1), zahl(f.length), f, () => [], () => {
          const t = formen(u, f);
          t.length && u.waehlen(t.length > 200 ? [] : t);
        });
        const punkt = el('i');
        punkt.style.background = farbe;
        d.querySelector('summary .binf-symbol')!.replaceWith(punkt);
        return d;
      })), el('small', '', `${zahl(je('gleich').length)} unverändert`));
    this.aktionen.replaceChildren(...(unterschiede ? [bildtaste('notiz', 'Als Anmerkungen', () => this.anmerken(), 'Je Bauteil eine Anmerkung mit Blick und Text, höchstens 50'),
      bildtaste('sichern', 'Als CSV speichern', () => alsCsv('Änderungen.csv', [['Änderung', 'Bauteil', 'Bauteilart', 'GlobalId', 'Was'], ...funde.filter(f => f.art !== 'gleich').flatMap(f => (f.was.length ? f.was : ['']).map(w => [ARTEN.find(x => x[0] === f.art)![1], rufname(f.modell, f.id), f.modell.klasseVon(f.id), f.modell.guid(f.id), w]))]), 'Alle Änderungen als Tabelle')] : []));
    this.geaendert();
    sicht('vergleich');
  }

  private async anmerken(): Promise<void> {
    const alle = this.funde.filter(f => f.art !== 'gleich' && this.u.szene.teil(f.modell, f.id)), nimm = alle.slice(0, 50);
    for (const f of nimm) {
      const wort = ARTEN.find(x => x[0] === f.art)![1];
      await this.anmerkungen.neu({ titel: `${rufname(f.modell, f.id)}: ${wort}`, text: f.was.join('\n') || `Dieses Bauteil ist ${wort}.`, art: 'Remark', teile: formen(this.u, [f]) });
    }
    hinweis(`${menge(nimm.length, 'Anmerkung', 'Anmerkungen')} angelegt.${alle.length > 50 ? ` ${alle.length - 50} weitere passen nicht, nimm dafür die CSV-Tabelle.` : ''}`);
  }
}
