import type { Contents } from '@jupyterlab/services';

import { eigenerName, WORKSHOP } from './bereich';
import { auflisten, Bytes, gleich, istEigen, lesen, mitZusatz, schreiben, zeitstempel } from './dateien';

const UNTERORDNER = WORKSHOP ? 'BINF-Workshops' : 'BINF-Bench';
const DB = eigenerName('binfbench-ordner');

/** Teile der File System Access API, die TypeScript noch nicht kennt. */
export interface IOrdner extends FileSystemDirectoryHandle {
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
}

export type Entscheidung = 'ordner' | 'browser' | 'abbruch';

export const kannOrdner = (): boolean => 'showDirectoryPicker' in window && window.self === window.top;

function speicher<T>(modus: IDBTransactionMode, tun: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((fertig, fehler) => {
    const oeffnen = indexedDB.open(DB, 1);
    oeffnen.onupgradeneeded = () => oeffnen.result.createObjectStore('griff');
    oeffnen.onerror = () => fehler(oeffnen.error);
    oeffnen.onsuccess = () => {
      const anfrage = tun(oeffnen.result.transaction('griff', modus).objectStore('griff'));
      anfrage.onsuccess = () => fertig(anfrage.result);
      anfrage.onerror = () => fehler(anfrage.error);
      anfrage.transaction!.oncomplete = () => oeffnen.result.close();
    };
  });
}

export const gemerkterOrdner = (): Promise<IOrdner | undefined> => speicher('readonly', s => s.get('ordner'));
/** Prüfsummen vom letzten gemeinsamen Stand. Damit ist klar, welche Seite sich seitdem geändert hat. */
const gemerkteSummen = async (): Promise<Record<string, string>> =>
  (await speicher<Record<string, string> | undefined>('readonly', s => s.get('summen'))) ?? {};
export const ordnerVergessen = (): Promise<undefined> => speicher('readwrite', s => s.clear());

async function summe(pfad: string, daten: Bytes): Promise<string> {
  let inhalt = daten;
  if (pfad.endsWith('.ipynb')) {
    try {
      inhalt = new TextEncoder().encode(JSON.stringify(JSON.parse(new TextDecoder().decode(daten))));
    } catch {
      // Beschädigtes Notebook: Dann zählen die Bytes.
    }
  }
  const roh = new Uint8Array(await crypto.subtle.digest('SHA-256', inhalt));
  return Array.from(roh, b => b.toString(16).padStart(2, '0')).join('');
}

export async function ordnerWaehlen(): Promise<IOrdner> {
  const gewaehlt: IOrdner = await (window as any).showDirectoryPicker({ id: 'binfbench', mode: 'readwrite' });
  // Eigener Unterordner, damit nie fremde Dateien eingelesen werden.
  const ordner = (
    gewaehlt.name === UNTERORDNER ? gewaehlt : await gewaehlt.getDirectoryHandle(UNTERORDNER, { create: true })
  ) as IOrdner;
  const bisher = await gemerkterOrdner();
  if (!(await bisher?.isSameEntry(ordner))) {
    await ordnerVergessen();
  }
  await speicher('readwrite', s => s.put(ordner, 'ordner'));
  return ordner;
}

/** Hält einen Ordner auf dem Rechner auf dem Stand der Arbeitsumgebung. Löscht dort nie etwas. */
export class Abgleich {
  constructor(
    private _contents: Contents.IManager,
    private _ordner: FileSystemDirectoryHandle
  ) {}

  /** Holt Dateien aus dem Ordner und fragt nach, wenn beide Seiten geändert wurden. */
  async einlesen(fragen: (pfade: string[]) => Promise<Entscheidung>): Promise<boolean> {
    this._summen = await gemerkteSummen();
    const vorhanden = new Set((await auflisten(this._contents)).map(e => e.pfad));
    const holen: [string, Bytes][] = [];
    const strittig: [string, Bytes][] = [];
    for await (const [pfad, griff] of this._dateien(this._ordner)) {
      const datei = await griff.getFile();
      const aussen = new Uint8Array(await datei.arrayBuffer());
      this._zeiten.set(pfad, datei.lastModified);
      if (!vorhanden.has(pfad)) {
        holen.push([pfad, aussen]);
        continue;
      }
      const innen = await lesen(this._contents, pfad);
      if (gleich(pfad, innen, aussen)) {
        this._summen[pfad] = await summe(pfad, aussen);
        continue;
      }
      const zuletzt = this._summen[pfad];
      if (zuletzt && zuletzt === (await summe(pfad, aussen))) {
        continue; // Nur hier geändert, das schreibt ausgeben() in den Ordner.
      }
      const nurAussen = zuletzt === (await summe(pfad, innen)) || !(await istEigen(pfad, innen));
      (nurAussen ? holen : strittig).push([pfad, aussen]);
    }
    if (strittig.length) {
      const wahl = await fragen(strittig.map(([pfad]) => pfad));
      if (wahl === 'abbruch') {
        return false;
      }
      if (wahl === 'ordner') {
        holen.push(...strittig);
      }
    }
    for (const [pfad, daten] of holen) {
      await schreiben(this._contents, pfad, daten);
      this._summen[pfad] = await summe(pfad, daten);
    }
    await this._merken();
    return true;
  }

  /** Schreibt alles, was sich seit dem letzten Mal geändert hat. Läuft nie doppelt. */
  ausgeben(): Promise<number> {
    this._lauf = this._lauf.catch(() => 0).then(() => this._ausgeben());
    return this._lauf;
  }

  private async _ausgeben(): Promise<number> {
    let anzahl = 0;
    for (const { pfad, geaendert } of await auflisten(this._contents)) {
      if (this._stand.get(pfad) === geaendert) {
        continue;
      }
      const daten = await lesen(this._contents, pfad);
      if (await istEigen(pfad, daten)) {
        anzahl += Number(await this._schreiben(pfad, daten));
      }
      this._stand.set(pfad, geaendert);
    }
    if (this._geaendert) {
      await this._merken();
    }
    return anzahl;
  }

  private async _schreiben(pfad: string, daten: Bytes): Promise<boolean> {
    let ziel = this._umleitung.get(pfad) ?? pfad;
    const aussen = await (await this._griff(ziel, false))?.getFile();
    if (aussen) {
      const inhalt = new Uint8Array(await aussen.arrayBuffer());
      if (gleich(pfad, inhalt, daten)) {
        this._zeiten.set(ziel, aussen.lastModified);
        await this._summeSetzen(ziel, daten);
        return false;
      }
      // Abgleichprogramme können den Zeitstempel ändern, ohne dass sich am Inhalt etwas tut.
      if (this._zeiten.get(ziel) !== aussen.lastModified && this._summen[ziel] !== (await summe(ziel, inhalt))) {
        // Jemand anderes hat die Datei geändert: nicht überschreiben, sondern daneben legen.
        ziel = mitZusatz(pfad, `Browser_${zeitstempel()}`);
        this._umleitung.set(pfad, ziel);
      }
    }
    const griff = (await this._griff(ziel, true))!;
    const strom = await griff.createWritable();
    await strom.write(daten);
    await strom.close();
    this._zeiten.set(ziel, (await griff.getFile()).lastModified);
    await this._summeSetzen(ziel, daten);
    return true;
  }

  private async _summeSetzen(pfad: string, daten: Bytes): Promise<void> {
    const neu = await summe(pfad, daten);
    this._geaendert ||= this._summen[pfad] !== neu;
    this._summen[pfad] = neu;
  }

  private async _merken(): Promise<void> {
    await speicher('readwrite', s => s.put(this._summen, 'summen'));
    this._geaendert = false;
  }

  private async _griff(pfad: string, anlegen: boolean): Promise<FileSystemFileHandle | null> {
    const teile = pfad.split('/');
    const name = teile.pop()!;
    try {
      let ordner = this._ordner;
      for (const teil of teile) {
        ordner = await ordner.getDirectoryHandle(teil, { create: anlegen });
      }
      return await ordner.getFileHandle(name, { create: anlegen });
    } catch (fehler) {
      if (!anlegen && (fehler as DOMException).name === 'NotFoundError') {
        return null;
      }
      throw fehler;
    }
  }

  private async *_dateien(
    ordner: FileSystemDirectoryHandle,
    vorsatz = ''
  ): AsyncGenerator<[string, FileSystemFileHandle]> {
    for await (const [name, griff] of ordner.entries()) {
      if (name.startsWith('.')) {
        continue;
      }
      if (griff.kind === 'directory') {
        yield* this._dateien(griff as FileSystemDirectoryHandle, `${vorsatz}${name}/`);
      } else {
        yield [vorsatz + name, griff as FileSystemFileHandle];
      }
    }
  }

  private _lauf: Promise<number> = Promise.resolve(0);
  private _summen: Record<string, string> = {};
  private _geaendert = false;
  private _stand = new Map<string, string>();
  private _zeiten = new Map<string, number>();
  private _umleitung = new Map<string, string>();
}
