import type { Contents } from '@jupyterlab/services';
import { ISignal, Signal } from '@lumino/signaling';

import type { Auftrag, ILauf } from './arbeiter.ts';
import type { ITabelle } from './texte.ts';
import { alsSQL } from './tinydb.ts';

type Bytes = Uint8Array<ArrayBuffer>;

export const ABGEBROCHEN = 'Die Abfrage wurde abgebrochen. Die Datenbank hat den Stand von davor.';
const GRENZE = 1000;
/** So viel Speicher dürfen die Fassungen zum Zurücknehmen belegen. */
const VERLAUF_BYTES = 60_000_000;

async function lesen(contents: Contents.IManager, pfad: string): Promise<{ bytes: Bytes; stand: string }> {
  const modell = await contents.get(pfad, { content: true });
  const bytes =
    modell.format === 'base64'
      ? Uint8Array.from(atob((modell.content as string).replace(/\s/g, '')), z => z.charCodeAt(0))
      : new TextEncoder().encode(typeof modell.content === 'string' ? modell.content : modell.content ? JSON.stringify(modell.content) : '');
  return { bytes, stand: modell.last_modified };
}

export async function schreiben(contents: Contents.IManager, pfad: string, bytes: Uint8Array): Promise<string> {
  let roh = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    roh += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  const modell = await contents.save(pfad, { type: 'file', format: 'base64', name: pfad.split('/').pop()!, path: pfad, content: btoa(roh) });
  return modell.last_modified;
}

const offene = new Map<string, Datenbank>();

/**
 * Eine geöffnete Datenbankdatei. Alle Tabs mit derselben Datei teilen sie sich. Nach jeder abgeschlossenen Änderung
 * steht der neue Inhalt in der Datei. Hat inzwischen jemand anderes die Datei geändert, etwa Python, wird sie neu gelesen.
 */
export class Datenbank {
  static holen(contents: Contents.IManager, pfad: string): Datenbank {
    let db = offene.get(pfad);
    if (!db) {
      db = new Datenbank(contents, pfad);
      offene.set(pfad, db);
    }
    db.nutzer++;
    return db;
  }

  /** Zum Nachrechnen, ohne dass eine Datei entsteht */
  static imSpeicher(): Datenbank {
    let da = false;
    const contents = {
      fileChanged: new Signal<object, Contents.IChangedArgs>({}),
      get: async () => {
        if (!da) {
          throw new Error('Gibt es nicht');
        }
        return { last_modified: '1' };
      },
      save: async () => ((da = true), { last_modified: '1' }),
      delete: async () => void (da = false)
    };
    const db = new Datenbank(contents as unknown as Contents.IManager, '');
    db.nutzer = 1;
    return db;
  }

  readonly nurLesen: boolean;
  schema: ITabelle[] = [];
  transaktion = false;
  /** Fehler beim Öffnen */
  problem: string | null = null;
  /** Die Datei gibt es noch nicht. Sie entsteht mit der ersten Änderung. */
  neu = false;
  laeuft = false;

  private nutzer = 0;
  private worker: Worker | null = null;
  private nummer = 0;
  private wartend = new Map<number, { fertig: (wert: any) => void; schief: (fehler: Error) => void }>();
  private reihe: Promise<unknown> = Promise.resolve();
  private bytes: Bytes | null = null;
  private stand: string | null | undefined; // undefined: noch nie gelesen, null: Datei fehlt
  private verlauf: { bytes: Bytes | null; text: string }[] = [];
  private _geaendert = new Signal<this, void>(this);

  private constructor(readonly contents: Contents.IManager, public pfad: string) {
    this.nurLesen = pfad.toLowerCase().endsWith('.json');
    contents.fileChanged.connect(this.dateiGeaendert, this);
  }

  get geaendert(): ISignal<this, void> {
    return this._geaendert;
  }

  get letzteAenderung(): string | null {
    return this.verlauf.at(-1)?.text ?? null;
  }

  freigeben(): void {
    if (--this.nutzer === 0) {
      offene.delete(this.pfad);
      this.contents.fileChanged.disconnect(this.dateiGeaendert, this);
      // Eine laufende Änderung wird noch fertig gespeichert.
      void this.reihe.finally(() => this.beenden(''));
    }
  }

  /** Liest die Datei neu, falls sie sich geändert hat. */
  abgleichen(): Promise<void> {
    return this.nacheinander(() => this.auffrischen());
  }

  ausfuehren(anweisungen: { sql: string; von: number }[], optionen: { grenze?: number; zusammen?: boolean; still?: boolean } = {}): Promise<ILauf> {
    return this.nacheinander(async () => {
      const inTransaktion = this.transaktion;
      await this.auffrischen();
      if (this.problem) {
        throw new Error(this.problem);
      }
      if (inTransaktion && !this.transaktion) {
        throw new Error('Die Datei wurde inzwischen an anderer Stelle geändert, zum Beispiel in Python. Die offene Transaktion ist verworfen. Beginne sie noch einmal.');
      }
      this.laeuft = !optionen.still;
      let lauf: ILauf;
      try {
        lauf = await this.auftrag<ILauf>({ art: 'lauf', anweisungen, grenze: optionen.grenze ?? GRENZE, zusammen: optionen.zusammen });
      } finally {
        this.laeuft = false;
      }
      const anders = !!lauf.bytes || lauf.transaktion !== this.transaktion || (lauf.transaktion && !optionen.still);
      this.schema = lauf.schema;
      this.transaktion = lauf.transaktion;
      if (lauf.bytes) {
        await this.speichern(lauf.bytes, anweisungen.map(a => a.sql).join(' '));
      }
      if (anders) {
        this._geaendert.emit();
      }
      return lauf;
    });
  }

  rueckgaengig(): Promise<void> {
    return this.nacheinander(async () => {
      await this.auffrischen();
      const davor = this.verlauf.pop();
      if (!davor) {
        return;
      }
      const bytes = davor.bytes ?? new Uint8Array();
      await this.laden(bytes);
      this.stand = await schreiben(this.contents, this.pfad, bytes);
      this._geaendert.emit();
    });
  }

  /** Bringt die Datei auf einen bestimmten Stand, ohne Inhalt fehlt sie danach wieder. */
  setzen(bytes: Bytes | null): Promise<void> {
    return this.nacheinander(async () => {
      await this.laden(bytes ?? new Uint8Array());
      if (bytes) {
        this.stand = await schreiben(this.contents, this.pfad, bytes);
      } else {
        await this.contents.delete(this.pfad).catch(() => undefined);
        this.stand = null;
      }
      this.problem = null;
      this.neu = !bytes;
      this.verlauf = [];
      this._geaendert.emit();
    });
  }

  /** Legt die Datei an, falls es sie noch nicht gibt. */
  async anlegen(skript = ''): Promise<void> {
    // Erst diese drei Schritte erzeugen eine gültige leere Datei.
    const leer = ['CREATE TABLE _(a);', 'DROP TABLE _;', 'VACUUM;'].map(sql => ({ sql, von: 0 }));
    const { fehler } = await this.ausfuehren(leer);
    if (fehler) {
      throw new Error(fehler.text);
    }
    if (skript) {
      await this.nacheinander(async () => {
        this.schema = await this.auftrag({ art: 'oeffnen', bytes: this.bytes, skript });
        const { bytes } = await this.auftrag<ILauf>({ art: 'lauf', anweisungen: [{ sql: 'VACUUM;', von: 0 }], grenze: 0 });
        await this.speichern(bytes!, '');
      });
    }
    this.verlauf = [];
    this._geaendert.emit();
  }

  /** Bricht eine laufende Abfrage ab. */
  abbrechen(): void {
    if (this.laeuft) {
      this.beenden(ABGEBROCHEN);
      this.transaktion = false;
      this.stand = undefined; // beim nächsten Zugriff neu laden
      void this.abgleichen();
    }
  }

  private nacheinander<T>(tun: () => Promise<T>): Promise<T> {
    const ergebnis = this.reihe.then(tun);
    this.reihe = ergebnis.catch(() => undefined);
    return ergebnis;
  }

  private async auffrischen(): Promise<void> {
    let stand: string | null;
    try {
      stand = (await this.contents.get(this.pfad, { content: false })).last_modified;
    } catch {
      stand = null;
    }
    if (stand === this.stand) {
      return;
    }
    const erstes = this.stand === undefined;
    let bytes: Bytes = new Uint8Array();
    this.problem = null;
    try {
      if (stand !== null) {
        ({ bytes, stand } = await lesen(this.contents, this.pfad));
      }
      await this.laden(bytes);
    } catch (fehler) {
      this.schema = [];
      this.problem = (fehler as Error).message;
    }
    this.neu = stand === null;
    this.stand = stand;
    if (!erstes) {
      this.verlauf = []; // Zurücknehmen würde sonst fremde Änderungen verwerfen.
    }
    this._geaendert.emit();
  }

  private async laden(bytes: Bytes): Promise<void> {
    this.transaktion = false;
    this.bytes = bytes;
    this.schema = await this.auftrag(
      this.nurLesen
        ? { art: 'oeffnen', bytes: null, skript: alsSQL(new TextDecoder().decode(bytes)), nurLesen: true }
        : { art: 'oeffnen', bytes }
    );
  }

  private async speichern(bytes: Bytes, text: string): Promise<void> {
    if (this.nurLesen) {
      return;
    }
    const davor = this.bytes;
    this.bytes = bytes;
    this.stand = await schreiben(this.contents, this.pfad, bytes);
    this.neu = false;
    this.verlauf.push({ bytes: davor, text });
    let summe = this.verlauf.reduce((n, v) => n + (v.bytes?.length ?? 0), 0);
    while (this.verlauf.length > 1 && (summe > VERLAUF_BYTES || this.verlauf.length > 50)) {
      summe -= this.verlauf.shift()!.bytes?.length ?? 0;
    }
  }

  private auftrag<T>(auftrag: Auftrag): Promise<T> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./arbeiter.js', import.meta.url));
      this.worker.onmessage = ({ data }) => {
        const wer = this.wartend.get(data.id);
        this.wartend.delete(data.id);
        if ('fehler' in data) {
          wer?.schief(new Error(data.fehler));
        } else {
          wer?.fertig(data.wert);
        }
      };
      this.worker.onerror = e => {
        console.error(e);
        this.beenden('Die Datenbank konnte nicht starten. Prüf deine Internetverbindung und lade die Seite neu.');
        this.stand = undefined;
      };
    }
    const id = ++this.nummer;
    return new Promise((fertig, schief) => {
      this.wartend.set(id, { fertig, schief });
      this.worker!.postMessage({ id, auftrag });
    });
  }

  private beenden(grund: string): void {
    this.worker?.terminate();
    this.worker = null;
    for (const { schief } of this.wartend.values()) {
      schief(new Error(grund));
    }
    this.wartend.clear();
  }

  private dateiGeaendert(_: Contents.IManager, { type, oldValue, newValue }: Contents.IChangedArgs): void {
    const alt = oldValue?.path;
    if (type === 'rename' && alt && newValue?.path && (alt === this.pfad || this.pfad.startsWith(`${alt}/`))) {
      offene.delete(this.pfad);
      this.pfad = newValue.path + this.pfad.slice(alt.length);
      offene.set(this.pfad, this);
      this._geaendert.emit();
    } else if (alt === this.pfad || newValue?.path === this.pfad) {
      void this.abgleichen();
    }
  }
}
