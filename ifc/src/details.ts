/** Rechte Seite: alles, was die Datei über das gewählte Bauteil weiß */
import { deutsch, einzahl, erklaerung, mehrzahl, menge } from './begriffe.ts';
import type { ISatz, Modell } from './lesen.ts';
import { bildknopf, el, hinweis, knopf, satz } from './oberflaeche.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';
import { dateizeilen } from './zeilen.ts';

const ART: Record<ISatz['art'], string> = { eigenschaften: 'Eigenschaften', typ: 'Eigenschaften vom Typ', mengen: 'Mengen' };
/** Zugeklappte Sätze bleiben beim nächsten Bauteil zu. */
const zu = new Set<string>();
let zeilenOffen = false;

export class Details {
  readonly node = el('aside', 'details');

  constructor(private u: Umgebung, /** Was sich gegenüber der anderen Fassung geändert hat */ private geaendert: (t: ITeil) => string[] | null) {
    this.node.setAttribute('aria-label', 'Eigenschaften');
    this.node.tabIndex = -1;
    u.bei(['auswahl', 'modelle'], () => this.zeigen());
    this.zeigen();
  }

  private zeigen(): void {
    const { auswahl, objekt, modelle } = this.u;
    const da = auswahl.length > 0 || !!objekt;
    document.body.classList.toggle('mit-details', da);
    if (!modelle.length) {
      return this.node.replaceChildren();
    }
    const kopf = (titel: string) => el('header', '', el('h2', '', titel), bildknopf('beenden', 'Auswahl aufheben', () => this.u.waehlen([]), 'Auswahl aufheben'));
    if (!da) {
      this.node.replaceChildren(el('h2', '', 'Eigenschaften'), satz('Klick auf ein Bauteil im Modell oder links im Aufbau. Hier steht dann, was die Datei darüber weiß.'),
        satz('**Mehrere auswählen:** Strg oder ⌘ halten und klicken.'), satz('**Drehen:** ziehen. **Verschieben:** rechte Maustaste oder zwei Finger. **Zoomen:** Mausrad oder zwei Finger. Ein Doppelklick holt ein Bauteil heran.'));
    } else if (auswahl.length > 1) {
      const je = new Map<string, number>();
      auswahl.forEach(t => je.set(t.klasse, (je.get(t.klasse) ?? 0) + 1));
      this.node.replaceChildren(kopf(`${menge(auswahl.length, 'Bauteil', 'Bauteile')} gewählt`), this.tabelle([...je].sort((a, b) => b[1] - a[1]).map(([k, n]) => [mehrzahl(k), k, String(n)])),
        satz('Längen, Flächen und Volumen dazu stehen unter „Liste“.'));
    } else {
      const { modell, id } = auswahl[0] ?? objekt!;
      this.node.replaceChildren(kopf(modell.nameVon(id) || (id > 0 ? `${einzahl(modell.klasseVon(id))} ohne Namen` : modell.name)), ...this.neues(auswahl[0]), ...(id > 0 ? this.eins(modell, id) : []));
    }
    this.node.scrollTop = 0;
  }

  /** Die Zeilen der Datei selbst. Gesucht wird erst beim Aufklappen. */
  private datei(m: Modell, id: number): HTMLElement {
    const d = el('details', 'datei', el('summary', '', el('span', 'name', 'So steht es in der Datei'), el('small', '', `#${id}`)));
    d.addEventListener('toggle', () => {
      zeilenOffen = d.open;
      if (d.open && d.childElementCount < 2) {
        d.append(dateizeilen(m, id));
      }
    });
    d.open = zeilenOffen;
    return d;
  }

  private neues(t?: ITeil): HTMLElement[] {
    const was = t && this.geaendert(t);
    return was ? [el('div', 'geaendert', el('strong', '', 'Im Vergleich der Fassungen'), ...was.map(x => el('p', '', x)))] : [];
  }

  private tabelle(zeilen: [name: string, original: string, wert: string, knopf?: HTMLElement][]): HTMLElement {
    return el('dl', '', ...zeilen.flatMap(([name, original, wert, k]) => [el('dt', '', name, ...(original && original !== name ? [el('small', '', original)] : [])), el('dd', '', wert, ...(k ? [k] : []))]));
  }

  private eins(m: Modell, id: number): HTMLElement[] {
    const klasse = m.klasseVon(id), guid = m.guid(id), e = erklaerung(klasse);
    const oben: [string, string, string, HTMLElement?][] = [['Bauteilart', klasse, einzahl(klasse)]];
    const dazu = (name: string, original: string, wert: string, k?: HTMLElement) => wert && oben.push([name, original, wert, k]);
    dazu('Geschoss', '', m.geschoss(id));
    dazu('Typ', '', m.typ(id));
    dazu('Genauere Art', 'PredefinedType', m.vordefiniert(id));
    dazu('Material', '', m.material(id));
    if (this.u.modelle.length > 1) {
      dazu('Modell', '', m.name);
    }
    dazu('Eindeutige Kennung', 'GlobalId', guid, bildknopf('kopieren', 'GlobalId kopieren', () => navigator.clipboard.writeText(guid).then(() => hinweis('GlobalId kopiert.', 2500), () => hinweis('Kopieren geht in diesem Browser nicht. Markiere die Kennung und kopiere sie selbst.')), 'GlobalId kopieren'));
    const saetze = m.saetze(id);
    return [...(e ? [el('p', 'erklaerung', e)] : []), this.tabelle(oben), ...saetze.map(s => {
      const d = el('details', '', el('summary', '', el('span', 'name', s.name), el('small', '', ART[s.art])), this.tabelle(s.werte.map(w => [deutsch(w.name) || w.name, w.name, w.wert])));
      d.open = !zu.has(s.name);
      d.addEventListener('toggle', () => (d.open ? zu.delete(s.name) : zu.add(s.name)));
      return d;
    }), ...(saetze.length || this.u.objekt ? [] : [satz('Zu diesem Bauteil stehen keine Eigenschaften in der Datei. Oft fehlt beim Exportieren der Haken bei den „Property Sets“.')]),
    this.datei(m, id), ...(saetze.length > 3 ? [knopf('Alle zuklappen', () => this.node.querySelectorAll<HTMLDetailsElement>('details:not(.datei)').forEach(d => (d.open = false)), 'mehr')] : [])];
  }
}
