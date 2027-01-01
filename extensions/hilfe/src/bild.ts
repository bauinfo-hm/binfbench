import { el, knopf } from './bau';

/** Länger wird ein Bild nicht, das reicht zum Lesen und bleibt klein genug zum Verschicken. */
const LAENGSTE = 2000;

/**
 * Zeichnet die BINF Bench so nach, wie sie gerade aussieht. Anders als eine Bildschirmaufnahme fragt das
 * nicht nach Erlaubnis, geht auf dem Handy und zeigt nie andere Fenster oder Programme.
 */
export async function aufnehmen(ohne: Element): Promise<HTMLCanvasElement> {
  const { domToCanvas } = await import('modern-screenshot');
  const aussen = new WeakMap<Element, boolean>();
  /** Was verborgen oder weggescrollt ist, behält seinen Platz, sein Inhalt wird aber nicht kopiert. Sonst dauern lange Notebooks ewig. */
  const unsichtbar = (e: Element): boolean => {
    let wert = aussen.get(e);
    if (wert === undefined) {
      const { left, top, right, bottom, width, height } = e.getBoundingClientRect();
      wert = getComputedStyle(e).display === 'none' ||
        (width > 0 && height > 0 && (bottom < 0 || top > innerHeight || right < 0 || left > innerWidth));
      aussen.set(e, wert);
    }
    return wert;
  };
  return domToCanvas(document.body, {
    width: innerWidth,
    height: innerHeight,
    scale: Math.min(Math.max(devicePixelRatio, 1), 2, LAENGSTE / Math.max(innerWidth, innerHeight)),
    backgroundColor: getComputedStyle(document.body).backgroundColor,
    timeout: 5000,
    // JupyterLab bringt 800 Variablen mit, die längst verrechnet sind. Mit ihnen dauert es zehnmal so lange.
    includeStyleProperties: [...getComputedStyle(document.body)].filter(n => !n.startsWith('--')),
    features: { restoreScrollPosition: true },
    filter: k => k !== ohne && !(k instanceof HTMLScriptElement) && !(k.parentElement && k.parentElement !== document.body && unsichtbar(k.parentElement))
  });
}

type Art = 'markieren' | 'abdecken';
interface IKasten { art: Art; x: number; y: number; b: number; h: number }

/** Das Bild mit zwei Werkzeugen: eine Stelle rot einrahmen oder schwarz abdecken. */
export class Bild {
  readonly node = el('div', 'binf-fb-bild');
  private flaeche = el('canvas');
  private kaesten: IKasten[] = [];
  private werkzeug: Art | null = matchMedia('(pointer: coarse)').matches ? null : 'markieren'; // mit dem Finger wird erst gescrollt
  private zurueck = knopf('Rückgängig', () => {
    this.kaesten.pop();
    this.zeichnen();
  });

  constructor(private vorlage: HTMLCanvasElement) {
    this.flaeche.width = vorlage.width;
    this.flaeche.height = vorlage.height;
    this.flaeche.setAttribute('role', 'img');
    this.flaeche.setAttribute('aria-label', 'Screenshot der BINF Bench, wie er mitgeschickt wird');
    const leiste = el('div', 'binf-fb-werkzeuge');
    const wahl = (['markieren', 'abdecken'] as const).map(art => {
      const k = knopf(art === 'markieren' ? 'Markieren' : 'Abdecken', () => {
        this.werkzeug = this.werkzeug === art ? null : art;
        zeigen();
      });
      k.title = art === 'markieren' ? 'Zieh im Bild einen Rahmen um die Stelle, die du meinst' : 'Zieh im Bild über das, was niemand sehen soll';
      return [art, k] as const;
    });
    const zeigen = () => {
      for (const [art, k] of wahl) {
        k.setAttribute('aria-pressed', String(this.werkzeug === art));
      }
      this.flaeche.dataset.werkzeug = this.werkzeug ?? '';
    };
    leiste.append(...wahl.map(([, k]) => k), this.zurueck);
    this.node.append(leiste, this.flaeche);
    this.ziehen();
    zeigen();
    this.zeichnen();
  }

  /** Abgedecktes ist im verschickten Bild wirklich weg, nicht nur überdeckt. */
  async jpeg(): Promise<string> {
    const blob = await new Promise<Blob | null>(fertig => this.flaeche.toBlob(fertig, 'image/jpeg', 0.85));
    if (!blob) {
      throw new Error('Das Bild ließ sich nicht umwandeln. Schick dein Feedback ohne Bild.');
    }
    const url = await new Promise<string>((gut, schlecht) => {
      const leser = new FileReader();
      leser.onload = () => gut(leser.result as string);
      leser.onerror = () => schlecht(leser.error);
      leser.readAsDataURL(blob);
    });
    return url.slice(url.indexOf(',') + 1);
  }

  private ziehen(): void {
    const ort = (e: PointerEvent) => {
      const { left, top, width, height } = this.flaeche.getBoundingClientRect();
      const grenze = (wert: number, bis: number) => Math.min(Math.max(wert, 0), bis);
      return [
        grenze(((e.clientX - left) / width) * this.flaeche.width, this.flaeche.width),
        grenze(((e.clientY - top) / height) * this.flaeche.height, this.flaeche.height)
      ];
    };
    let start: number[] | null = null;
    const kasten = (e: PointerEvent): IKasten => {
      const [x, y] = ort(e);
      return { art: this.werkzeug!, x: Math.min(x, start![0]), y: Math.min(y, start![1]), b: Math.abs(x - start![0]), h: Math.abs(y - start![1]) };
    };
    this.flaeche.addEventListener('pointerdown', e => {
      if (this.werkzeug && e.button === 0) {
        start = ort(e);
        this.flaeche.setPointerCapture(e.pointerId);
        e.preventDefault();
      }
    });
    this.flaeche.addEventListener('pointermove', e => start && this.zeichnen(kasten(e)));
    this.flaeche.addEventListener('pointerup', e => {
      if (start) {
        const neu = kasten(e);
        if (neu.b > 6 && neu.h > 6) {
          this.kaesten.push(neu);
        }
        start = null;
        this.zeichnen();
      }
    });
    this.flaeche.addEventListener('pointercancel', () => {
      start = null;
      this.zeichnen();
    });
  }

  private zeichnen(neu?: IKasten): void {
    const stift = this.flaeche.getContext('2d')!;
    stift.drawImage(this.vorlage, 0, 0);
    const dicke = Math.max(3, this.flaeche.width / 350);
    for (const { art, x, y, b, h } of neu ? [...this.kaesten, neu] : this.kaesten) {
      if (art === 'abdecken') {
        stift.fillStyle = '#161616';
        stift.fillRect(x, y, b, h);
      } else {
        stift.lineWidth = dicke * 2;
        stift.strokeStyle = '#fff'; // heller Saum, damit der Rahmen auf jedem Grund zu sehen ist
        stift.strokeRect(x, y, b, h);
        stift.lineWidth = dicke;
        stift.strokeStyle = '#d1001f';
        stift.strokeRect(x, y, b, h);
      }
    }
    this.zurueck.disabled = !this.kaesten.length;
  }
}
