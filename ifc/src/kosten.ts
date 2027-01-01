/** Mengen nach Kostengruppe, Material oder Bauteilart zusammenfassen und mit eigenen Preisen rechnen */
import { alsCsv } from './befund.ts';
import { ANFANGS_AUS, mehrzahl, menge, zahl } from './begriffe.ts';
import { FARBEN } from './farben.ts';
import type { Modell } from './lesen.ts';
import { bildtaste, el, knopf, satz } from './oberflaeche.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

/** DIN 276:2018-12, so weit sich die Gruppe aus einem Modell ablesen lässt */
const DIN: Record<string, string> = {
  320: 'Gründung, Unterbau', 322: 'Flachgründungen und Bodenplatten', 323: 'Tiefgründungen', 330: 'Außenwände', 331: 'Tragende Außenwände', 332: 'Nichttragende Außenwände', 333: 'Außenstützen', 334: 'Außenwandöffnungen', 335: 'Außenwandbekleidungen außen',
  337: 'Elementierte Außenwandkonstruktionen', 340: 'Innenwände', 341: 'Tragende Innenwände', 342: 'Nichttragende Innenwände', 343: 'Innenstützen', 344: 'Innenwandöffnungen', 345: 'Innenwandbekleidungen', 351: 'Deckenkonstruktionen', 353: 'Deckenbeläge', 354: 'Deckenbekleidungen',
  359: 'Sonstiges zur KG 350', 361: 'Dachkonstruktionen', 362: 'Dachöffnungen', 363: 'Dachbeläge', 400: 'Technische Anlagen', 410: 'Abwasser-, Wasser-, Gasanlagen', 420: 'Wärmeversorgungsanlagen', 430: 'Raumlufttechnische Anlagen', 440: 'Elektrische Anlagen', 460: 'Förderanlagen', 610: 'Allgemeine Ausstattung'
};
const OHNE = 'Nicht zugeordnet';
const FEST: [RegExp, string][] = [
  [/^IfcFooting/, '322'], [/^IfcPile/, '323'], [/^IfcCurtainWall/, '337'], [/^Ifc(Stair|Ramp|Beam|Member)/, '351'], [/^IfcRailing/, '359'], [/^IfcRoof/, '361'], [/^Ifc(Furni|SystemFurniture)/, '610'], [/^IfcTransportElement/, '460'],
  [/^Ifc(Sanitary|WasteTerminal|FireSuppression)/, '410'], [/^Ifc(SpaceHeater|Boiler|HeatExchanger|Burner)/, '420'], [/^Ifc(Duct|AirTerminal|Fan|Damper|UnitaryEquipment)/, '430'], [/^Ifc(Cable|Light|Lamp|Outlet|Electric|Switching)/, '440'],
  [/^Ifc(Pipe|Valve|Pump|Tank|Flow|Distribution)/, '400']
];
function kostengruppe(m: Modell, t: ITeil): string {
  // Steht die Nummer schon in der Datei, gilt sie.
  const k = m.klassen(t.id).find(x => /276/.test(x.system) && /^\d{3}/.test(x.nummer));
  if (k) {
    const nr = k.nummer.slice(0, 3);
    return `${nr} ${DIN[nr] ?? k.name}`.trim();
  }
  const { klasse, id } = t, art = m.vordefiniert(id), amDach = m.traeger(id).some(x => m.klasseVon(x) === 'IfcRoof');
  const aussen = () => m.wert(id, 'IsExternal'), je = (x: unknown, ja: string, nein: string, sonst = '') => (x === true ? ja : x === false ? nein : sonst);
  const nr = amDach ? '361' : /^IfcWall/.test(klasse) ? (() => {
    const a = aussen(), tragend = m.wert(id, 'LoadBearing');
    return je(a, je(tragend, '331', '332', '330'), je(tragend, '341', '342', '340'));
  })() : /^Ifc(Door|Window)/.test(klasse) ? (art === 'SKYLIGHT' ? '362' : je(aussen(), '334', '344')) : /^IfcColumn/.test(klasse) ? je(aussen(), '333', '343')
    : /^IfcSlab/.test(klasse) ? { BASESLAB: '322', ROOF: '361' }[art] ?? '351' : klasse === 'IfcCovering' ? { FLOORING: '353', CEILING: '354', ROOFING: '363', CLADDING: je(aussen(), '335', '345') }[art] ?? '' : FEST.find(([r]) => r.test(klasse))?.[1] ?? '';
  return nr ? `${nr} ${DIN[nr]}` : OHNE;
}

type Einheit = 'm²' | 'm³' | 'm' | 'kg' | 'Stück';
const EINHEITEN: Einheit[] = ['m²', 'm³', 'm', 'kg', 'Stück'];
/** Welche Menge aus der Datei gilt, die beste zuerst */
const MENGEN: Record<Exclude<Einheit, 'Stück'>, string[]> = {
  'm²': ['NetSideArea', 'NetArea', 'GrossSideArea', 'GrossArea', 'Area', 'NetSurfaceArea', 'OuterSurfaceArea'], 'm³': ['NetVolume', 'GrossVolume', 'Volume'], m: ['Length', 'Span'], kg: ['NetWeight', 'GrossWeight', 'Weight']
};
const FAKTOR: Record<Exclude<Einheit, 'Stück'>, Record<string, number>> = {
  'm²': { 'm²': 1, 'cm²': 1e-4, 'mm²': 1e-6, 'ft²': 0.09290304 }, 'm³': { 'm³': 1, 'cm³': 1e-6, 'mm³': 1e-9, 'ft³': 0.028316846592, l: 1e-3 }, m: { m: 1, cm: 0.01, mm: 1e-3, ft: 0.3048 }, kg: { kg: 1, t: 1000, g: 1e-3 }
};
const ueblich = (klasse: string): Einheit => (/^Ifc(Column|Beam|Member|Pile|Railing|Pipe(?!F)|Duct(?!F)|CableS|CableC|FlowS)/.test(klasse) ? 'm' : /^Ifc(Wall|Slab|Door|Window|Covering|CurtainWall|Roof|Plate)/.test(klasse) ? 'm²' : /^Ifc(Footing|Stair|Ramp)/.test(klasse) ? 'm³' : 'Stück');

type Gruppierung = 'din' | 'material' | 'art' | 'typ' | 'geschoss';
interface IMass {
  teil: ITeil;
  wert: Partial<Record<Einheit, number>>;
  /** Volumen nicht aus der Datei, sondern aus dem Körper gerechnet */
  gerechnet: boolean;
}
interface IGruppe {
  name: string;
  klassen: Set<string>;
  masse: IMass[];
}
const PREISE = 'binf-ifc-preise';
const euro = (x: number) => x.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

export class Kosten {
  readonly node = el('div', 'stapel');
  /** Auswahl und Knöpfe, sie stehen in der Kopfzeile der Liste */
  readonly leiste = el('span', 'aktionen breit');
  static readonly hilfe = 'Fasst die Mengen zusammen. Trag einen Preis je Einheit ein, dann steht daneben, was die Gruppe kostet. Die Kostengruppe steht selten in der Datei. Sie wird aus Bauteilart, „außen liegend“ und „tragend“ abgeleitet. Preise bleiben in diesem Browser und sind deine Annahme.';
  private nach = el('select');
  private stand = el('p', 'stand');
  private inhalt = el('div', 'tabelle');
  private warnung = el('div');
  private gruppen: IGruppe[] = [];
  private preise: Record<string, number> = {};
  private einheiten = new Map<string, Einheit>();
  private lauf = 0;
  /** Wer gleich nach dem Öffnen klickt, bekommt trotzdem das fertige Ergebnis. */
  private arbeit: Promise<void> = Promise.resolve();
  private fuer = '';

  constructor(private u: Umgebung) {
    try {
      this.preise = JSON.parse(localStorage.getItem(PREISE) ?? '{}');
    } catch { /* beschädigt: dann ohne Preise */ }
    this.stand.setAttribute('role', 'status');
    this.nach.append(new Option('Kostengruppe (DIN 276)', 'din'), new Option('Material', 'material'), new Option('Bauteilart', 'art'), new Option('Typ', 'typ'), new Option('Geschoss', 'geschoss'));
    this.nach.addEventListener('change', () => (this.arbeit = this.rechnen()));
    this.nach.setAttribute('aria-label', 'Zusammenfassen nach');
    this.leiste.append(this.nach, el('span', 'dehnen'), bildtaste('farbe', 'Gruppen einfärben', () => this.faerben(), 'Zeigt im Modell, welches Bauteil in welcher Gruppe steckt'), bildtaste('sichern', 'Als CSV speichern', () => this.csv(), 'Eine Tabelle für Excel'));
    this.node.append(this.warnung, this.stand, this.inhalt);
  }

  zeigen(): void {
    const fuer = this.u.modelle.filter(m => m.an).map(m => m.summe).join();
    if (fuer !== this.fuer) {
      this.arbeit = this.rechnen();
    }
  }

  private masse(t: ITeil): IMass {
    const wert: IMass['wert'] = { Stück: 1 }, alle = t.modell.saetze(t.id).filter(s => s.art === 'mengen').flatMap(s => s.werte);
    for (const e of ['m²', 'm³', 'm', 'kg'] as const) {
      for (const n of MENGEN[e]) {
        const w = alle.find(x => x.name === n), f = w && FAKTOR[e][w.einheit];
        if (f && typeof w.roh === 'number') {
          wert[e] = w.roh * f;
          break;
        }
      }
    }
    const gerechnet = wert['m³'] === undefined;
    if (gerechnet) {
      const raum = Math.abs(this.u.szene.inhalt(t)[1]);
      raum > 1e-6 && (wert['m³'] = raum);
    }
    return { teil: t, wert, gerechnet };
  }

  private async rechnen(): Promise<void> {
    const { u } = this, lauf = ++this.lauf, nach = this.nach.value as Gruppierung, an = u.modelle.filter(m => m.an), teile = u.teile.filter(t => !ANFANGS_AUS.has(t.klasse));
    this.fuer = an.map(m => m.summe).join();
    const je = new Map<string, IGruppe>();
    let uhr = performance.now();
    for (const [i, t] of teile.entries()) {
      const m = t.modell, name = { din: () => kostengruppe(m, t), material: () => m.material(t.id) || 'ohne Material', art: () => mehrzahl(t.klasse), typ: () => m.typ(t.id) || 'ohne Typ', geschoss: () => m.geschoss(t.id) || 'ohne Geschoss' }[nach]();
      // Innerhalb einer Kostengruppe stehen Platten und Träger getrennt, denn sie haben verschiedene Einheiten.
      const k = nach === 'din' ? `${name}|${t.klasse}` : name, g = je.get(k) ?? { name: nach === 'din' ? `${name}: ${mehrzahl(t.klasse)}` : name, klassen: new Set<string>(), masse: [] };
      g.klassen.add(t.klasse);
      g.masse.push(this.masse(t));
      je.set(k, g);
      if (performance.now() - uhr > 50) {
        this.stand.textContent = `Wird gerechnet … ${Math.round((100 * i) / teile.length)} %`;
        await new Promise(f => setTimeout(f));
        uhr = performance.now();
        if (lauf !== this.lauf) {
          return;
        }
      }
    }
    this.stand.textContent = '';
    this.gruppen = [...je.values()].sort((a, b) => (nach === 'din' ? Number(a.name.startsWith(OHNE)) - Number(b.name.startsWith(OHNE)) : 0) || a.name.localeCompare(b.name, 'de', { numeric: true }));
    const kennungen = an.map(m => new Set(u.szene.von(m).map(t => m.guid(t.id))));
    const doppelt = kennungen.some((a, i) => kennungen.slice(i + 1).some(b => [...a].filter(x => b.has(x)).length > a.size / 2));
    this.warnung.replaceChildren(...(doppelt ? [el('p', 'warnung', 'Zwei Fassungen desselben Modells sind eingeschaltet. Alles zählt doppelt. Schalte eine davon unter „Aufbau“ aus.')] : []));
    this.zeichnen();
  }

  private einheit(g: IGruppe): Einheit {
    const gewaehlt = this.einheiten.get(g.name);
    if (gewaehlt) {
      return gewaehlt;
    }
    const arten = new Set([...g.klassen].map(ueblich)), e = arten.size === 1 ? [...arten][0] : 'm³', da = (x: Einheit) => g.masse.some(m => m.wert[x] !== undefined);
    return da(e) ? e : da('m³') ? 'm³' : 'Stück';
  }
  private zeile(g: IGruppe): { e: Einheit; menge: number; fehlt: number; gerechnet: number; preis: number | undefined } {
    const e = this.einheit(g), da = g.masse.filter(m => m.wert[e] !== undefined);
    return { e, menge: da.reduce((s, m) => s + m.wert[e]!, 0), fehlt: g.masse.length - da.length, gerechnet: e === 'm³' ? da.filter(m => m.gerechnet).length : 0, preis: this.preise[`${g.name}|${e}`] };
  }

  private zeichnen(): void {
    if (!this.gruppen.length) {
      return this.inhalt.replaceChildren(satz('Keine Bauteile.'));
    }
    const summe = el('td', 'zahl'), summieren = () => {
      const z = this.gruppen.map(g => this.zeile(g)), mit = z.filter(x => x.preis !== undefined);
      summe.textContent = euro(mit.reduce((s, x) => s + x.menge * x.preis!, 0));
      fuss.textContent = mit.length === z.length ? 'Summe' : `Summe (${mit.length} von ${menge(z.length, 'Gruppe', 'Gruppen')} mit Preis)`;
    }, fuss = el('td', '');
    fuss.colSpan = 5;
    const rumpf = el('tbody', '', ...this.gruppen.map(g => {
      const tr = el('tr'), bauen = () => {
        const { e, menge: m, fehlt, gerechnet, preis } = this.zeile(g), wahl = el('select'), feld = el('input'), betrag = el('td', 'zahl');
        const rechnen = () => {
          const p = this.preise[`${g.name}|${e}`];
          betrag.textContent = p === undefined ? '' : euro(p * m);
          summieren();
        };
        wahl.append(...EINHEITEN.filter(x => x === e || g.masse.some(y => y.wert[x] !== undefined)).map(x => new Option(x, x)));
        wahl.value = e;
        wahl.setAttribute('aria-label', `Einheit für ${g.name}`);
        wahl.onchange = () => {
          this.einheiten.set(g.name, wahl.value as Einheit);
          bauen();
          tr.querySelector('select')!.focus();
        };
        Object.assign(feld, { inputMode: 'decimal', value: preis?.toLocaleString('de-DE', { useGrouping: false, maximumFractionDigits: 4 }) ?? '', placeholder: '€', size: 7 });
        feld.setAttribute('aria-label', `Preis je ${e} für ${g.name}`);
        feld.oninput = () => {
          const t = feld.value.trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'), p = t === '' ? NaN : Number(t), k = `${g.name}|${e}`;
          feld.setAttribute('aria-invalid', String(t !== '' && !(p >= 0)));
          p >= 0 ? (this.preise[k] = p) : delete this.preise[k];
          localStorage.setItem(PREISE, JSON.stringify(this.preise));
          rechnen();
        };
        tr.replaceChildren(el('td', '', knopf(g.name, () => this.u.hinsehen(g.masse.map(x => x.teil)), 'blatt', 'Im Modell zeigen')), el('td', 'zahl', zahl(g.masse.length)),
          el('td', 'zahl', zahl(m), ...(fehlt ? [el('small', 'warnung', `fehlt bei ${fehlt}`)] : []), ...(gerechnet ? [el('small', '', gerechnet === g.masse.length ? 'aus der Form' : `${gerechnet} aus der Form`)] : [])), el('td', '', wahl), el('td', '', feld), betrag);
        rechnen();
      };
      queueMicrotask(bauen);
      return tr;
    }), el('tr', 'summe', fuss, summe));
    const kopf = el('thead', '', el('tr', '', ...['Gruppe', 'Anzahl', 'Menge', 'Einheit', 'Preis je Einheit', 'Betrag'].map(x => {
      const th = el('th', 'fest', x);
      th.scope = 'col';
      return th;
    })));
    this.inhalt.replaceChildren(el('table', 'kosten', kopf, rumpf));
  }

  private async faerben(): Promise<void> {
    await this.arbeit;
    const folge = [...this.gruppen].sort((a, b) => b.masse.length - a.masse.length), rest = folge.splice(FARBEN.length);
    this.u.ergebnisFaerben({ titel: `Mengen nach ${this.nach.selectedOptions[0].text}`, gruppen: [...folge.map((g, i) => ({ name: g.name, farbe: FARBEN[i], teile: g.masse.map(m => m.teil) })), ...(rest.length ? [{ name: 'Übrige', farbe: '#6b6b73', teile: rest.flatMap(g => g.masse.map(m => m.teil)) }] : [])] });
  }

  private async csv(): Promise<void> {
    await this.arbeit;
    alsCsv('Mengen und Kosten.csv', [['Gruppe', 'Anzahl', 'Menge', 'Einheit', 'Preis je Einheit in EUR', 'Betrag in EUR', 'Menge fehlt bei'], ...this.gruppen.map(g => {
      const z = this.zeile(g);
      return [g.name, g.masse.length, Math.round(z.menge * 1000) / 1000, z.e, z.preis ?? '', z.preis === undefined ? '' : Math.round(z.preis * z.menge * 100) / 100, z.fehlt];
    })]);
  }
}
