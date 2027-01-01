/**
 * Die Datenbank neben einer Lektion: alle Tabellen mit ihren Zeilen oder die Beziehungen. Nach jeder Anweisung ist zu
 * sehen, was sich geändert hat. Das Fenster für den Beamer zeigt dieselbe Ansicht.
 */
import { el, knopf } from './bau.ts';
import type { Datenbank } from './datenbank.ts';
import { diagramm } from './diagramm.ts';
import { fehlerZeigen, mehrzahl } from './ergebnis.ts';
import { raster } from './tabelle.ts';
import { type ITabelle, name, type Wert } from './texte.ts';
import { vergleichen } from './wechsel.ts';

export type Sicht = 'tabellen' | 'beziehungen' | 'aus';
/** Mehr Zeilen stehen in der eigenen Ansicht der Datei. */
const HOECHSTENS = 50;
type Stand = Map<string, { k: string; werte: Wert[] }[]>;

/** Breite Tabellen werden etwas kleiner, damit alle Spalten zu sehen sind. Der Rest rollt. */
function einpassen(flaeche: HTMLElement): void {
  for (const t of flaeche.querySelectorAll<HTMLElement>('.binf-sql-raster table')) {
    t.style.zoom = '1';
    const passt = t.parentElement!.clientWidth / t.offsetWidth;
    t.style.zoom = String(passt < 1 ? Math.max(0.75, Math.floor(passt * 100) / 100) : 1);
  }
}

export class Bild {
  readonly node = el('aside', 'binf-db');
  sicht: Sicht = 'tabellen';
  private breit = false;
  private zu = new Set<string>();
  private reiter = el('div', 'binf-db-reiter');
  private flaeche = el('div', 'binf-db-flaeche');
  private stand: Stand | null = null;
  private durchgang = 0;
  /** Solange eine Zelle rechnet, bleibt die Ansicht stehen. Zwischenstände würden nur flackern. */
  ruhe = false;
  /** Stellt den Stand vor dem Schritt wieder her */
  zurueck: (() => unknown) | null = null;
  /** Wird gerufen, wenn jemand die Ansicht wechselt */
  geschaltet: (() => void) | null = null;

  constructor(private db: Datenbank, private titel: string, private halter: HTMLElement, private oeffnen: () => unknown) {
    this.node.setAttribute('aria-label', 'Datenbank');
    this.node.append(this.reiter, this.flaeche);
    // Klicks und Tasten hier meinen nicht das Notebook.
    for (const art of ['mousedown', 'keydown', 'dblclick', 'contextmenu'] as const) {
      this.node.addEventListener(art, e => e.stopPropagation());
    }
    halter.append(this.node);
    new ResizeObserver(() => einpassen(this.flaeche)).observe(this.flaeche);
    this.zeigen('tabellen');
  }

  zeigen(sicht: Sicht): void {
    this.sicht = sicht;
    this.node.dataset.sicht = sicht;
    this.halter.dataset.datenbank = sicht === 'aus' ? 'aus' : this.breit ? 'breit' : 'an';
    const reiter = (id: Sicht, text: string, hilfe: string) => {
      const k = knopf(text, hilfe, () => this.zeigen(id));
      k.setAttribute('aria-pressed', String(id === sicht));
      return k;
    };
    this.reiter.replaceChildren(...(sicht === 'aus'
      ? [knopf('Datenbank', 'Zeigt die Tabellen und Beziehungen', () => this.zeigen('tabellen'), 'binf-db-auf', 'tabelle')]
      : [el('strong', '', this.titel), reiter('tabellen', 'Tabellen', 'Alle Tabellen mit ihren Zeilen'), reiter('beziehungen', 'Beziehungen', 'Wie die Tabellen zusammenhängen'),
        el('span', 'binf-db-rechts',
          knopf(this.breit ? 'Schmaler' : 'Breiter', this.breit ? 'Mehr Platz für SQL' : 'Mehr Platz für die Datenbank', () => {
            this.breit = !this.breit;
            this.zeigen(this.sicht);
          }),
          ...(this.zurueck ? [knopf('Zurücksetzen', 'Stellt die Datenbank wieder so her, wie sie vor diesem Schritt war', () => this.zurueck?.())] : []),
          knopf('Öffnen', 'Öffnet die Datenbank in einem eigenen Tab, dort kannst du Werte ändern', this.oeffnen),
          knopf('✕', 'Datenbank ausblenden', () => this.zeigen('aus')))]));
    void this.malen();
    this.geschaltet?.();
  }

  /** Der Vergleich beginnt neu, zum Beispiel nach dem Zurücksetzen. */
  vergessen(): void {
    this.stand = null;
  }

  private async lesen(t: ITabelle): Promise<{ k: string; werte: Wert[] }[]> {
    const mitRowid = !t.ansicht && t.rowid;
    const { ergebnisse, fehler } = await this.db.ausfuehren([{ sql: `SELECT ${mitRowid ? 'rowid, *' : '*'} FROM ${name(t.name)} LIMIT ${HOECHSTENS}`, von: 0 }], { still: true });
    if (fehler) {
      throw new Error(fehler.text);
    }
    return ergebnisse[0].zeilen.map(z => (mitRowid ? { k: String(z[0]), werte: z.slice(1) } : { k: z.map(String).join('\u0000'), werte: z }));
  }

  private async alle(): Promise<Stand> {
    const stand: Stand = new Map();
    for (const t of this.db.schema) {
      stand.set(t.name, await this.lesen(t));
    }
    return stand;
  }
  /** Ab jetzt zählt als Änderung, was neu dazukommt. */
  async merken(): Promise<void> {
    this.stand = await this.alle().catch(() => null);
  }

  /** Zeigt den jetzigen Stand und, was sich seit dem letzten Merken geändert hat */
  async malen(): Promise<void> {
    if (this.ruhe) {
      return;
    }
    const nummer = ++this.durchgang;
    const { db } = this;
    const inhalt: HTMLElement[] = [];
    if (db.problem) {
      inhalt.push(fehlerZeigen(db.problem, [], null, 0));
    } else if (!db.schema.length) {
      inhalt.push(el('p', 'binf-db-leer', 'Die Datenbank ist noch leer. Hier erscheinen die Tabellen, sobald es welche gibt.'));
    } else if (this.sicht === 'beziehungen') {
      const ohne = db.schema.every(t => !t.verweise.length);
      inhalt.push(el('div', 'binf-sql-diagramm', diagramm(db.schema, () => this.zeigen('tabellen'))),
        el('p', '', ohne ? 'Noch keine Beziehungen. Eine entsteht, wenn beim Anlegen REFERENCES oder FOREIGN KEY dabeisteht.' : 'Der Pfeil führt vom Fremdschlüssel (FK) zu der Zeile, die er meint.'));
    } else if (this.sicht === 'tabellen') {
      const neu = await this.alle().catch(() => null);
      if (!neu || nummer !== this.durchgang) {
        return; // Gerade geändert, der nächste Durchgang kommt schon.
      }
      // Gelöschte Tabellen verschwinden, alles andere steht in der Reihenfolge, in der es entstanden ist.
      inhalt.push(...db.schema.filter(t => neu.has(t.name)).map(t => this.tabelle(t, neu.get(t.name)!, this.stand ? this.stand.get(t.name) ?? [] : undefined)));
    }
    const { scrollTop } = this.flaeche;
    this.flaeche.replaceChildren(...inhalt);
    einpassen(this.flaeche);
    this.flaeche.scrollTop = scrollTop;
    const neues = this.flaeche.querySelectorAll('[data-art]');
    neues[neues.length - 1]?.scrollIntoView({ block: 'nearest' });
    neues[0]?.scrollIntoView({ block: 'nearest' });
  }

  private tabelle(t: ITabelle, jetzt: { k: string; werte: Wert[] }[], vorher?: { k: string; werte: Wert[] }[]): HTMLElement {
    const zeilen = vergleichen(vorher, jetzt);
    const offen = !this.zu.has(t.name);
    const kopf = knopf('', offen ? 'Zeilen verbergen' : 'Zeilen zeigen', () => {
      this.zu[offen ? 'add' : 'delete'](t.name);
      void this.malen();
    }, 'binf-db-kopf');
    kopf.setAttribute('aria-expanded', String(offen));
    const teil = el('section', '', el('h3', '', t.name, el('small', '', t.ansicht ? 'Ansicht' : mehrzahl(t.zeilen ?? jetzt.length, 'Zeile', 'Zeilen')), kopf));
    kopf.textContent = offen ? '▾' : '▸';
    kopf.setAttribute('aria-label', `${t.name}: ${kopf.title}`);
    if (offen) {
      const gitter = raster(t.spalten.map(s => s.name), zeilen.map(z => z.werte), {
        typen: t.spalten.map(s => {
          const fremd = t.verweise.find(v => v.von.toLowerCase() === s.name.toLowerCase());
          return [s.typ, s.schluessel ? 'PK' : '', fremd ? `FK → ${fremd.tabelle}` : ''].filter(Boolean).join(' · ');
        })
      });
      [...gitter.querySelectorAll<HTMLElement>('tbody tr')].forEach((tr, i) => {
        const { art, anders } = zeilen[i];
        if (art !== 'gleich') {
          tr.dataset.art = art;
          tr.title = { neu: 'Neue Zeile', anders: 'Geänderte Zeile', weg: 'Gelöschte Zeile' }[art];
          anders.forEach(s => tr.children[s].classList.add('binf-db-anders'));
        }
      });
      teil.append(gitter);
      if ((t.zeilen ?? 0) > HOECHSTENS) {
        teil.append(el('p', '', `Hier stehen die ersten ${HOECHSTENS} Zeilen.`));
      }
    }
    return teil;
  }
}
