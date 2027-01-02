/** Ein Zeichenbrett mit Kästchen für alles Ebene: Profile, Kurven, Zeichnungen */
import { el, rund, svg, type V2 } from './helfer.ts';

export interface IPunktgriff { id: string; ort: V2; name: string; text?: string; farbe?: string; raster?: number; bewegt(ort: V2): void; gewaehlt?(): void; weg?(): void; /** Losgelassen, oder mit der Eingabetaste gewählt */ los?(bewegt: boolean): void; klein?: boolean }

export class Brett {
  readonly el = el('div.brett');
  readonly bild = svg('svg', { role: 'group' });
  /** Platz in Pixeln, den Leisten oben und unten verdecken */
  rand: V2 = [0, 0]; seitlich = 0;
  private unten = svg('g');
  private oben = svg('g');
  private griffe = new Map<string, { g: IPunktgriff; e: SVGElement }>();
  private zug = ''; private gezogen = false;
  private beobachter: ResizeObserver;
  private s = 50; private ox = 0; private oy = 0; breite = 0; hoehe = 0;
  constructor(name: string, private bereich: [number, number, number, number], private neuZeichnen: () => void) {
    this.bild.setAttribute('aria-label', name);
    this.bild.append(this.unten, this.oben);
    this.el.append(this.bild);
    this.beobachter = new ResizeObserver(() => { this.messen(); this.neuZeichnen(); });
    this.beobachter.observe(this.el);
  }
  private messen(): void {
    this.breite = this.el.clientWidth; this.hoehe = this.el.clientHeight;
    const [x0, y0, x1, y1] = this.bereich;
    const frei = Math.max(60, this.hoehe - this.rand[0] - this.rand[1]);
    this.s = Math.min(Math.max(60, this.breite - 2 * this.seitlich) / (x1 - x0), frei / (y1 - y0)) || 1;
    this.ox = (this.breite - (x1 - x0) * this.s) / 2 - x0 * this.s;
    this.oy = this.rand[0] + (frei + (y1 - y0) * this.s) / 2 + y0 * this.s;
  }
  setzeBereich(b: [number, number, number, number]): void { this.bereich = b; this.messen(); }
  x(v: number): number { return this.ox + v * this.s; }
  y(v: number): number { return this.oy - v * this.s; }
  get mass(): number { return this.s; }
  weg(p: V2[], zu = false): string { return p.map((q, i) => `${i ? 'L' : 'M'}${this.x(q[0]).toFixed(1)} ${this.y(q[1]).toFixed(1)}`).join('') + (zu ? 'Z' : ''); }
  linie(p: V2[], klasse: string, zu = false): SVGElement { return svg('path', { d: this.weg(p, zu), class: klasse }); }
  kreis(p: V2, r: number, klasse: string): SVGElement { return svg('circle', { cx: this.x(p[0]), cy: this.y(p[1]), r, class: klasse }); }
  text(p: V2, t: string, klasse = '', dx = 0, dy = 0): SVGElement { return svg('text', { x: this.x(p[0]) + dx, y: this.y(p[1]) + dy, class: klasse }, t); }
  raster(weite: number): SVGElement {
    let d = '';
    const x0 = Math.ceil(-this.ox / this.s / weite), x1 = (this.breite - this.ox) / this.s / weite, y0 = Math.ceil((this.oy - this.hoehe) / this.s / weite), y1 = this.oy / this.s / weite;
    for (let i = x0; i <= x1; i++) d += `M${this.x(i * weite).toFixed(1)} 0V${this.hoehe}`;
    for (let i = y0; i <= y1; i++) d += `M0 ${this.y(i * weite).toFixed(1)}H${this.breite}`;
    return svg('path', { d, class: 'raster' });
  }
  ort(e: { clientX: number; clientY: number }): V2 {
    const r = this.el.getBoundingClientRect();
    return [(e.clientX - r.left - this.ox) / this.s, (this.oy - e.clientY + r.top) / this.s];
  }
  zeichnen(inhalt: SVGElement[], griffe: IPunktgriff[] = []): void {
    this.unten.replaceChildren(...inhalt);
    for (const [id, x] of this.griffe) if (!griffe.some(g => g.id === id)) { x.e.remove(); this.griffe.delete(id); }
    for (const g of griffe) {
      let x = this.griffe.get(g.id);
      if (!x) {
        const e = svg('g', { class: 'pgriff', tabindex: 0, role: 'button' }, svg('circle', { r: 20, class: 'fang' }), svg('circle', { r: 9 }), svg('text', { y: -15 })), id = g.id;
        x = { g, e };
        const g0 = () => this.griffe.get(id)!.g;
        e.addEventListener('pointerdown', ev => { ev.preventDefault(); e.focus(); e.setPointerCapture(ev.pointerId); this.zug = id; this.gezogen = false; g0().gewaehlt?.(); });
        e.addEventListener('pointermove', ev => { if (this.zug === id && this.melden(g0(), this.ort(ev))) this.gezogen = true; });
        for (const n of ['pointerup', 'pointercancel'] as const) e.addEventListener(n, () => { if (this.zug !== id) return; this.zug = ''; g0().los?.(this.gezogen); });
        e.addEventListener('dblclick', () => g0().weg?.());
        e.addEventListener('keydown', ev => {
          const w = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, V2>)[ev.key], q = g0();
          if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); q.weg?.(); }
          if (q.los && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); q.los(false); }
          if (w) { ev.preventDefault(); const r = q.raster ?? 0.1; this.melden(q, [q.ort[0] + w[0] * r, q.ort[1] + w[1] * r]); }
        });
        this.oben.append(e);
        this.griffe.set(id, x);
      }
      x.g = g;
      x.e.setAttribute('transform', `translate(${this.x(g.ort[0]).toFixed(1)} ${this.y(g.ort[1]).toFixed(1)})`);
      x.e.setAttribute('aria-label', `${g.name}: ziehen oder Pfeiltasten`);
      x.e.dataset.farbe = g.farbe ?? '';
      x.e.classList.toggle('klein', !!g.klein);
      x.e.lastElementChild!.textContent = g.text ?? '';
    }
  }
  private melden(g: IPunktgriff, ort: V2): boolean {
    const r = g.raster ?? 0.1, [x0, y0, x1, y1] = this.bereich;
    const neu: V2 = [rund(Math.min(x1, Math.max(x0, ort[0])), r), rund(Math.min(y1, Math.max(y0, ort[1])), r)];
    if (neu[0] === g.ort[0] && neu[1] === g.ort[1]) return false;
    g.bewegt(neu);
    return true;
  }
  zu(): void { this.beobachter.disconnect(); this.el.remove(); }
}
