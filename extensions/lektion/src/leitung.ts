/**
 * Verbindung zum Live-Dienst, für Lehrende und Studierende. Sie entsteht erst, wenn jemand eine Runde startet oder ihr
 * beitritt, und baut sich nach einem Abbruch selbst wieder auf. Ohne Adresse in der jupyter-lite.json gibt es sie nicht.
 * Der Dienst liegt in corneliuspreidel/iabi_server unter hosting/bench-live und beschreibt dort, was er annimmt.
 */
import { PageConfig } from '@jupyterlab/coreutils';

/** Zum Beispiel https://bench.bauinformatik.de/live, leer = aus */
export const DIENST = PageConfig.getOption('binfLive').replace(/\/$/, '');
export const SIGNALE: [id: string, text: string, zeichen: string][] = [
  ['panik', 'Ich komme nicht mit', 'warnung'], ['schnell', 'Zu schnell', 'schnell'],
  ['beispiel', 'Bitte ein Beispiel', 'einblenden'], ['begriff', 'Ein Begriff ist unklar', 'begriff']
];
/** Warum eine Verbindung endgültig zu Ende ist */
export const ENDE = { runde: 4000, zutritt: 4001, gesperrt: 4003, keineRunde: 4004, ersetzt: 4005, voll: 4029, unerlaubt: 1003, flut: 1008 };
const ENDGUELTIG = new Set(Object.values(ENDE).filter(c => c !== ENDE.keineRunde));

export type Zustand = 'prueft' | 'bereit' | 'netz' | 'alt' | 'seite' | 'weg';
/** Diese Fassung des Dienstes braucht die Bench */
const FASSUNG = 3;

/** Antwortet der Dienst, und lässt das Netz die Live-Verbindung durch? Eine Runde entsteht dabei nicht. */
export async function pruefen(): Promise<Zustand> {
  try {
    const antwort = await fetch(`${DIENST}/gesund`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (!antwort.ok) {
      return 'weg';
    }
    const dort = Number((await antwort.text()).match(/^bench-live (\d+)/)?.[1] ?? 1);
    if (dort !== FASSUNG) {
      return dort < FASSUNG ? 'alt' : 'seite';
    }
  } catch {
    return 'weg';
  }
  // Auf eine ID, die es nicht gibt, antwortet der Dienst mit „keine Runde“. Dann ist der Weg frei.
  return new Promise(fertig => {
    const w = new WebSocket(`${DIENST.replace(/^http/, 'ws')}/r/222222`);
    const ende = (z: Zustand) => {
      clearTimeout(frist);
      w.onclose = null;
      w.close();
      fertig(z);
    };
    const frist = setTimeout(() => ende('netz'), 6000);
    w.onclose = ({ code }) => ende(code === ENDE.keineRunde ? 'bereit' : 'netz');
  });
}

interface IBei {
  nachricht(m: any): void;
  getrennt(versuch: number, warOffen: boolean): void;
  ende(code: number): void;
  /** Läuft vor jedem neuen Versuch. Die Lehrperson meldet hier ihre Runde wieder an. */
  vorher?(): Promise<unknown>;
}

export class Leitung {
  private w: WebSocket | null = null;
  private versuch = 0;
  private warOffen = false;
  private aus = false;
  private uhr = 0;

  constructor(private id: string, private erste: string, private bei: IBei) {
    document.addEventListener('visibilitychange', this.wach);
    window.addEventListener('online', this.wach);
    void this.los();
  }

  private async los(): Promise<void> {
    clearTimeout(this.uhr);
    if (this.versuch) {
      await this.bei.vorher?.().catch(() => undefined);
    }
    if (this.aus) {
      return;
    }
    const w = (this.w = new WebSocket(`${DIENST.replace(/^http/, 'ws')}/${this.erste[0] === 'D' ? 'd' : 'r'}/${this.id}`));
    // Manche Netze lassen die Verbindung einfach hängen.
    const frist = setTimeout(() => w.close(), 8000);
    w.onopen = () => w.send(this.erste);
    w.onmessage = e => {
      clearTimeout(frist);
      if (!this.aus) {
        this.versuch = 0;
        this.warOffen = true;
        let m: unknown;
        try {
          m = JSON.parse(e.data);
        } catch {
          return;
        }
        this.bei.nachricht(m);
      }
    };
    w.onclose = ({ code }) => {
      clearTimeout(frist);
      if (this.aus || w !== this.w) {
        return;
      }
      // Ohne Runde: Wer schon drin war, wartet etwas, der Dienst könnte gerade neu starten.
      if (ENDGUELTIG.has(code) || (code === ENDE.keineRunde && (!this.warOffen || this.versuch > 8))) {
        this.beenden();
        this.bei.ende(code);
        return;
      }
      this.bei.getrennt(++this.versuch, this.warOffen);
      this.uhr = window.setTimeout(() => void this.los(), Math.min(8000, 500 * 2 ** this.versuch) * (0.5 + Math.random() / 2));
    };
  }

  /** Gerät aufgeklappt: sofort neu verbinden statt auf den nächsten Versuch zu warten */
  private wach = () => {
    if (!this.aus && !document.hidden && this.w?.readyState === WebSocket.CLOSED) {
      void this.los();
    }
  };

  senden(m: string | object): boolean {
    if (this.w?.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.w.send(typeof m === 'string' ? m : JSON.stringify(m));
    return true;
  }

  beenden(): void {
    this.aus = true;
    clearTimeout(this.uhr);
    document.removeEventListener('visibilitychange', this.wach);
    window.removeEventListener('online', this.wach);
    this.w?.close();
  }
}
