/** Linke Seite „Aufbau“: offene Modelle, Gliederung nach Geschoss oder Bauteilart, Suche */
import { einzahl, groesse, mehrzahl, menge } from './begriffe.ts';
import type { IKnoten, Modell } from './lesen.ts';
import { bildknopf, bildreihe, bildtaste, el, knopf, kopfzeile, portionsweise, satz, taste } from './oberflaeche.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

/** Ein Ast, der sich erst beim Aufklappen füllt */
interface IAst extends HTMLDetailsElement {
  teile: Set<ITeil>;
  fuellen(): void;
}

export class Aufbau {
  readonly node = el('section', 'tafel');
  private nach: 'geschoss' | 'art' = 'geschoss';
  private suche = el('input');
  private modelle = el('div', 'modelle');
  private baum = el('div', 'baum');
  private treffer = el('div', 'baum');
  private uhr = 0;

  constructor(private u: Umgebung, oeffnen: () => void, private schliessen: (m: Modell) => void) {
    const { suche } = this;
    Object.assign(suche, { type: 'search', placeholder: 'Bauteil suchen', autocomplete: 'off' });
    suche.setAttribute('aria-label', 'Bauteil suchen: Name, Bauteilart oder GlobalId');
    suche.addEventListener('input', () => {
      clearTimeout(this.uhr);
      this.uhr = window.setTimeout(() => this.suchen(), 150);
    });
    const nach = bildreihe('Gliederung', [['geschoss', 'haus', 'Nach Geschoss'], ['art', 'aufbau', 'Nach Bauteilart']], this.nach, w => {
      this.nach = w;
      this.bauen();
    });
    this.node.append(kopfzeile('Aufbau', '', bildtaste('plus', 'Modell hinzufügen', oeffnen, 'Mehrere Modelle liegen übereinander, zum Beispiel Architektur und Tragwerk. Dateien kannst du auch ins Fenster ziehen.')), this.modelle, el('div', 'suchzeile', suche, nach), this.treffer, this.baum);
    u.bei(['modelle'], () => this.bauen());
    u.bei(['sicht'], () => this.augen());
    u.bei(['auswahl'], () => this.markieren());
  }

  private bauen(): void {
    const { u } = this;
    this.modelle.replaceChildren(...u.modelle.map(m => {
      const auge = this.auge(m.an, `${m.name} ${m.an ? 'ausblenden' : 'einblenden'}`, () => u.schalten(m, !m.an));
      return el('div', 'zeile', el('span', 'name', el('strong', '', m.name), el('small', '', `${menge(u.szene.von(m).length, 'Bauteil', 'Bauteile')}, ${groesse(m.datei.size)}`)), auge,
        bildknopf('beenden', `${m.name} schließen`, () => this.schliessen(m), 'Modell schließen. Die Datei auf deinem Computer bleibt.'));
    }));
    const mehrere = u.modelle.length > 1;
    this.baum.replaceChildren(...(this.nach === 'art' ? this.nachArt(u.teile) : u.modelle.filter(m => m.an).flatMap(m => {
      // Projekt und Grundstück haben fast nie eigene Bauteile, sie stehen deshalb in einer Zeile.
      const aeste = this.knoten(m, m.baum);
      return mehrere ? [this.ast(m.name, '', this.unter(m, m.baum), () => aeste, { modell: m, id: m.baum.id }, true)] : aeste;
    })));
    this.suchen();
    this.augen();
    this.markieren();
  }

  private unter(m: Modell, k: IKnoten): ITeil[] {
    return [...[k.id, ...k.teile].map(id => this.u.szene.teil(m, id)).filter(t => !!t), ...k.kinder.flatMap(x => this.unter(m, x))];
  }

  private knoten(m: Modell, k: IKnoten): HTMLElement[] {
    const teile = this.unter(m, k);
    if (!teile.length) {
      return k.id > 0 && k.klasse === 'IfcBuildingStorey' ? [this.leer(m, k)] : [];
    }
    const flach = !['IfcBuildingStorey', 'IfcSpace', ''].includes(k.klasse);
    const inhalt = () => [...k.kinder.flatMap(x => this.knoten(m, x)), ...this.nachArt(k.teile.map(id => this.u.szene.teil(m, id)!).filter(Boolean))];
    if (k.klasse === 'IfcSpace' && !k.teile.length && !k.kinder.length) {
      return [this.blatt(teile[0])];
    }
    return [this.ast(k.name || einzahl(k.klasse), k.klasse && k.klasse !== 'IfcBuildingStorey' ? einzahl(k.klasse) : '', teile, inhalt, k.id > 0 ? { modell: m, id: k.id } : undefined, flach)];
  }
  private leer(m: Modell, k: IKnoten): HTMLElement {
    return el('div', 'zeile', knopf(`${k.name} (leer)`, () => this.u.ansehen(m, k.id), 'blatt'));
  }

  private nachArt(teile: ITeil[]): HTMLElement[] {
    const je = new Map<string, ITeil[]>();
    teile.forEach(t => je.get(t.klasse)?.push(t) ?? je.set(t.klasse, [t]));
    return [...je].sort((a, b) => mehrzahl(a[0]).localeCompare(mehrzahl(b[0]), 'de')).map(([klasse, t]) => {
      const sortiert = [...t].sort((a, b) => this.name(a).localeCompare(this.name(b), 'de', { numeric: true }));
      return this.ast(mehrzahl(klasse), klasse, t, () => {
        const halter = el('div');
        portionsweise(halter, sortiert.length, i => this.blatt(sortiert[i]));
        return [halter];
      });
    });
  }

  private name = (t: ITeil): string => t.modell.nameVon(t.id) || `${einzahl(t.klasse)} ohne Namen`;

  private auge(an: boolean, name: string, tun: () => void): HTMLButtonElement {
    const k = bildknopf(an ? 'auge' : 'augezu', name, tun, an ? 'Ausblenden' : 'Einblenden', 'auge');
    k.dataset.an = String(an);
    return k;
  }

  private ast(name: string, zusatz: string, teile: ITeil[], inhalt: () => HTMLElement[], objekt?: { modell: Modell; id: number }, offen = false): HTMLElement {
    const d = el('details') as IAst;
    const kopf = el('summary', '', el('span', 'name', name, ...(zusatz ? [el('small', '', zusatz)] : [])), el('small', 'anzahl', teile.length.toLocaleString('de-DE')));
    d.teile = new Set(teile);
    d.fuellen = () => {
      if (d.childElementCount === 1) {
        d.append(el('div', 'darunter', ...inhalt()));
        this.augen(d);
      }
    };
    d.append(kopf);
    d.addEventListener('toggle', () => d.open && d.fuellen());
    if (offen) {
      d.fuellen();
      d.open = true;
    }
    if (objekt) {
      kopf.addEventListener('click', () => this.u.ansehen(objekt.modell, objekt.id));
    }
    const z = el('div', 'zeile', d, this.augeFuer(teile, name), objekt ? '' : bildknopf('zeiger', `Alle auswählen: ${name}`, () => this.u.waehlen(teile), `Alle ${teile.length.toLocaleString('de-DE')} auswählen`));
    return z;
  }

  private augeFuer(teile: ITeil[], name: string): HTMLButtonElement {
    const k = this.auge(true, name, () => this.u.zeigen(teile, k.dataset.an !== 'true'));
    (k as unknown as { teile: ITeil[] }).teile = teile;
    k.dataset.name = name;
    k.dataset.fuer = 'teile';
    return k;
  }

  private blatt(t: ITeil): HTMLElement {
    const k = knopf(this.name(t), () => undefined, 'blatt');
    k.addEventListener('click', e => this.u.waehlen([t], e.ctrlKey || e.metaKey || e.shiftKey));
    k.addEventListener('dblclick', () => this.u.hinsehen([t]));
    (k as unknown as { teil: ITeil }).teil = t;
    return el('div', 'zeile', k, this.augeFuer([t], this.name(t)));
  }

  /** Offene und geschlossene Augen nachziehen, ohne den Baum neu zu bauen */
  private augen(wo: HTMLElement = this.node): void {
    for (const k of wo.querySelectorAll<HTMLButtonElement>('[data-fuer=teile]')) {
      const an = (k as unknown as { teile: ITeil[] }).teile.some(t => !this.u.szene.verborgen.has(t));
      if (k.dataset.an !== String(an)) {
        k.dataset.an = String(an);
        k.querySelector('use')!.setAttribute('href', `#binf-symbol-${an ? 'auge' : 'augezu'}`);
        k.dataset.tipp = an ? 'Ausblenden' : 'Einblenden';
      }
      k.setAttribute('aria-label', `${k.dataset.name} ${an ? 'ausblenden' : 'einblenden'}`);
    }
  }

  /** Klappt den Baum bis zum gewählten Bauteil auf und rollt dorthin. */
  private markieren(): void {
    const { auswahl } = this.u;
    if (auswahl.length === 1 && this.node.offsetParent && !this.suche.value) {
      const hinab = (wo: HTMLElement): void => {
        for (const d of wo.querySelectorAll<IAst>(':scope > .zeile > details, :scope > div > .zeile > details')) {
          if (d.teile.has(auswahl[0])) {
            d.fuellen();
            d.open = true;
            return hinab(d.querySelector<HTMLElement>('.darunter')!);
          }
        }
      };
      hinab(this.baum);
    }
    const s = new Set(auswahl);
    let ziel: HTMLElement | null = null;
    for (const k of this.node.querySelectorAll<HTMLElement>('.blatt')) {
      const an = s.has((k as unknown as { teil: ITeil }).teil);
      k.setAttribute('aria-current', String(an));
      if (an && auswahl.length === 1) {
        ziel ??= k;
      }
    }
    if (ziel && ziel !== document.activeElement) {
      ziel.scrollIntoView({ block: 'nearest' });
    }
  }

  private suchen(): void {
    const text = this.suche.value.trim().toLowerCase();
    this.baum.hidden = !!text;
    this.treffer.hidden = !text;
    this.treffer.replaceChildren();
    if (!text) {
      return;
    }
    const da = this.u.teile.filter(t => [this.name(t), einzahl(t.klasse), mehrzahl(t.klasse), t.klasse, t.modell.guid(t.id)].some(x => x.toLowerCase().includes(text)));
    if (!da.length) {
      this.treffer.append(satz('Nichts gefunden. Gesucht wird in Namen, Bauteilarten und GlobalIds.'));
      return;
    }
    this.treffer.append(taste('zeiger', `${menge(da.length, 'Treffer', 'Treffer')} auswählen`, () => this.u.waehlen(da)));
    portionsweise(this.treffer, da.length, i => this.blatt(da[i]), 100);
    this.augen(this.treffer);
    this.markieren();
  }
}
