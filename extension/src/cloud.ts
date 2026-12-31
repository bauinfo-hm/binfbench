import type { Contents } from '@jupyterlab/services';

import { auflisten, Bytes, gleich, istEigen, lesen, mitZusatz, schreiben } from './dateien';
import { MERKDATEI, unveraendert } from './git';
import { entfernen, fernListe, GraphFehler, herunterladen, hochladen, IFern, Veraltet } from './graph';

/** Liegt neben den Dateien im selben Speicher. Verschwindet der Speicher, gilt das Gerät als neu und nichts als gelöscht. */
export const STANDDATEI = '.binf-onedrive.json';
const HOECHSTENS = 100 * 1024 * 1024;

interface IGemerkt {
  /** Fassung im OneDrive beim letzten Abgleich */
  ctag: string;
  /** Prüfsumme des ganzen Inhalts und nur der Zellen, damit neue Ausgaben allein nicht als Änderung zählen */
  hash: string;
  kern: string;
  geaendert: string;
}
interface IStand {
  konto: string;
  name: string;
  dateien: Record<string, IGemerkt>;
}

/** Offene Dateien der Oberfläche. */
export interface IOffene {
  zustand(pfad: string): 'zu' | 'offen' | 'ungespeichert';
  neuLaden(pfad: string): Promise<void>;
}
export interface IErgebnis {
  hoch: number;
  runter: number;
  /** [Datei auf diesem Gerät, Kopie mit der Fassung des anderen Geräts] */
  doppelt: [string, string][];
  /** Dateien, die nicht ins OneDrive können, mit Grund */
  probleme: Map<string, string>;
  /** Neu geholte Kursordner, deren unveränderte Dateien noch aus dem Repo kommen müssen */
  kurse: string[];
  /** Der OneDrive-Ordner war weg oder fast leer, die Dateien wurden neu gesichert */
  ordnerNeu: boolean;
  /** Etwas hat sich währenddessen geändert: bald noch einmal abgleichen */
  nochmal: boolean;
}

async function summe(daten: Bytes): Promise<string> {
  const roh = new Uint8Array(await crypto.subtle.digest('SHA-256', daten));
  return [...roh.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** Zellen ohne Ausgaben, Zähler und Metadaten. Sie ändern sich schon beim Öffnen und Ausführen. */
function kernVon(pfad: string, daten: Bytes): Bytes {
  if (pfad.endsWith('.ipynb')) {
    try {
      const zellen = JSON.parse(new TextDecoder().decode(daten)).cells.map((z: any) => [
        z.cell_type, [z.source].flat().join(''), z.attachments ?? null
      ]);
      return new TextEncoder().encode(JSON.stringify(zellen));
    } catch {
      // Beschädigtes Notebook als Ganzes vergleichen
    }
  }
  return daten;
}
const pruefen = async (pfad: string, daten: Bytes) => ({ hash: await summe(daten), kern: await summe(kernVon(pfad, daten)) });

function namensproblem(pfad: string): string | null {
  for (const teil of pfad.split('/')) {
    if (/["*:<>?\\|]/.test(teil)) {
      return 'Der Name enthält ein Zeichen, das OneDrive nicht erlaubt: " * : < > ? \\ |';
    }
    if (/^\s|[\s.]$|^~\$|_vti_|^(con|prn|aux|nul|com\d|lpt\d|desktop\.ini|\.lock)$/i.test(teil)) {
      return 'Diesen Namen erlaubt OneDrive nicht.';
    }
  }
  return null;
}
const istMerk = (pfad: string) => pfad.endsWith(`/${MERKDATEI}`);

export class Cloud {
  constructor(
    private _contents: Contents.IManager,
    private _offene: IOffene
  ) {}

  async standLesen(): Promise<IStand | null> {
    try {
      return JSON.parse(new TextDecoder().decode(await lesen(this._contents, STANDDATEI)));
    } catch {
      return null;
    }
  }

  async vergessen(): Promise<void> {
    await this._contents.delete(STANDDATEI).catch(() => undefined);
  }

  private async _lokal(): Promise<Map<string, string>> {
    const alle = await auflisten(this._contents);
    // Zwischenstände von Python und SQLite gibt es nur kurz.
    return new Map(alle.filter(e => !/(^|\/)__pycache__\/|-(journal|wal|shm)$/.test(e.pfad)).map(e => [e.pfad, e.geaendert]));
  }

  /** Entfernt nach dem Abmelden alle Dateien von einem fremden Rechner. */
  async geraetLeeren(): Promise<void> {
    const modell = await this._contents.get('', { content: true });
    for (const kind of modell.content as Contents.IModel[]) {
      await this._leeren(kind);
    }
  }
  private async _leeren(modell: Contents.IModel): Promise<void> {
    if (modell.type === 'directory') {
      const voll = await this._contents.get(modell.path, { content: true });
      for (const kind of voll.content as Contents.IModel[]) {
        await this._leeren(kind);
      }
    }
    await this._contents.delete(modell.path).catch(() => undefined);
  }

  /**
   * Gleicht beide Seiten ab. Haben zwei Geräte dieselbe Datei geändert, bleiben immer beide Fassungen.
   * nurLokal: nur Änderungen von hier hochladen, ohne die Dateiliste im OneDrive zu holen.
   */
  async abgleichen(konto: { id: string; name: string }, nurLokal: boolean): Promise<IErgebnis> {
    const ergebnis: IErgebnis = {
      hoch: 0, runter: 0, doppelt: [], probleme: new Map(), kurse: [], ordnerNeu: false, nochmal: false
    };
    const alt = await this.standLesen();
    const stand: IStand = alt?.konto === konto.id ? alt : { konto: konto.id, name: konto.name, dateien: {} };
    const vorher = JSON.stringify(alt);
    const { dateien } = stand;
    const ganz = !nurLokal || alt?.konto !== konto.id;
    const fern = ganz
      ? await fernListe()
      : new Map<string, IFern>(Object.entries(dateien).filter(([, s]) => s.ctag).map(([p, s]) => [p, { ctag: s.ctag, etag: '', geaendert: '' }]));
    const lokal = await this._lokal();

    if (ganz) {
      // Fehlt auf einmal vieles, wurde wohl der ganze Ordner entfernt. Dann hier nichts löschen, sondern neu sichern.
      const bekannt = Object.keys(dateien).filter(p => dateien[p].ctag);
      const weg = bekannt.filter(p => !fern.has(p));
      if (weg.length && (!fern.size || (weg.length >= 5 && weg.length > bekannt.length / 2))) {
        weg.forEach(p => delete dateien[p]);
        ergebnis.ordnerNeu = weg.some(p => lokal.has(p));
      }
    }

    const alle = [...new Set([...fern.keys(), ...lokal.keys(), ...Object.keys(dateien)])].filter(p => !p.endsWith(STANDDATEI));
    // Zuerst Gelöschtes, damit umbenannte Dateien mit anderer Groß- und Kleinschreibung Platz haben.
    const eigene = alle.filter(p => !istMerk(p)).sort((a, b) => Number(lokal.has(a)) - Number(lokal.has(b)));
    const klein = new Map([...fern.keys()].map(p => [p.toLowerCase(), p]));
    try {
      for (const pfad of eigene) {
        try {
          await this._datei(pfad, lokal, fern, klein, dateien, ergebnis);
        } catch (fehler) {
          this._einordnen(pfad, fehler, ergebnis);
        }
      }
      for (const pfad of alle.filter(istMerk)) {
        try {
          await this._merkdatei(pfad, lokal, fern, dateien, ergebnis);
        } catch (fehler) {
          this._einordnen(pfad, fehler, ergebnis);
        }
      }
    } finally {
      if (JSON.stringify(stand) !== vorher) {
        await schreiben(this._contents, STANDDATEI, new TextEncoder().encode(JSON.stringify(stand)) as Bytes);
      }
    }
    return ergebnis;
  }

  /** Probleme einer einzelnen Datei halten die anderen nicht auf. Alles andere bricht den Abgleich ab. */
  private _einordnen(pfad: string, fehler: unknown, ergebnis: IErgebnis): void {
    if (fehler instanceof Veraltet) {
      ergebnis.nochmal = true;
    } else if (fehler instanceof GraphFehler && [400, 409, 413, 415, 422, 423].includes(fehler.status)) {
      ergebnis.probleme.set(pfad, `OneDrive lehnt die Datei ab: ${fehler.message}`);
    } else {
      throw fehler;
    }
  }

  private async _datei(
    pfad: string,
    lokal: Map<string, string>,
    fern: Map<string, IFern>,
    klein: Map<string, string>,
    dateien: Record<string, IGemerkt>,
    ergebnis: IErgebnis
  ): Promise<void> {
    const geaendert = lokal.get(pfad);
    const f = fern.get(pfad);
    const s: IGemerkt | undefined = dateien[pfad];
    const fernNeu = !!f && f.ctag !== s?.ctag;

    if (geaendert === undefined) {
      if (!f) {
        delete dateien[pfad];
      } else if (s && !fernNeu) {
        // Hier gelöscht: ab in den Papierkorb von OneDrive, sofern sich dort nichts getan hat.
        if (!(await this._gibtEs(pfad))) {
          await entfernen(pfad, s.ctag);
          klein.delete(pfad.toLowerCase());
          delete dateien[pfad];
        }
      } else {
        await this._holen(pfad, undefined, dateien, ergebnis);
      }
      return;
    }
    if (s && !fernNeu && f && s.geaendert === geaendert) {
      return;
    }
    if (!s && !f && this._fremd.get(pfad) === geaendert) {
      return;
    }

    const innen = await lesen(this._contents, pfad);
    if (!s && (!(await istEigen(pfad, innen)) || (await unveraendert(this._contents, pfad, innen)))) {
      // Unverändertes Kursmaterial kommt aus dem Repo und muss nicht ins OneDrive.
      if (f) {
        await this._holen(pfad, geaendert, dateien, ergebnis);
      } else {
        this._fremd.set(pfad, geaendert);
      }
      return;
    }
    const hier = await pruefen(pfad, innen);
    const lokalNeu = hier.hash !== s?.hash;

    if (!f) {
      if (s && !lokalNeu) {
        // Auf einem anderen Gerät gelöscht und hier nicht geändert
        if (this._offene.zustand(pfad) === 'zu' && (await this._zeit(pfad)) === geaendert) {
          await this._contents.delete(pfad);
          delete dateien[pfad];
        }
        return;
      }
      const problem =
        namensproblem(pfad) ??
        (innen.length > HOECHSTENS ? 'Die Datei ist größer als 100 MB.' : null) ??
        ((klein.get(pfad.toLowerCase()) ?? pfad) !== pfad
          ? `OneDrive unterscheidet nicht zwischen Groß- und Kleinschreibung, und „${klein.get(pfad.toLowerCase())}“ gibt es dort schon.`
          : null);
      if (problem) {
        ergebnis.probleme.set(pfad, problem);
        return;
      }
      dateien[pfad] = { ...hier, geaendert, ctag: (await hochladen(pfad, innen, null)).ctag };
      klein.set(pfad.toLowerCase(), pfad);
      ergebnis.hoch++;
      return;
    }

    if (!fernNeu) {
      if (lokalNeu) {
        if (innen.length > HOECHSTENS) {
          ergebnis.probleme.set(pfad, 'Die Datei ist größer als 100 MB.');
          return;
        }
        dateien[pfad] = { ...hier, geaendert, ctag: (await hochladen(pfad, innen, f.ctag)).ctag };
        ergebnis.hoch++;
      } else {
        dateien[pfad] = { ...s, geaendert };
      }
      return;
    }

    // Im OneDrive liegt eine andere Fassung als beim letzten Mal.
    if (s && hier.kern === s.kern) {
      await this._holen(pfad, geaendert, dateien, ergebnis);
      return;
    }
    const { daten: aussen, fern: jetzt } = await herunterladen(pfad);
    if (gleich(pfad, innen, aussen)) {
      dateien[pfad] = { ...hier, geaendert, ctag: jetzt.ctag };
      return;
    }
    if ((await pruefen(pfad, aussen)).kern !== hier.kern) {
      // Beide haben geändert. Erst die andere Fassung unter neuem Namen sichern, dann die hiesige hochladen.
      // Der Name hängt nur an der Fassung, ein abgebrochener Abgleich legt also keine zweite Kopie an.
      const kopie = mitZusatz(pfad, `anderes_Geraet_${jetzt.geaendert.replace(/\D/g, '').slice(0, 14)}`);
      if (!lokal.has(kopie)) {
        await schreiben(this._contents, kopie, aussen);
      }
      if (!fern.has(kopie)) {
        const fassung = await lesen(this._contents, kopie);
        const zeit = await this._zeit(kopie);
        const { ctag } = await hochladen(kopie, fassung, null);
        dateien[kopie] = { ...(await pruefen(kopie, fassung)), geaendert: zeit!, ctag };
      }
      ergebnis.doppelt.push([pfad, kopie]);
    }
    dateien[pfad] = { ...hier, geaendert, ctag: (await hochladen(pfad, innen, jetzt.ctag)).ctag };
    ergebnis.hoch++;
  }

  /** Übernimmt die Fassung aus dem OneDrive. Bricht ab, wenn die Datei hier gerade bearbeitet wird. */
  private async _holen(pfad: string, erwartet: string | undefined, dateien: Record<string, IGemerkt>, ergebnis: IErgebnis) {
    if (this._offene.zustand(pfad) === 'ungespeichert') {
      throw new Veraltet(pfad);
    }
    const { daten, fern } = await herunterladen(pfad);
    if (this._offene.zustand(pfad) === 'ungespeichert' || (await this._zeit(pfad)) !== erwartet) {
      throw new Veraltet(pfad);
    }
    await schreiben(this._contents, pfad, daten);
    const geaendert = (await this._zeit(pfad))!;
    dateien[pfad] = { ...(await pruefen(pfad, await lesen(this._contents, pfad))), geaendert, ctag: fern.ctag };
    if (this._offene.zustand(pfad) === 'offen') {
      await this._offene.neuLaden(pfad);
    }
    ergebnis.runter++;
  }

  /**
   * Die Herkunft eines Kursordners. Sie beschreibt den Stand dieses Geräts und wird deshalb nie überschrieben,
   * sondern nur auf Geräte geholt, die den Kurs noch nicht haben.
   */
  private async _merkdatei(
    pfad: string,
    lokal: Map<string, string>,
    fern: Map<string, IFern>,
    dateien: Record<string, IGemerkt>,
    ergebnis: IErgebnis
  ): Promise<void> {
    const ordner = pfad.slice(0, -MERKDATEI.length);
    const f = fern.get(pfad);
    const s: IGemerkt | undefined = dateien[pfad];
    const geaendert = lokal.get(pfad);
    if (geaendert === undefined) {
      if (s && f) {
        if (![...lokal.keys()].some(p => p.startsWith(ordner))) {
          await entfernen(pfad, f.ctag);
          delete dateien[pfad];
        }
      } else if (f) {
        const { daten, fern: jetzt } = await herunterladen(pfad);
        await schreiben(this._contents, pfad, daten);
        dateien[pfad] = { ctag: jetzt.ctag, hash: await this._merksumme(daten), kern: '', geaendert: (await this._zeit(pfad))! };
        ergebnis.kurse.push(ordner.slice(0, -1));
      } else {
        delete dateien[pfad];
      }
      return;
    }
    if (s && s.geaendert === geaendert && (f || !s.ctag)) {
      return;
    }
    const daten = await lesen(this._contents, pfad);
    const hash = await this._merksumme(daten);
    if (s && !f && !Object.keys(dateien).some(p => p !== pfad && p.startsWith(ordner))) {
      // Auf einem anderen Gerät wurde der Kurs entfernt. Hier bleibt er, wandert aber nicht zurück.
      dateien[pfad] = { ctag: '', hash, kern: '', geaendert };
      return;
    }
    const ctag = f && (!s || s.hash === hash) ? f.ctag : (await hochladen(pfad, daten, 'egal')).ctag;
    dateien[pfad] = { ctag, hash, kern: '', geaendert };
  }

  /** Der Zeitpunkt der letzten Prüfung zählt nicht als Änderung. */
  private async _merksumme(daten: Bytes): Promise<string> {
    const { url, dateien } = JSON.parse(new TextDecoder().decode(daten));
    return summe(new TextEncoder().encode(JSON.stringify([url, dateien])) as Bytes);
  }

  private _zeit(pfad: string): Promise<string | undefined> {
    return this._contents.get(pfad, { content: false }).then(m => m.last_modified, () => undefined);
  }
  private _gibtEs(pfad: string): Promise<boolean> {
    return this._zeit(pfad).then(z => z !== undefined);
  }

  /** Als unverändertes Kursmaterial erkannt, mit Zeitstempel. Spart wiederholte Abfragen. */
  private _fremd = new Map<string, string>();
}
