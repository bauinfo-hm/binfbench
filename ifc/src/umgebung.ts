/** Der gemeinsame Zustand: welche Modelle offen sind, was gewählt, verborgen, geschnitten und eingefärbt ist. */
import { ANFANGS_AUS } from './begriffe.ts';
import { farbe, type Farbmodus, GUT, type ILegende, legende, SCHLECHT } from './farben.ts';
import { lesen, Lesefehler, Modell, pruefsumme } from './lesen.ts';
import { type ISchnitt, type ITeil, Szene } from './szene.ts';

/** modelle: geöffnet oder geschlossen · auswahl · sicht: verborgen, Farben, Schnitt, Maß · blick: Kamera · anmerkungen · pruefung */
export type Ereignis = 'modelle' | 'auswahl' | 'sicht' | 'blick' | 'anmerkungen' | 'pruefung';

export class Umgebung {
  readonly szene: Szene;
  readonly modelle: Modell[] = [];
  farbmodus: Farbmodus = '';
  legende: ILegende[] = [];
  /** Ergebnis einer Prüfung, das gerade eingefärbt ist */
  ergebnis: { titel: string; gut: ITeil[]; schlecht: ITeil[] } | null = null;
  /** Ein Geschoss, Gebäude oder Projekt, das im Aufbau angeklickt wurde */
  objekt: { modell: Modell; id: number } | null = null;
  /** Was sich gerade ändert, kommt von vorn oder vom Öffnen eines Modells, nicht von der Person hier. */
  gefuehrt = false;
  private rufe = new Map<Ereignis, Set<() => void>>();
  private arbeit: Promise<unknown> = Promise.resolve();

  constructor(halter: HTMLElement, private fortschritt: (text: string) => void) {
    this.szene = new Szene(halter);
    this.szene.beiBlick = gefuehrt => {
      const vorher = this.gefuehrt;
      this.gefuehrt ||= gefuehrt;
      this.melde('blick');
      this.gefuehrt = vorher;
    };
  }

  bei(ereignisse: Ereignis[], ruf: () => void): () => void {
    for (const e of ereignisse) {
      (this.rufe.get(e) ?? this.rufe.set(e, new Set()).get(e)!).add(ruf);
    }
    return () => ereignisse.forEach(e => this.rufe.get(e)?.delete(ruf));
  }
  melde(...ereignisse: Ereignis[]): void {
    new Set(ereignisse.flatMap(e => [...(this.rufe.get(e) ?? [])])).forEach(r => r());
  }

  /** Alle Bauteile der eingeschalteten Modelle */
  get teile(): ITeil[] {
    return this.modelle.filter(m => m.an).flatMap(m => this.szene.von(m));
  }
  get auswahl(): ITeil[] {
    return this.szene.auswahl;
  }

  // ---- Modelle

  /** Öffnet Dateien nacheinander. Gibt zurück, was nicht ging. Eine schon offene Datei zählt als geöffnet. */
  async oeffnen(dateien: { name: string; daten: Blob; quelle?: string }[]): Promise<string[]> {
    const fehler: string[] = [];
    const los = async () => {
      this.gefuehrt = true;
      for (const d of dateien) {
        try {
          if (d.daten.size > 400e6) {
            throw new Lesefehler('Die Datei ist größer als 400 MB. Dafür reicht der Speicher im Browser meist nicht.');
          }
          const summe = await pruefsumme(await d.daten.arrayBuffer());
          const alt = this.modelle.find(m => m.summe === summe);
          if (alt) {
            alt.an = true;
            this.szene.sichtbarkeit();
            continue;
          }
          const erstes = !this.modelle.length;
          const { modell, netze } = await lesen(d.daten, d.name, d.quelle ?? '', summe, erstes ? null : this.szene.versatz, t => this.fortschritt(`${d.name}: ${t}`));
          if (erstes) {
            this.szene.versatz = modell.versatz;
          }
          this.modelle.push(modell);
          this.szene.hinzu(modell, netze);
          this.melde('modelle'); // erst jetzt hat die Ansicht eine Größe
          this.szene.ganz(!erstes);
        } catch (e) {
          if (!(e instanceof Lesefehler)) {
            console.error(e);
          }
          fehler.push(`${d.name}: ${e instanceof Lesefehler ? e.message : e instanceof RangeError || /memory|allocation/i.test(String(e)) ? 'Der Speicher reicht für dieses Modell nicht. Schließe andere Tabs oder nimm ein kleineres Modell.' : 'Diese Datei lässt sich nicht lesen. Vielleicht ist sie beschädigt.'}`);
        }
      }
      this.fortschritt('');
      this.neuFaerben();
      this.melde('sicht', 'modelle');
      this.gefuehrt = false;
    };
    await (this.arbeit = this.arbeit.then(los));
    return fehler;
  }

  schliessen(modell: Modell): void {
    this.modelle.splice(this.modelle.indexOf(modell), 1);
    this.szene.weg(modell);
    if (this.objekt?.modell === modell) {
      this.objekt = null;
    }
    this.ergebnis = null;
    if (!this.modelle.length) {
      this.szene.schneiden(null);
      this.szene.messen(null);
      this.szene.versatz = [0, 0, 0];
    }
    this.neuFaerben();
    this.melde('modelle', 'auswahl', 'sicht', 'pruefung');
  }

  schalten(modell: Modell, an: boolean): void {
    modell.an = an;
    this.szene.sichtbarkeit();
    this.neuFaerben();
    this.melde('modelle', 'sicht');
  }

  // ---- Auswahl und Sichtbarkeit

  waehlen(teile: ITeil[], dazu = false): void {
    const s = new Set(dazu ? this.auswahl : []);
    teile.forEach(t => (dazu && s.has(t) && teile.length === 1 ? s.delete(t) : s.add(t)));
    this.objekt = null;
    this.szene.waehlen([...s]);
    if (!s.size && this.szene.durchsicht) {
      this.durchsehen(false);
    }
    this.melde('auswahl');
  }
  /** Auswählen, einblenden und heranholen. Ist es verdeckt, wird alles andere durchsichtig. */
  hinsehen(teile: ITeil[], mitte = teile, durch = false): void {
    const { szene } = this, b = szene.blickAuf(mitte);
    if (b) {
      this.zeigen(teile, true);
      this.waehlen(teile);
      this.durchsehen(durch || !szene.zuErkennen(szene.alsBlick(...b), teile));
      szene.auf(mitte);
    }
  }
  durchsehen(an: boolean): void {
    this.szene.durchsehen(an);
    this.melde('sicht');
  }
  ansehen(modell: Modell, id: number): void {
    this.szene.waehlen([]);
    this.objekt = { modell, id };
    this.melde('auswahl');
  }

  zeigen(teile: ITeil[], an: boolean): void {
    teile.forEach(t => (an ? this.szene.verborgen.delete(t) : this.szene.verborgen.add(t)));
    this.szene.sichtbarkeit();
    if (!an) {
      this.szene.waehlen(this.auswahl.filter(t => !this.szene.verborgen.has(t)));
    }
    this.melde('sicht', 'auswahl');
  }
  nurZeigen(teile: ITeil[]): void {
    const da = new Set(teile);
    this.szene.verborgen.clear();
    this.teile.forEach(t => !da.has(t) && this.szene.verborgen.add(t));
    this.szene.sichtbarkeit();
    this.melde('sicht');
  }
  /** Räume und Öffnungen bleiben aus, sonst sieht man das Gebäude nicht. */
  allesZeigen(): void {
    this.szene.verborgen.clear();
    this.modelle.flatMap(m => this.szene.von(m)).forEach(t => ANFANGS_AUS.has(t.klasse) && this.szene.verborgen.add(t));
    this.szene.sichtbarkeit();
    this.melde('sicht');
  }
  get etwasVerborgen(): boolean {
    return [...this.szene.verborgen].some(t => t.modell.an && !ANFANGS_AUS.has(t.klasse));
  }

  schneiden(s: ISchnitt | null): void {
    this.szene.schneiden(s);
    this.melde('sicht');
  }

  // ---- Farben

  einfaerben(modus: Farbmodus): void {
    this.farbmodus = modus;
    this.ergebnis = null;
    this.neuFaerben();
    this.melde('sicht', 'pruefung');
  }
  ergebnisFaerben(ergebnis: Umgebung['ergebnis']): void {
    this.farbmodus = '';
    this.ergebnis = ergebnis;
    this.neuFaerben();
    this.melde('sicht', 'pruefung');
  }
  private neuFaerben(): void {
    const je = new Map<ITeil, string>();
    if (this.ergebnis) {
      const { gut, schlecht } = this.ergebnis, betroffen = new Set([...gut, ...schlecht]);
      this.legende = [{ name: 'erfüllt', farbe: GUT, teile: gut }, { name: 'nicht erfüllt', farbe: SCHLECHT, teile: schlecht }, { name: 'nicht betroffen', farbe: '#c4c4cb', teile: this.teile.filter(t => !betroffen.has(t)) }].filter(l => l.teile.length);
    } else {
      this.legende = this.farbmodus ? legende(this.teile, this.farbmodus) : [];
    }
    this.legende.forEach(l => l.teile.forEach(t => je.set(t, l.farbe)));
    const fertig = new Map(this.legende.map(l => [l.farbe, farbe(l.farbe)]));
    this.szene.einfaerben(this.legende.length ? t => fertig.get(je.get(t) ?? '') ?? null : null);
  }
}
