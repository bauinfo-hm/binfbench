/** Programmierfenster: Zellen wie in Jupyter, Python mit IfcOpenShell direkt am geöffneten Modell. Ergebnisse zeigt das Modul „viewer“ im Bild. */
import { erklaeren, type IErklaerung } from '../../extensions/hilfe/src/fehlertexte.ts';
import { ANFANGS_AUS, groesse } from './begriffe.ts';
import { bildknopf, bildtaste, dateiWaehlen, el, fragen, hinweis, knopf, kopfzeile, menue, satz, speichern, symbol, taste } from './oberflaeche.ts';
import { editor, type IEditor } from './python/editor.ts';
import { Python } from './python/python.ts';
import type { Ausgabe } from './python/rechner.ts';
import type { ITeil } from './szene.ts';
import { gesaeubert, markdown } from './text.ts';
import type { Umgebung } from './umgebung.ts';

const MERKER = 'binf-ifc-programm';
export type Art = 'code' | 'text';
export interface IZelle {
  art: Art;
  quelle: string;
  aus: Ausgabe[];
  nr: number;
  lage: '' | 'wartet' | 'rechnet' | 'gut' | 'fehler';
  knoten: HTMLElement;
  editor?: IEditor;
}
/** Zum Anfangen ohne leeres Blatt. MODELL wird durch den Namen der geöffneten Datei ersetzt. */
const ANFANG = `import ifcopenshell
import viewer

modell = ifcopenshell.open("MODELL")
waende = modell.by_type("IfcWall")

print(len(waende), "Wände")
viewer.faerben(waende, "blau")`;
const BAUSTEINE: [wort: string, code: string][] = [
  ['Modell öffnen', 'import ifcopenshell\nimport viewer\n\nmodell = ifcopenshell.open("MODELL")'],
  ['Bauteile einer Art holen', 'fenster = modell.by_type("IfcWindow")\nfor f in fenster:\n    print(f.Name)'],
  ['Angeklickte Bauteile holen', 'gewaehlt = viewer.auswahl(modell)\ngewaehlt'],
  ['Eigenschaften lesen', 'import ifcopenshell.util.element as element\n\nwand = modell.by_type("IfcWall")[0]\nelement.get_psets(wand)'],
  ['Geschoss und Material', 'import ifcopenshell.util.element as element\n\nwand = modell.by_type("IfcWall")[0]\nprint(element.get_container(wand).Name)\nprint(element.get_material(wand))'],
  ['Nach einem Wert einfärben', 'import ifcopenshell.util.element as element\n\nviewer.faerben_nach(modell.by_type("IfcWall"), lambda w: element.get_pset(w, "Pset_WallCommon", "LoadBearing"))'],
  ['Bauteile beschriften', 'viewer.beschriften(modell.by_type("IfcWall"), lambda w: w.Name)'],
  ['Tabelle mit pandas', 'import pandas as pd\n\npd.DataFrame([{"Name": w.Name, "Typ": w.is_a()} for w in modell.by_type("IfcWall")])'],
  ['Eigenschaft ändern und speichern', 'import ifcopenshell.api.pset\n\nwand = modell.by_type("IfcWall")[0]\npset = ifcopenshell.api.pset.add_pset(modell, product=wand, name="Pset_WallCommon")\nifcopenshell.api.pset.edit_pset(modell, pset=pset, properties={"FireRating": "F90"})\nmodell.write("geaendert.ifc")']
];
/** Die Übungen liegen als Notebooks in public/uebungen. Sie gehen auch in der Programmierumgebung auf, nur ohne das Bild. */
export const UEBUNGEN: [datei: string, titel: string][] = [
  ['1-bauteile-finden.ipynb', '1 Bauteile finden und zeigen'], ['2-eigenschaften-lesen.ipynb', '2 Eigenschaften lesen'], ['3-mengen-auswerten.ipynb', '3 Mengen auswerten'],
  ['4-eigene-pruefregel.ipynb', '4 Eine eigene Prüfregel schreiben'], ['5-modell-aendern.ipynb', '5 Das Modell ändern']
];
/** Fehler, die es nur mit IFC gibt. Alle anderen erklärt dieselbe Sammlung wie in der Programmierumgebung. */
function ifcFehler(meldung: string): IErklaerung | null {
  let t = meldung.match(/entity instance of type '(?:\w+\.)?(\w+)' has no attribute '(\w+)'/);
  if (t) {
    return { heisst: `Ein ${t[1]} hat kein Attribut „${t[2]}“.`, tipps: ['Groß und klein zählt: `Name` gibt es, `name` nicht.', 'Tipp nach dem Namen einen Punkt, dann schlägt der Editor vor, was es gibt.', 'Feuerwiderstand, U-Wert und Ähnliches sind keine Attribute. Sie stehen in Property Sets, du holst sie mit `element.get_pset(bauteil, "Pset_…", "…")`.'] };
  }
  t = meldung.match(/Entity with name '?(\w+)'? not found in schema '?(\w+)/i);
  return t && { heisst: `Die Klasse „${t[1]}“ gibt es in ${t[2]} nicht.`, tipps: ['IFC-Klassen beginnen mit Ifc und sind englisch, zum Beispiel IfcWall, IfcSlab oder IfcWindow.', 'Klick ein Bauteil im Modell an und schalte rechts „Namen aus IFC“ ein. Dort steht seine Klasse.'] };
}
const quelle = (x: unknown): string => (Array.isArray(x) ? x.join('') : String(x ?? ''));

export interface IRufe {
  oeffnen(dateien: { name: string; daten: Blob }[]): Promise<boolean>;
  dateien(liste: File[]): Promise<void>;
  beispiel(): Promise<boolean>;
}

export class Programm {
  readonly node = el('section', 'tafel programm');
  private zellen: IZelle[] = [];
  private name = 'Mein Programm';
  /** So kam das Programm herein. Ist es noch gleich, darf ein anderes es ohne Nachfrage ersetzen. */
  private rein = '';
  private liste = el('div', 'zellen');
  private stand = el('p', 'pystand');
  private titel = el('input', 'programmname');
  private halt: HTMLButtonElement;
  private zuletzt: IZelle | null = null;
  private schlange: Promise<unknown> = Promise.resolve();
  /** Hat der Code im Bild etwas verstellt? Dann räumt ein neues Programm das wieder auf. */
  private verstellt = false;
  private gruppen: { name: string; farbe: string; teile: ITeil[] }[] = [];
  private uhr = 0;
  readonly python: Python;

  constructor(private u: Umgebung, private r: IRufe) {
    this.python = new Python({ stand: t => (this.stand.textContent = t), bereit: () => undefined, viewer: b => this.viewer(b) }, () => u.modelle);
    this.stand.setAttribute('role', 'status');
    Object.assign(this.titel, { maxLength: 80 });
    this.titel.setAttribute('aria-label', 'Name des Programms');
    this.titel.addEventListener('input', () => {
      this.name = this.titel.value;
      this.merken();
    });
    this.halt = bildtaste('neustart', 'Python neu starten', () => this.anhalten(), 'Löscht alle Variablen. Dein Code bleibt.');
    const bausteine: HTMLButtonElement = bildtaste('einsetzen', 'Baustein einfügen', () => this.auswahl(bausteine, BAUSTEINE.map(([wort, code]) => ['code', wort, () => this.einsetzen(code)])), 'Fertige Zeilen für das, was man oft braucht');
    const mappe: HTMLButtonElement = bildtaste('dateien', 'Übungen und Dateien', () => this.auswahl(mappe, [
      ...UEBUNGEN.map(([d, t]) => ['aufgabe', t, () => void this.uebung(d, t)] as [string, string, () => unknown]), null, ['plus', 'Neues Programm', () => void this.neu()], ['einlesen', 'Datei öffnen (.ipynb, .py)', () => void this.waehlen()],
      ['sichern', 'Als Notebook speichern (.ipynb)', () => this.sichern()], ['code', 'Als Python-Datei speichern (.py)', () => this.sichern(true)]
    ]), 'Übungen, neues Programm, öffnen und speichern');
    this.node.append(
      kopfzeile('Programmieren', 'Hier schreibst du Python und arbeitest mit dem Modell, das gerade offen ist. `ifcopenshell` liest es, `viewer` zeigt Ergebnisse im Bild: einfärben, auswählen, beschriften. Umschalt und Eingabe führt eine Zelle aus. Alles läuft auf deinem Gerät.',
        mappe, bausteine, bildtaste('alle', 'Alles ausführen', () => this.alles(), 'Alle Zellen von oben nach unten'), this.halt),
      this.titel, this.stand, this.liste,
      el('div', 'leiste', taste('plus', 'Code', () => this.dazu('code'), 'Neue Zelle für Python'), taste('plus', 'Text', () => this.dazu('text'), 'Neue Zelle für Notizen und Überschriften'))
    );
    this.laden();
  }

  /** Läuft, wenn der Bereich aufgeht. Erst dann wird Python geladen. */
  gezeigt(): void {
    this.python.starten();
  }
  private auswahl(k: HTMLElement, eintraege: Parameters<typeof menue>[2]): void {
    const o = k.getBoundingClientRect();
    menue(o.left, o.bottom + 4, eintraege);
  }

  // ---- Was im Programm steht

  /** Was im Programm steht, als Liste für die KI und zum Merken */
  get inhalt(): { art: Art; quelle: string; aus: Ausgabe[]; dran: boolean }[] {
    return this.zellen.map(z => ({ art: z.art, quelle: z.quelle, aus: z.aus, dran: z === this.zuletzt }));
  }
  /** Zellen zählen für die KI ab 1, so wie in „inhalt“. */
  zelle(nr: number): IZelle | undefined {
    return this.zellen[nr - 1];
  }
  /** Legt eine Zelle an, ohne sie auszuführen und ohne jemandem den Cursor wegzunehmen. Gibt ihre Nummer zurück. */
  vonKi(art: Art, text: string, nach: number): number {
    const letzte = this.zellen.at(-1), leer = art === 'code' && !nach && letzte?.art === 'code' && !letzte.quelle.trim();
    const z = leer ? letzte! : this.anlegen(art, text, this.zellen[nach - 1]);
    leer && this.aendern(z, text);
    this.merken();
    z.knoten.scrollIntoView({ block: 'nearest' });
    return this.zellen.indexOf(z) + 1;
  }
  aendern(z: IZelle, text: string): void {
    z.quelle = text;
    z.editor ? (z.editor.text = text) : this.textzelle(z);
    this.merken();
  }
  private get kern(): string {
    return JSON.stringify(this.zellen.map(z => [z.art, z.quelle]));
  }
  private merken(): void {
    clearTimeout(this.uhr);
    this.uhr = window.setTimeout(() => {
      try {
        localStorage.setItem(MERKER, JSON.stringify({ name: this.name, rein: this.rein === this.kern, zellen: this.zellen.map(z => ({ art: z.art, quelle: z.quelle })) }));
      } catch (e) {
        console.warn(e); // voll oder gesperrt, dann eben nicht
      }
    }, 400);
  }
  private laden(): void {
    try {
      const g = JSON.parse(localStorage.getItem(MERKER) ?? 'null');
      if (g?.zellen?.length) {
        this.setzen(String(g.name), g.zellen.map((z: any) => [z.art === 'text' ? 'text' : 'code', String(z.quelle)]), !!g.rein);
        return;
      }
    } catch (e) {
      console.warn(e);
    }
    this.setzen('Mein Programm', [['code', this.mitModell(ANFANG)]]);
  }
  private mitModell(code: string): string {
    const m = this.u.modelle.find(x => x.an) ?? this.u.modelle[0];
    return code.replaceAll('MODELL', m ? this.python.nameVon(m) : 'beispielhaus.ifc');
  }
  private setzen(name: string, zellen: [Art, string][], rein = true): void {
    this.zellen.forEach(z => z.editor?.weg());
    this.verstellt && this.viewer({ befehl: 'zurueck' });
    this.zellen = [];
    this.liste.replaceChildren();
    this.titel.value = this.name = name;
    this.zuletzt = null;
    (zellen.length ? zellen : [['code', ''] as [Art, string]]).forEach(([art, q]) => this.anlegen(art, q));
    this.rein = rein ? this.kern : '';
    this.merken();
  }
  /** Fragt nur, wenn etwas verloren ginge. */
  private async darfWeg(): Promise<boolean> {
    return this.rein === this.kern || !this.zellen.some(z => z.quelle.trim()) || (await fragen('Programm ersetzen?', [`„${this.name}“ hast du verändert. Speichere es vorher als Notebook, wenn du es behalten willst.`], 'Ersetzen')) !== null;
  }
  private async neu(): Promise<void> {
    (await this.darfWeg()) && this.setzen('Mein Programm', [['code', this.mitModell(ANFANG)]]);
  }
  private async waehlen(): Promise<void> {
    const [d] = await dateiWaehlen('.ipynb,.py', false);
    d && await this.oeffnen(await d.text(), d.name);
  }
  private async uebung(datei: string, titel: string): Promise<void> {
    try {
      const a = await fetch(`uebungen/${datei}`);
      if (!a.ok) {
        throw new Error(String(a.status));
      }
      if (await this.oeffnen(await a.text(), datei, titel)) {
        this.u.modelle.some(m => m.name === 'beispielhaus.ifc') || await this.r.beispiel();
      }
    } catch (e) {
      console.warn(e);
      hinweis('Die Übung ließ sich nicht laden. Bist du online?');
    }
  }
  /** Öffnet ein Notebook oder eine Python-Datei. Ausgeführt wird dabei nichts, und alte Ausgaben bleiben weg. */
  async oeffnen(text: string, datei: string, titel = ''): Promise<boolean> {
    let zellen: [Art, string][];
    try {
      zellen = /\.py$/i.test(datei) ? [['code', text]] : (JSON.parse(text).cells as any[]).filter(c => ['code', 'markdown'].includes(c.cell_type)).map(c => [c.cell_type === 'code' ? 'code' : 'text', quelle(c.source)]);
    } catch {
      hinweis(`${datei} ist kein Notebook.`);
      return false;
    }
    if (!(await this.darfWeg())) {
      return false;
    }
    // Die Überschrift sagt mehr als ein Dateiname.
    this.setzen(titel || zellen.find(z => z[0] === 'text')?.[1].match(/^# +(.+)/)?.[1].slice(0, 80) || datei.replace(/\.(ipynb|py)$/i, ''), zellen);
    return true;
  }
  private sichern(py = false): void {
    const name = (this.name.trim() || 'Programm').replace(/[\\/:*?"<>|]/g, '_');
    if (py) {
      return speichern(`${name}.py`, new Blob([this.zellen.map(z => (z.art === 'code' ? z.quelle : z.quelle.split('\n').map(x => `# ${x}`.trimEnd()).join('\n'))).join('\n\n') + '\n'], { type: 'text/x-python' }));
    }
    const ausgabe = (a: Ausgabe, nr: number): object | null => {
      const daten = (x: object, art = 'display_data') => ({ output_type: art, data: x, metadata: {}, ...(art === 'execute_result' ? { execution_count: nr } : {}) });
      return a.was === 'text' || a.was === 'fehltext' ? { output_type: 'stream', name: a.was === 'text' ? 'stdout' : 'stderr', text: a.text } : a.was === 'wert' ? daten({ 'text/plain': a.text }, 'execute_result')
        : a.was === 'html' ? daten({ 'text/html': gesaeubert(a.text).innerHTML, 'text/plain': gesaeubert(a.text).textContent }, 'execute_result') : a.was === 'bild' ? daten({ 'image/png': a.daten })
          : a.was === 'fehler' ? { output_type: 'error', ename: a.art, evalue: a.meldung, traceback: [a.spur, `${a.art}: ${a.meldung}`].filter(Boolean) } : null;
    };
    const buch = {
      nbformat: 4, nbformat_minor: 5, metadata: { kernelspec: { name: 'python', display_name: 'Python', language: 'python' }, language_info: { name: 'python' } },
      cells: this.zellen.map((z, i) => ({ id: `zelle-${i + 1}`, metadata: {}, source: z.quelle, ...(z.art === 'code' ? { cell_type: 'code', execution_count: z.nr || null, outputs: z.aus.map(a => ausgabe(a, z.nr)).filter(Boolean) } : { cell_type: 'markdown' }) }))
    };
    speichern(`${name}.ipynb`, new Blob([JSON.stringify(buch, null, 1)], { type: 'application/x-ipynb+json' }));
    this.rein = this.kern;
    this.merken();
  }

  // ---- Zellen

  private anlegen(art: Art, text: string, nach?: IZelle): IZelle {
    const z: IZelle = { art, quelle: text, aus: [], nr: 0, lage: '', knoten: el('div', `zelle ${art}`) };
    z.knoten.tabIndex = -1;
    this.zellen.splice(nach ? this.zellen.indexOf(nach) + 1 : this.zellen.length, 0, z);
    nach ? nach.knoten.after(z.knoten) : this.liste.append(z.knoten);
    z.knoten.addEventListener('focusin', () => this.merkeZelle(z));
    art === 'code' ? this.codezelle(z) : this.textzelle(z);
    return z;
  }
  private merkeZelle(z: IZelle): void {
    if (this.zuletzt !== z) {
      this.zuletzt?.knoten.classList.remove('dran');
      this.zuletzt = z;
      z.knoten.classList.add('dran');
    }
  }
  private dazu(art: Art, nach?: IZelle, text = ''): IZelle {
    const z = this.anlegen(art, text, nach);
    this.merken();
    art === 'code' ? z.editor!.fokus() : this.schreiben(z);
    z.knoten.scrollIntoView({ block: 'nearest' });
    return z;
  }
  /** Ein Baustein kommt in die leere Zelle, in der man steht, sonst in eine neue darunter. */
  private einsetzen(code: string): void {
    this.neueZelle(this.mitModell(code)).editor!.fokus();
  }
  /** Auch für die KI: Code landet in einer eigenen Zelle und läuft nicht von selbst. */
  neueZelle(code: string): IZelle {
    const hier = this.zuletzt && this.zellen.includes(this.zuletzt) ? this.zuletzt : undefined;
    if (hier?.art === 'code' && !hier.quelle.trim()) {
      hier.editor!.text = code;
      return hier;
    }
    return this.dazu('code', hier, code);
  }

  private griffe(z: IZelle): HTMLElement {
    const schieben = (weg: 1 | -1) => {
      const i = this.zellen.indexOf(z), j = i + weg;
      if (this.zellen[j]) {
        [this.zellen[i], this.zellen[j]] = [this.zellen[j], this.zellen[i]];
        weg === 1 ? this.zellen[i].knoten.after(z.knoten) : this.zellen[i].knoten.before(z.knoten);
        this.merken();
      }
    };
    return el('div', 'zellgriffe', ...(z.art === 'text' ? [bildknopf('stift', 'Text bearbeiten', () => this.schreiben(z))] : []), bildknopf('auf', 'Nach oben', () => schieben(-1)), bildknopf('ab', 'Nach unten', () => schieben(1)),
      bildknopf('plus', 'Neue Zelle darunter', () => this.dazu('code', z)), bildknopf('loeschen', 'Zelle löschen', async () => {
        if (z.quelle.trim() && (await fragen('Zelle löschen?', ['Das lässt sich nicht zurücknehmen.'], 'Löschen')) === null) {
          return;
        }
        z.editor?.weg();
        z.knoten.remove();
        this.zellen.splice(this.zellen.indexOf(z), 1);
        this.zuletzt = null;
        this.zellen.length || this.anlegen('code', '');
        this.merken();
      }));
  }

  private codezelle(z: IZelle): void {
    z.editor = editor(z.quelle, this.python, {
      geaendert: text => {
        z.quelle = text;
        this.merken();
      },
      laufen: weiter => {
        void this.laufen(z);
        if (weiter) {
          const i = this.zellen.indexOf(z), n = this.zellen.slice(i + 1).find(x => x.art === 'code') ?? this.anlegen('code', '');
          n.editor!.fokus();
          n.knoten.scrollIntoView({ block: 'nearest' });
        }
      },
      nachbar: weg => {
        const n = this.zellen.slice(weg === 1 ? this.zellen.indexOf(z) + 1 : 0, weg === 1 ? undefined : this.zellen.indexOf(z)).filter(x => x.art === 'code').at(weg === 1 ? 0 : -1);
        n?.editor!.fokus();
        return !!n;
      }
    });
    const los = bildknopf('ausfuehren', 'Ausführen', () => this.laufen(z), 'Ausführen\nUmschalt und Eingabe', 'los');
    z.knoten.append(el('div', 'zellrand', los, el('small', 'nr')), el('div', 'zellmitte', z.editor.node, el('div', 'ausgaben')), this.griffe(z));
  }
  private textzelle(z: IZelle): void {
    const m = markdown(z.quelle || '_Leerer Text. Doppelklick zum Schreiben._');
    m.addEventListener('dblclick', () => this.schreiben(z));
    z.knoten.replaceChildren(m, this.griffe(z));
  }
  private schreiben(z: IZelle): void {
    const f = el('textarea');
    f.value = z.quelle;
    f.rows = Math.max(3, z.quelle.split('\n').length + 1);
    f.setAttribute('aria-label', 'Text mit Markdown');
    f.placeholder = '# Überschrift\nText, **fett**, `Code`';
    f.addEventListener('input', () => {
      z.quelle = f.value;
      this.merken();
    });
    const fertig = () => f.isConnected && this.textzelle(z);
    f.addEventListener('blur', fertig);
    f.addEventListener('keydown', e => {
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.shiftKey || e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        e.stopPropagation();
        f.blur();
      }
    });
    z.knoten.replaceChildren(f);
    f.focus();
  }

  // ---- Ausführen

  private lage(z: IZelle, lage: IZelle['lage']): void {
    z.lage = lage;
    z.knoten.dataset.lage = lage;
    z.knoten.querySelector('.nr')!.textContent = lage === 'wartet' ? 'wartet' : lage === 'rechnet' ? 'läuft' : z.nr ? `[${z.nr}]` : '';
    const laeuft = this.zellen.some(x => x.lage === 'rechnet' || x.lage === 'wartet');
    if (this.halt.classList.contains('haelt') !== laeuft) {
      const neu = laeuft ? bildtaste('anhalten', 'Anhalten', () => this.anhalten(), 'Bricht ab. Python startet neu, die Variablen sind danach weg.', 'haelt') : bildtaste('neustart', 'Python neu starten', () => this.anhalten(), 'Löscht alle Variablen. Dein Code bleibt.');
      this.halt.replaceWith(neu);
      this.halt = neu;
    }
  }
  private anhalten(): void {
    this.zellen.filter(z => z.lage === 'wartet').forEach(z => this.lage(z, ''));
    this.python.neustart();
  }
  async alles(): Promise<void> {
    const code = this.zellen.filter(z => z.art === 'code' && z.quelle.trim());
    code.forEach(z => this.lage(z, 'wartet'));
    for (const z of code) {
      if (z.lage !== 'wartet' || !(await this.laufen(z))) {
        break;
      }
    }
    code.filter(z => z.lage === 'wartet').forEach(z => this.lage(z, ''));
  }
  /** Eine nach der anderen, auch wenn jemand schnell hintereinander klickt. */
  laufen(z: IZelle): Promise<boolean> {
    if (z.lage === 'rechnet' || !z.quelle.trim()) {
      return Promise.resolve(true);
    }
    this.lage(z, 'wartet');
    const los = this.schlange.then(async () => {
      if (z.lage !== 'wartet' || !z.knoten.isConnected && !this.zellen.includes(z)) {
        return false;
      }
      const halter = z.knoten.querySelector<HTMLElement>('.ausgaben')!;
      z.aus = [];
      halter.replaceChildren();
      z.editor!.fehler(null);
      this.gruppen = [];
      this.lage(z, 'rechnet');
      const { nr, ende } = await this.python.laufen(z.quelle, this.u.auswahl.map(t => t.modell.guid(t.id)).filter(Boolean), a => this.ausgeben(z, halter, a)), gut = await ende;
      z.nr = nr;
      if (gut === null) {
        halter.append(el('p', 'hinweis', 'Angehalten. Die Variablen sind weg, führe die Zellen von oben noch einmal aus.'));
      }
      this.lage(z, gut ? 'gut' : 'fehler');
      return !!gut;
    });
    this.schlange = los.catch(() => undefined);
    return los;
  }

  private ausgeben(z: IZelle, halter: HTMLElement, a: Ausgabe): void {
    const letzte = z.aus.at(-1), text = a.was === 'text' || a.was === 'fehltext';
    if (text && letzte?.was === a.was) {
      // Wer in einer Endlosschleife druckt, soll trotzdem noch auf „Anhalten“ klicken können.
      if (letzte.text.length < 100_000) {
        letzte.text += a.text;
        halter.lastElementChild!.replaceChildren(...this.mitVerweisen(letzte.text.length < 100_000 ? letzte.text : `${letzte.text.slice(0, 100_000)}\n… Der Rest ist nicht mehr gezeigt.`));
      }
      return;
    }
    z.aus.push(a);
    if (a.was === 'html') {
      halter.append(gesaeubert(a.text));
    } else if (a.was === 'bild') {
      const b = el('img');
      Object.assign(b, { src: `data:image/png;base64,${a.daten}`, alt: 'Diagramm aus Python' });
      halter.append(b);
    } else if (a.was === 'fehler') {
      halter.append(this.fehler(z, a));
    } else if (a.was === 'datei') {
      halter.append(this.datei(a));
    } else {
      halter.append(el('pre', a.was, ...this.mitVerweisen(a.text)));
    }
  }
  private fehler(z: IZelle, a: Ausgabe & { was: 'fehler' }): HTMLElement {
    z.editor!.fehler(a.zeile);
    const e = ifcFehler(a.meldung) ?? erklaeren(a.art, a.meldung);
    return el('div', 'pyfehler', el('strong', '', `${a.art}${a.zeile ? ` in Zeile ${a.zeile}` : ''}`), ...(a.meldung ? [el('pre', '', a.meldung)] : []), satz(e.heisst),
      el('details', '', el('summary', '', 'Tipps'), el('ul', '', ...e.tipps.map(t => el('li', '', ...satz(t).childNodes))), ...(a.spur ? [el('pre', '', a.spur)] : [])));
  }
  private datei(a: Ausgabe & { was: 'datei' }): HTMLElement {
    const holen = async () => new Blob([await this.python.datei(a.name)]), ifc = /\.ifc$/i.test(a.name);
    return el('div', 'pydatei', symbol('dateien'), el('span', 'name', a.name, el('small', '', groesse(a.groesse))), ...(ifc ? [bildtaste('auge', 'Im Viewer öffnen', async () => {
      const alt = [...this.u.modelle], daten = await holen();
      this.u.szene.anheften('programm', []);
      this.u.einfaerben('');
      this.u.waehlen([]);
      if (await this.r.oeffnen([{ name: a.name, daten }])) {
        // Die Fassung davor liegt sonst genau auf derselben Stelle. Sie bleibt offen, zum Beispiel zum Vergleichen.
        const neu = this.u.modelle.find(m => !alt.includes(m)), projekt = neu?.guid(neu.baum.id);
        alt.filter(m => neu && m.an && m.guid(m.baum.id) === projekt).forEach(m => this.u.schalten(m, false));
      }
    }, 'Zeigt das geänderte Modell. Das alte wird nur ausgeblendet.')] : []), bildtaste('sichern', 'Speichern', async () => speichern(a.name, await holen()), 'Auf deinem Gerät ablegen'));
  }
  /** Aus #123=IfcWall('…' wird ein Link, der das Bauteil im Modell zeigt. */
  private mitVerweisen(text: string): (Node | string)[] {
    return text.split(/(#\d+=\s?Ifc\w+\('[\w$]{22}')/i).map((x, i) => {
      const t = i % 2 && x.match(/^(#\d+=\s?\w+)\('([\w$]{22})'/);
      if (!t) {
        return x;
      }
      const k = knopf(t[1], () => {
        const teile = this.teile([t[2]]);
        teile.length ? this.u.hinsehen(teile) : hinweis('Dafür gibt es im Modell nichts zu sehen.');
      }, 'verweis');
      k.dataset.tipp = 'Im Modell zeigen';
      return el('span', '', k, x.slice(t[1].length));
    });
  }

  // ---- Was das Modul „viewer“ im Bild tut

  private teile(ids: string[]): ITeil[] {
    const aus = new Set<ITeil>();
    for (const m of this.u.modelle.filter(x => x.an)) {
      for (const g of ids) {
        const id = m.idVon(g), t = id ? this.u.szene.teil(m, id) : undefined;
        t && aus.add(t);
      }
    }
    return [...aus];
  }
  private viewer(b: any): void {
    const { u } = this, teile = b.ids ? this.teile(b.ids) : [];
    /** Räume sind anfangs ausgeblendet. Wer sie einfärbt, will sie sehen. */
    const einblenden = (t: ITeil[]) => {
      const zu = t.filter(x => ANFANGS_AUS.has(x.klasse) && u.szene.verborgen.has(x));
      zu.length && u.zeigen(zu, true);
    };
    if (b.ids?.length && !teile.length) {
      return hinweis('Keins dieser Bauteile ist im geöffneten Modell zu sehen.');
    }
    if (b.befehl === 'nur' && !teile.length) {
      return hinweis('Die Liste ist leer, deshalb bleibt im Modell alles sichtbar.');
    }
    this.verstellt = b.befehl !== 'zurueck';
    if (b.befehl === 'faerben') {
      const neu = b.gruppen.map((g: any) => ({ name: g.name, farbe: g.farbe, teile: this.teile(g.ids) })), jetzt = new Set<ITeil>(neu.flatMap((g: any) => g.teile));
      // Ein Bauteil hat eine Farbe, und zwar die letzte.
      this.gruppen = [...this.gruppen.map(g => ({ ...g, teile: g.teile.filter(t => !jetzt.has(t)) })), ...neu];
      for (const g of this.gruppen.filter((x, i, l) => l.findIndex(y => y.name === x.name && y.farbe === x.farbe) < i)) {
        const erste = this.gruppen.find(x => x.name === g.name && x.farbe === g.farbe)!;
        erste.teile = erste.teile.concat(g.teile);
        this.gruppen.splice(this.gruppen.indexOf(g), 1);
      }
      einblenden([...jetzt]);
      u.ergebnisFaerben({ titel: this.name || 'Programm', gruppen: this.gruppen.filter(g => g.teile.length) });
    } else if (b.befehl === 'waehlen') {
      teile.length ? u.hinsehen(teile) : u.waehlen([]);
    } else if (b.befehl === 'nur') {
      u.nurZeigen(teile);
    } else if (b.befehl === 'aus') {
      u.zeigen(teile, false);
    } else if (b.befehl === 'ein') {
      b.ids ? u.zeigen(teile, true) : u.allesZeigen();
    } else if (b.befehl === 'text') {
      u.szene.anheften('programm', (b.schilder as [string, string][]).flatMap(([g, text]) => this.teile([g]).map(t => ({ knoten: el('div', 'schild', text.slice(0, 80)), punkt: u.szene.mitte(t) }))));
    } else if (b.befehl === 'zurueck') {
      this.gruppen = [];
      u.szene.anheften('programm', []);
      u.durchsehen(false);
      u.allesZeigen();
      u.einfaerben('');
      u.waehlen([]);
    }
  }
}
