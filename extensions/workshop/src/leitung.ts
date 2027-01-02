/** Der Weg zum echten Roboter. Dort läuft seite/roboter/raspbot_bench.py und beantwortet drei Anfragen: stand, start, stopp. */
import { PageConfig } from '@jupyterlab/coreutils';

const PORT = 8765;
export const JUPYTER = 8889;
const FASSUNG = 2; // gemeinsam mit raspbot_bench.py hochzählen
const GEDULD = 2500;

export interface IStand {
  fassung: number;
  name: string;
  laeuft: boolean;
  lauf: number;
  programm: string;
  werte: { ir?: number[]; us?: number; ton?: boolean; raeder?: number[]; taste?: boolean; fern?: number };
  /** was die Bench zuletzt eingestellt hat */
  stellung: { raeder: number[]; schwenk: number; neigung: number; licht: number };
  rechner: { temperatur?: number; cpu?: number; speicher?: number; wlan?: number; laufzeit?: number };
  ab: number;
  ausgaben: [sekunden: number, text: string][];
  ende: string;
}

/** Was schiefging, in Worten für den Menschen davor. „weg“: Der Roboter antwortet nicht, ein neuer Versuch lohnt. */
export class Stoerung extends Error {
  constructor(text: string, readonly weg = false) {
    super(text);
  }
}

/**
 * Chrome und Edge dürfen nach einer Rückfrage Geräte im eigenen WLAN direkt ansprechen. Firefox und Safari sperren das
 * auf https-Seiten. Dort öffnet die Bench die Seite des Roboters als Fenster, und dieses reicht die Anfragen weiter.
 */
export const kannDirekt = (): boolean => location.protocol === 'http:' || 'userAgentData' in navigator;

/** „192.168.1.11“, „raspbot.local“ oder mit eigenem Port. Auch die kopierte Adresse seines Jupyter führt zum Roboter. Alles andere ist keine Adresse eines Roboters. */
export function adresseLesen(eingabe: string): string | null {
  const teil = /^(?:http:\/\/)?([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::(\d{2,5}))?(?:\/.*)?$/i.exec(eingabe.trim());
  return teil ? `http://${teil[1].toLowerCase()}:${!teil[2] || +teil[2] === JUPYTER ? PORT : teil[2]}` : null;
}

export class Leitung {
  private fenster: Window | null = null;
  private fensterBereit = false;
  private geladen = performance.now();
  private nr = 0;
  private offen = new Map<number, (a: { status: number; daten?: any }) => void>();
  private kunde = crypto.randomUUID();
  private empfang = (e: MessageEvent) => {
    if (!this.fenster || e.source !== this.fenster || e.origin !== this.adresse || !e.data?.binfRoboter) {
      return;
    }
    const antwort = e.data.binfRoboter;
    this.fensterBereit = true;
    if (antwort !== 'bereit') {
      this.offen.get(antwort.nr)?.(antwort);
      this.offen.delete(antwort.nr);
    }
  };

  /** Im Klick aufrufen: Nur dann darf der Browser das Fenster öffnen. */
  constructor(readonly adresse: string, private zugang: string, readonly ueberFenster: boolean) {
    if (ueberFenster) {
      window.addEventListener('message', this.empfang);
      this.fenster = window.open(adresse, 'binf-roboter', 'width=420,height=480');
    }
  }

  get fensterZu(): boolean {
    return this.ueberFenster && (!this.fenster || this.fenster.closed);
  }

  async stand(lauf: number, ab: number): Promise<IStand> {
    const s = (await this.fragen('/stand', { kunde: this.kunde, lauf, ab })) as IStand;
    if (s.fassung !== FASSUNG) {
      throw new Stoerung('Auf dem Roboter läuft noch eine andere Fassung. Richte ihn unten einmal neu ein.');
    }
    return s;
  }

  /** Warum antwortet niemand? „stumm“: Sein Programm läuft, aber die Anfrage der Bench scheitert. „leer“: Der Roboter ist da, das Programm läuft nicht. „gesperrt“: Der Browser darf nicht ins lokale Netz. */
  async ursache(): Promise<'stumm' | 'leer' | 'gesperrt' | ''> {
    if (this.ueberFenster) {
      return '';
    }
    for (const name of ['local-network', 'local-network-access']) {
      const recht = await navigator.permissions.query({ name: name as PermissionName }).catch(() => null);
      if (recht?.state === 'denied') {
        return 'gesperrt';
      }
    }
    // Nur ob jemand antwortet, der Inhalt bleibt verborgen.
    const da = (adresse: string) => fetch(adresse, { method: 'POST', mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(GEDULD), targetAddressSpace: this.raum } as RequestInit).then(() => true, () => false);
    return (await da(`${this.adresse}/stand`)) ? 'stumm' : (await da(`http://${new URL(this.adresse).hostname}:${JUPYTER}/`)) ? 'leer' : '';
  }

  async start(name: string, code: string): Promise<void> {
    await this.fragen('/start', { name, code, kunde: this.kunde });
  }

  /** Vertauscht 0 und 1 der Liniensensoren. Der Roboter merkt es sich. */
  async umkehren(): Promise<void> {
    await this.fragen('/umkehren', {});
  }

  async steuern(was: 'raeder' | 'schwenk' | 'neigung' | 'licht' | 'ton', wert: unknown): Promise<void> {
    await this.fragen('/steuern', { was, wert });
  }

  async bild(): Promise<{ art: string; bild: string; grund?: string }> {
    return (await this.fragen('/bild', {})) as { art: string; bild: string; grund?: string };
  }

  async stopp(): Promise<void> {
    await this.fragen('/stopp', {});
  }

  schliessen(): void {
    window.removeEventListener('message', this.empfang);
    this.fenster?.close();
    this.fenster = null;
  }

  /** Immer POST: Ein GET nähme der Service Worker von JupyterLite an sich, und der darf nicht ins lokale Netz. */
  private async fragen(pfad: string, daten: unknown): Promise<unknown> {
    const mehr = { method: 'POST', headers: { 'x-zugang': this.zugang || '-', 'content-type': 'application/json' }, body: JSON.stringify(daten) };
    const { status, daten: antwort } = await (this.ueberFenster ? this.durchsFenster(pfad, mehr) : this.direkt(pfad, mehr));
    if (status === 200) {
      return antwort;
    }
    throw status === 401 ? new Stoerung('Dieser Roboter verlangt einen Zugangscode. Trag ihn unten ein, du bekommst ihn von deiner Lehrperson.')
      : status === 429 ? new Stoerung('Zu viele falsche Zugangscodes. Warte eine Minute.')
      : status === 409 ? new Stoerung('Der Roboter fährt gerade ein anderes Programm. Warte, bis er steht.')
      : status === 503 ? new Stoerung('Die Platine des Roboters antwortet nicht. Schalte ihn aus und wieder ein.')
      : status === 500 ? new Stoerung(`Im Programm des Roboters ist ein Fehler. Schick diesen Text an die Person, die den Workshop betreut: ${(antwort as { fehler?: string })?.fehler}`)
      : status === 413 ? new Stoerung('Dein Programm ist zu lang für den Roboter.')
      : status === 0 ? new Stoerung('Der Roboter antwortet nicht.', true)
      : new Stoerung(`Der Roboter antwortet unerwartet (${status}).`);
  }

  private async direkt(pfad: string, mehr: RequestInit): Promise<{ status: number; daten?: unknown }> {
    try {
      const a = await fetch(this.adresse + pfad, { ...mehr, cache: 'no-store', signal: AbortSignal.timeout(this.erste ? 60_000 : GEDULD), targetAddressSpace: this.raum } as RequestInit);
      this.erste = false;
      return { status: a.status, daten: await a.json() };
    } catch {
      return { status: 0 };
    }
  }
  private get raum(): string {
    return /^http:\/\/(localhost|127\.)/.test(this.adresse) ? 'loopback' : 'local';
  }
  private erste = true; // so lange darf die Rückfrage des Browsers offen stehen

  private durchsFenster(pfad: string, mehr: unknown): Promise<{ status: number; daten?: unknown }> {
    if (this.fensterZu || !this.fensterBereit) {
      // Der Roboter war beim Öffnen noch nicht da: Das Fenster versucht es alle paar Sekunden neu.
      if (this.fenster && !this.fensterZu && performance.now() - this.geladen > 6000) {
        this.geladen = performance.now();
        this.fenster.location.href = this.adresse;
      }
      return Promise.resolve({ status: 0 });
    }
    return new Promise(fertig => {
      const nr = ++this.nr;
      this.offen.set(nr, fertig);
      this.fenster!.postMessage({ nr, pfad, mehr }, this.adresse);
      setTimeout(() => this.offen.delete(nr) && fertig({ status: 0 }), GEDULD);
    });
  }
}

/** Fragt das Netz selbst, denn navigator.onLine ist auch im WLAN des Roboters wahr. version.json kommt nie aus der Kopie. */
export const internet = (): Promise<boolean> =>
  fetch(`${PageConfig.getBaseUrl()}version.json`, { cache: 'no-store', signal: AbortSignal.timeout(4000) }).then(a => a.ok, () => false);
