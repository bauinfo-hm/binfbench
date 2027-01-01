/** Die Seite spricht über diese Klasse mit Python. Gestartet wird erst, wenn jemand das Programmierfenster öffnet. */
import type { Modell } from '../lesen.ts';
import type { Antwort, Auftrag, Ausgabe } from './rechner.ts';
import Rechner from './rechner.ts?worker';

export interface IRufe {
  stand(text: string): void;
  bereit(): void;
  viewer(befehl: any): void;
}
type OhneId = Auftrag extends infer A ? (A extends { id: number } ? Omit<A, 'id'> : never) : never;

/** Ein Name, den man in open("…") abtippen kann und der in keinem anderen Ordner landet */
export const dateiname = (name: string): string => name.replace(/[\\/:*?"<>|]/g, '_').replace(/\.(ifczip|zip)$/i, '.ifc');

export class Python {
  bereit = false;
  private arbeiter: Worker | null = null;
  private nr = 0;
  private wartet = new Map<number, (wert: any) => void>();
  private laeufe = new Map<number, { aus: (a: Ausgabe) => void; fertig: (gut: boolean | null) => void }>();
  private da = new Map<Modell, string>();
  private kette: Promise<unknown> = Promise.resolve();

  constructor(private rufe: IRufe, private modelle: () => Modell[]) {}

  get rechnet(): boolean {
    return this.laeufe.size > 0;
  }

  starten(): void {
    if (this.arbeiter) {
      return;
    }
    const w = (this.arbeiter = new Rechner());
    w.onmessage = ({ data: a }: MessageEvent<Antwort>) => w === this.arbeiter && this.an(a);
    w.onerror = e => w === this.arbeiter && this.an({ art: 'kaputt', text: e.message });
    this.sende({ art: 'start', basis: new URL('../', document.baseURI).href });
  }
  /** Anders lässt sich Python im Browser nicht unterbrechen. Die Variablen sind danach weg. */
  neustart(): void {
    this.arbeiter?.terminate();
    this.arbeiter = null;
    this.bereit = false;
    this.da.clear();
    this.wartet.forEach(f => f(''));
    this.wartet.clear();
    const offen = [...this.laeufe.values()];
    this.laeufe.clear();
    offen.forEach(l => l.fertig(null));
    this.starten();
  }

  private sende(a: Auftrag, mit: Transferable[] = []): void {
    this.arbeiter?.postMessage(a, mit);
  }
  private an(a: Antwort): void {
    if (a.art === 'stand') {
      this.rufe.stand(a.text);
    } else if (a.art === 'bereit') {
      this.bereit = true;
      this.rufe.stand('');
      this.rufe.bereit();
    } else if (a.art === 'kaputt') {
      this.arbeiter?.terminate();
      this.arbeiter = null;
      this.bereit = false;
      const offen = [...this.laeufe.values()];
      this.laeufe.clear();
      offen.forEach(l => l.fertig(null));
      this.rufe.stand('Python ließ sich nicht laden. Bist du online? Lade die Seite neu und versuch es noch einmal.');
    } else if (a.art === 'aus') {
      this.laeufe.get(a.id)?.aus(a.aus);
    } else if (a.art === 'viewer') {
      this.rufe.viewer(JSON.parse(a.befehl));
    } else if (a.art === 'fertig') {
      const l = this.laeufe.get(a.id);
      this.laeufe.delete(a.id);
      l?.fertig(a.gut);
    } else {
      this.wartet.get(a.id)?.(a.wert);
      this.wartet.delete(a.id);
    }
  }

  /** Die geöffneten Modelle liegen für Python als Dateien bereit. Python liest selbst, was im Viewer zu sehen ist. */
  private async bringen(): Promise<void> {
    const jetzt = this.modelle(), weg = [...this.da].filter(([m]) => !jetzt.includes(m)), neu = jetzt.filter(m => !this.da.has(m));
    if (!weg.length && !neu.length) {
      return;
    }
    weg.forEach(([m]) => this.da.delete(m));
    const { unwrapIfcZip } = await import('@ifc-lite/parser');
    const modelle = await Promise.all(neu.map(async m => ({ name: this.nameVon(m), daten: new Uint8Array(await unwrapIfcZip(await m.datei.arrayBuffer())) })));
    neu.forEach((m, i) => this.da.set(m, modelle[i].name));
    this.sende({ art: 'modelle', modelle, weg: weg.map(x => x[1]).filter(n => ![...this.da.values()].includes(n)) }, modelle.map(m => m.daten.buffer));
  }
  /** Zwei Modelle können gleich heißen, etwa zwei Fassungen. Das zweite bekommt eine Nummer. */
  nameVon(m: Modell): string {
    const alle = this.modelle(), name = dateiname(m.name), nr = alle.slice(0, alle.indexOf(m)).filter(x => dateiname(x.name) === name).length;
    return nr ? name.replace(/(\.ifc)?$/i, `_${nr + 1}.ifc`) : name;
  }

  /** Gibt true zurück, wenn der Code durchlief, false bei einem Fehler, null, wenn Python neu gestartet wurde. */
  async laufen(code: string, auswahl: string[], aus: (a: Ausgabe) => void): Promise<{ nr: number; ende: Promise<boolean | null> }> {
    this.starten();
    const nr = ++this.nr, ende = new Promise<boolean | null>(fertig => this.laeufe.set(nr, { aus, fertig }));
    await (this.kette = this.kette.then(() => this.bringen()).catch(e => console.error(e)));
    this.laeufe.has(nr) && this.sende({ art: 'lauf', id: nr, code, auswahl });
    return { nr, ende };
  }
  private async frage(a: OhneId): Promise<any> {
    if (!this.bereit) {
      return '';
    }
    const id = -++this.nr;
    return new Promise(f => {
      this.wartet.set(id, f);
      this.sende({ ...a, id } as Auftrag);
    });
  }
  /** Solange eine Zelle rechnet, gibt es keine Vorschläge. Sie kämen erst danach. */
  ergaenzen = async (code: string, zeile: number, spalte: number): Promise<{ laenge: number; liste: { label: string; type: string }[] } | null> =>
    this.rechnet ? null : JSON.parse((await this.frage({ art: 'ergaenzen', code, zeile, spalte })) || 'null');
  erklaeren = async (code: string, zeile: number, spalte: number): Promise<string> => (this.rechnet ? '' : this.frage({ art: 'erklaeren', code, zeile, spalte }));
  datei = async (name: string): Promise<Uint8Array<ArrayBuffer>> => this.frage({ art: 'datei', name });
}
