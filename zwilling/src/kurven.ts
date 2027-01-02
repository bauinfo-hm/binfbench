/** Messkurven: eine Zeile je Sensor, alle mit derselben Zeitachse. So sieht man, was sich gleichzeitig bewegt. */
import type { IAlarm, IBefund, ISpur } from './deutung.ts';
import { KLASSEN } from './deutung.ts';
import { de, el, klemme, svg, zeichen } from './helfer.ts';
import { rufname } from './stand.ts';
import { GROESSEN, JE_TAG, zeitpunkt } from './welt.ts';

const LINKS = 178, RECHTS = 14;
export interface ISicht { jetzt: number; gewaehlt: number; erwartung: boolean; wahrheit: boolean }
export const mitEinheit = (v: number, was: string): string => { const g = GROESSEN[was]; return g.schalter ? v ? 'offen' : 'zu' : `${de(v, g.stellen)} ${g.einheit}`; };
export const alarmText = (m: IAlarm): string => m.grund === 'Abweichung' ? KLASSEN[m.klasse] : m.grund;

export class Kurven {
  readonly el = el('div.kurven', { tabIndex: 0, role: 'region', 'aria-label': 'Messkurven' });
  private liste = el('div.zeilen');
  private zeiger = el('div.zeiger', { 'aria-hidden': 'true' });
  private merkt = el('div.merkt', { hidden: true });
  private breite = 0;
  private hoehe = 0;
  private befund: IBefund | null = null;
  private sicht: ISicht = { jetzt: 0, gewaehlt: 0, erwartung: true, wahrheit: false };
  private beobachter = new ResizeObserver(() => { if (this.el.clientWidth !== this.breite || this.el.clientHeight !== this.hoehe) { this.breite = this.el.clientWidth; this.hoehe = this.el.clientHeight; this.malen(); } });
  constructor(private waehlen: (id: number) => void, private springen: (i: number) => void) {
    this.el.append(this.liste, this.zeiger, this.merkt);
    this.beobachter.observe(this.el);
    let zieht = false;
    const zeit = (e: PointerEvent): number => Math.round(klemme((e.clientX - this.el.getBoundingClientRect().left - this.links) / this.weite, 0, 1) * (this.n - 1));
    this.liste.addEventListener('pointerdown', e => { if ((e.target as Element).closest('button') || !this.n) return; zieht = true; this.springen(zeit(e)); });
    addEventListener('pointerup', this.los = () => { zieht = false; });
    this.liste.addEventListener('pointermove', e => { if (!this.n) return; if (zieht) this.springen(zeit(e)); this.zeigen(e, zeit(e)); });
    this.liste.addEventListener('pointerleave', () => { this.merkt.hidden = true; });
  }
  private los: () => void;
  private get n(): number { return this.befund?.welt.n ?? 0; }
  private get links(): number { return this.breite < 560 ? 122 : LINKS; }
  private get weite(): number { return Math.max(60, this.breite - this.links - RECHTS); }

  zeigeBefund(b: IBefund, s: ISicht): void { this.befund = b; this.sicht = s; this.malen(); }
  /** Nur die Zeit hat sich geändert */
  zeit(jetzt: number): void {
    this.sicht.jetzt = jetzt;
    const x = this.links + jetzt / Math.max(1, this.n - 1) * this.weite;
    this.zeiger.style.transform = `translateX(${x.toFixed(1)}px)`; this.zeiger.style.height = `${this.liste.offsetHeight}px`;
    this.liste.style.setProperty('--frei', `${(x - this.links).toFixed(1)}px`);
  }

  private malen(): void {
    const b = this.befund;
    if (!b || !this.breite) return;
    const W = this.weite, tage = b.stand.tage, schritt = W / tage > 24 ? 5 : 10, x = (i: number): number => i / Math.max(1, this.n - 1) * W, lernt = b.stand.deutung.lernen * JE_TAG;
    const achse = svg('svg', { class: 'achse', width: W, height: 20, 'aria-hidden': 'true' });
    for (let t = schritt; t < tage; t += schritt) achse.append(svg('text', { x: x(t * JE_TAG), y: 14 }, zeitpunkt(b.stand.jahreszeit, t * JE_TAG).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', timeZone: 'UTC' })));
    this.liste.replaceChildren(...b.spuren.map(q => this.zeile(b, q, W, x, lernt, schritt)), el('div.reihe2', { style: `grid-template-columns:${this.links}px ${W}px` }, el('span', null, ''), achse as unknown as HTMLElement));
    this.zeiger.hidden = !b.spuren.length;
    this.zeit(this.sicht.jetzt);
  }
  private zeile(b: IBefund, q: ISpur, W: number, x: (i: number) => number, lernt: number, schritt: number): HTMLElement {
    const s = this.sicht, gross = q.s.id === s.gewaehlt, H = Math.round(klemme((this.hoehe - 26) / b.spuren.length, gross ? 96 : 50, 120)), g = GROESSEN[q.s.groesse], wahr = b.welt.reihe(q.s.platz, q.s.groesse), P = q.punkte;
    let u = Infinity, o = -Infinity;
    const nimm = (v: number): void => { if (v < u) u = v; if (v > o) o = v; };
    for (const p of P) { nimm(p.wert); if (s.erwartung && !Number.isNaN(p.soll)) { nimm(p.soll - p.breite); nimm(p.soll + p.breite); } }
    if (s.wahrheit) for (let i = 0; i < wahr.length; i += 12) nimm(wahr[i]);
    if (u > o) { u = 0; o = 1; }
    const fehlt = g.spanne - (o - u); if (fehlt > 0) { u -= fehlt / 2; o += fehlt / 2; }
    const y = (v: number): number => H - 5 - (v - u) / (o - u) * (H - 10);
    /** Je Bildspalte nur kleinster und größter Wert, damit auch 8000 Messungen flott gezeichnet sind. Lücken bleiben Lücken. */
    const linie = (punkte: Iterable<[number, number]>, luecke: number): string => {
      let d = '', spalte = -1, a = 0, kl = 0, gr = 0, z = 0, vor = -1e9;
      const fertig = (): void => { if (spalte < 0) return; d += `L${spalte} ${y(a).toFixed(1)}`; if (kl !== gr) d += `L${spalte} ${y(kl).toFixed(1)}L${spalte} ${y(gr).toFixed(1)}L${spalte} ${y(z).toFixed(1)}`; };
      for (const [i, v] of punkte) {
        const c = Math.round(x(i));
        if (i - vor > luecke) { fertig(); spalte = -1; d += `M${c} ${y(v).toFixed(1)}`; }
        if (c !== spalte) { fertig(); spalte = c; a = kl = gr = z = v; } else { kl = Math.min(kl, v); gr = Math.max(gr, v); z = v; }
        vor = i;
      }
      fertig();
      return d;
    };
    const takt = (q.s.intervall ?? b.stand.netz.intervall) / 10, bild = svg('svg', { width: W, height: H, class: 'bild', 'aria-hidden': 'true' });
    bild.append(svg('rect', { class: 'lernt', x: 0, y: 0, width: x(lernt), height: H }));
    for (let t = schritt; t < b.stand.tage; t += schritt) bild.append(svg('path', { class: 'raster', d: `M${x(t * JE_TAG)} 0V${H}` }));
    const innen = svg('g', { class: 'bisjetzt' });
    for (const m of q.alarme) innen.append(svg('rect', { class: 'alarm', x: x(m.von), y: 0, width: Math.max(3, x(m.bis) - x(m.von)), height: H }));
    if (s.erwartung) {
      const band: [number, number, number][] = [];
      let spalte = -1;
      for (const p of P) { const c = Math.round(x(p.i)); if (Number.isNaN(p.soll) || c === spalte) continue; spalte = c; band.push([c, y(p.soll + p.breite), y(p.soll - p.breite)]); }
      if (band.length > 1) innen.append(svg('path', { class: 'band', d: `M${band.map(k => `${k[0]} ${k[1].toFixed(1)}`).join('L')}L${[...band].reverse().map(k => `${k[0]} ${k[2].toFixed(1)}`).join('L')}Z` }));
    }
    if (s.wahrheit) innen.append(svg('path', { class: 'wahr', d: linie((function* () { for (let i = 0; i < wahr.length; i += 3) yield [i, wahr[i]] as [number, number]; })(), 1e8) }));
    innen.append(svg('path', { class: 'gemessen', d: linie(P.map(p => [p.i, p.wert] as [number, number]), takt * 3 + 1) }));
    if (!P.length) bild.append(svg('text', { x: 8, y: H / 2 + 5 }, 'Es kommt nichts an.'));
    bild.append(innen);
    // Was gemeldet wurde, steht auch als Wort da.
    let ende = -1;
    for (const m of q.alarme) { const a = Math.min(x(m.von) + 4, W - 130); if (a < ende) continue; ende = a + 130; innen.append(svg('text', { class: 'wort', x: Math.max(0, a), y: 13 }, alarmText(m))); }
    if (gross) bild.append(svg('text', { class: 'skala', x: 3, y: 12 }, de(o, g.stellen)), svg('text', { class: 'skala', x: 3, y: H - 4 }, de(u, g.stellen)));
    const name = rufname(b.stand, q.s);
    return el('div.reihe2', { className: `reihe2${gross ? ' jetzt' : ''}`, style: `grid-template-columns:${this.links}px ${W}px` },
      el('button.name', { type: 'button', 'aria-pressed': String(gross), title: name, onclick: () => this.waehlen(gross ? 0 : q.s.id) }, zeichen(g.pfad), el('span', null, el('b', null, g.name), el('small', null, name.replace(`${g.name}, `, '')))), bild as unknown as HTMLElement);
  }
  private zeigen(e: PointerEvent, i: number): void {
    const z = (e.target as Element).closest('.reihe2'), b = this.befund!, nr = z ? [...this.liste.children].indexOf(z) : -1, q = b.spuren[nr];
    if (!q || i > this.sicht.jetzt) { this.merkt.hidden = true; return; }
    let p = q.punkte[0]; for (const k of q.punkte) { if (k.i > i) break; p = k; }
    const m = q.alarme.find(a => i >= a.von - 3 && i <= a.bis + 3);
    this.merkt.replaceChildren(el('b', null, p && p.i <= i ? mitEinheit(p.wert, q.s.groesse) : 'noch nichts'), ...(p && p.i <= i && this.sicht.erwartung && !Number.isNaN(p.soll) ? [el('span', null, `erwartet ${mitEinheit(p.soll, q.s.groesse)}`)] : []), el('span', null, wann(b, p && p.i <= i ? p.i : i)), ...(m ? [el('span', null, alarmText(m))] : []));
    this.merkt.hidden = false;
    const r = this.el.getBoundingClientRect(), x = e.clientX - r.left, rechts = x > this.breite - 190;
    this.merkt.style.transform = `translate(${rechts ? x - 14 - this.merkt.offsetWidth : x + 14}px,${Math.min(e.clientY - r.top + this.el.scrollTop, this.el.scrollTop + this.el.clientHeight - this.merkt.offsetHeight - 4)}px)`;
  }
  zu(): void { this.beobachter.disconnect(); removeEventListener('pointerup', this.los); this.el.remove(); }
}
export const wann = (b: IBefund, i: number, kurz = false): string => zeitpunkt(b.stand.jahreszeit, i).toLocaleString('de-DE', { ...(kurz ? {} : { weekday: 'short' }), day: 'numeric', month: kurz ? 'numeric' : 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
