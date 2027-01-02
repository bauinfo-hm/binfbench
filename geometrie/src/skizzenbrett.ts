/** Die Zeichenfläche für Skizzen: zeichnen, auswählen, Bedingungen und Maße setzen, ziehen. Gerechnet wird in skizze.ts. */
import { Brett, type IPunktgriff } from './brett.ts';
import { el, kurz, rund, svg, wenigBewegung, zeichen, type V2 } from './helfer.ts';
import { analysieren, bedingen, BEDINGUNGEN, bestimmen, entfernen, gemessen, hatMass, loesen, messen, schenkel, strecke, umriss, vereinen, wackeln, type Bezug, type IAnalyse, type IBedingung, type ISkizze } from './skizze.ts';

type Was = 'p' | 'e' | 'b';
interface IDing { was: Was; i: number }
export interface ISkizzenlage { /** Andere Skizze als eben, also Ausschnitt und Auswahl neu */ neu: boolean; achse?: boolean; /** Muss nicht geschlossen sein */ offen?: boolean; schwer?: V2 | null; falsch?: boolean; /** Steht in der Leiste, solange nichts gewählt ist */ hinweis?: string; /** Was eine Einheit der Zeichnung ist: m oder mm */ einheit?: string; /** Zum Vergleich blass dahinter */ geist?: V2[][] }
type Werkzeug = 'wahl' | 'linie' | 'rechteck' | 'kreis' | 'bogen';
const WERKZEUGE: Record<Werkzeug, [name: string, zeichen: string, hilfe: string]> = {
  wahl: ['Auswählen', 'M6 3l12 9-6 1 3 7-3 1-3-7-3 4z', ''],
  linie: ['Linie', 'M5 19L19 5M5 17a2 2 0 1 0 0 4 2 2 0 1 0 0-4M19 3a2 2 0 1 0 0 4 2 2 0 1 0 0-4', 'Klick von Punkt zu Punkt. Ein Klick auf den ersten Punkt schließt den Umriss.'],
  rechteck: ['Rechteck', 'M4 6h16v12H4z', 'Klick auf eine Ecke, dann auf die gegenüberliegende.'],
  kreis: ['Kreis', 'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16M12 11v2M11 12h2', 'Klick auf die Mitte, dann auf den Rand.'],
  bogen: ['Bogen', 'M4 18A10 10 0 0 1 20 18M4 16a2 2 0 1 0 0 4 2 2 0 1 0 0-4M20 16a2 2 0 1 0 0 4 2 2 0 1 0 0-4', 'Klick auf Anfang und Ende, dann auf einen Punkt dazwischen.']
};
const WEG = 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13';
const gleich = (a: IDing, b: IDing): boolean => a.was === b.was && a.i === b.i;
const mitte = (a: V2, b: V2): V2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const weit = (a: V2, b: V2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export class Skizzenbrett {
  private brett: Brett;
  private s!: ISkizze; private lage!: ISkizzenlage; private a!: IAnalyse;
  private werkzeug: Werkzeug = 'wahl';
  private wahl: IDing[] = []; private streit: number[] = [];
  private meldung: (Node | string)[] = [];
  /** Beim Zeichnen schon gesetzte Stellen. p nennt einen vorhandenen Punkt. */
  private gesetzt: { ort: V2; p?: number; gerade?: string }[] = [];
  private zeiger: V2 | null = null;
  private zug: { ding: IDing | null; von: V2; px: V2; s: ISkizze; los: boolean; bereich: [number, number, number, number] } | null = null;
  private bereich: [number, number, number, number] = [-1, -1, 3, 3];
  private lauf = 0;
  private stand = el('button.freiheit', { type: 'button', onclick: () => this.wackelnLassen() });
  private unten = el('div.swahl', { role: 'status' });
  private knoepfe = new Map<Werkzeug, HTMLButtonElement>();
  get el(): HTMLElement { return this.brett.el; }

  constructor(name: string, private lesen: () => ISkizze, private schreiben: (s: ISkizze) => void, readonly kopf = el('div.skopf')) {
    this.brett = new Brett(name, this.bereich, () => this.malen());
    this.brett.rand = [62, 104]; this.brett.seitlich = 36;
    this.brett.el.classList.add('skizze');
    const leiste = el('div.sleiste', { role: 'group', 'aria-label': 'Zeichnen' });
    for (const [w, [n, pfad]] of Object.entries(WERKZEUGE) as [Werkzeug, [string, string, string]][]) {
      const k = el('button', { type: 'button', title: n, 'aria-label': n, onclick: (e: MouseEvent) => { this.nimm(w); if (!e.detail && w !== 'wahl') { this.zeiger = [0, 0]; this.brett.bild.focus(); this.malen(); } } } as never, zeichen(pfad));
      this.knoepfe.set(w, k); leiste.append(k);
    }
    leiste.append(el('button', { type: 'button', title: 'Ganz zeigen', 'aria-label': 'Ganze Skizze zeigen', onclick: () => { this.einpassen(); this.malen(); } }, zeichen('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5')));
    this.brett.el.append(el('div.soben', null, kopf, leiste), el('div.sunten', null, this.stand, this.unten));
    const b = this.brett.bild;
    b.addEventListener('pointerdown', e => this.runter(e));
    b.addEventListener('pointermove', e => this.bewegt(e));
    b.addEventListener('pointerup', e => this.hoch(e));
    b.addEventListener('pointercancel', () => { this.zug = null; });
    b.addEventListener('dblclick', () => { if (this.werkzeug === 'linie') { this.gesetzt = []; this.malen(); } });
    b.addEventListener('keydown', e => this.taste(e));
    b.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.005), this.brett.ort(e)); }, { passive: false });
  }
  zu(): void { cancelAnimationFrame(this.lauf); this.brett.zu(); }

  zeigen(s: ISkizze, lage: ISkizzenlage): void {
    cancelAnimationFrame(this.lauf); this.lauf = 0;
    const anders = s !== this.s, frisch = this.frisch;
    this.frisch = false;
    this.s = s; this.lage = lage;
    if (lage.neu) { this.wahl = []; this.gesetzt = []; this.meldung = []; this.streit = []; this.nimm('wahl', false); }
    this.wahl = this.wahl.filter(d => this.da(d)); this.streit = this.streit.filter(i => s.bedingungen[i]);
    if (anders || lage.neu) this.a = analysieren(s);
    if (lage.neu || (!this.zug && this.werkzeug === 'wahl' && (anders || frisch) && this.draussen())) this.einpassen();
    this.malen();
  }
  private da(d: IDing): boolean { return !!(d.was === 'p' ? this.s.punkte : d.was === 'e' ? this.s.elemente : this.s.bedingungen)[d.i]; }
  /** Gilt sofort, auch wenn das nächste Bild erst noch kommt: Der nächste Klick kann schneller sein. */
  private setze(s: ISkizze): void { this.s = s; this.a = analysieren(s); this.frisch = true; this.schreiben(s); }
  private frisch = false;
  private get e(): string { return this.lage.einheit ?? 'm'; }
  /** So genau wird ein neues Maß gerundet. */
  private get stufe(): number { return this.e === 'mm' ? 0.1 : 0.01; }

  /* ---------- Ausschnitt ---------- */
  private grenzen(): [number, number, number, number] {
    const p: V2[] = [[0, 0], ...this.s.punkte, ...this.s.elemente.flatMap(e => strecke(this.s, e)), ...(this.lage.geist ?? []).flat()], x = p.map(q => q[0]), y = p.map(q => q[1]);
    return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
  }
  private draussen(): boolean {
    const [x0, y0, x1, y1] = this.grenzen(), b = this.brett;
    return b.breite > 0 && (b.x(x0) < 6 || b.x(x1) > b.breite - 6 || b.y(y0) > b.hoehe - 60 || b.y(y1) < 6 || Math.max((x1 - x0) * b.mass, (y1 - y0) * b.mass) < 70);
  }
  private einpassen(): void {
    const [x0, y0, x1, y1] = this.grenzen(), m = Math.max(x1 - x0, y1 - y0, 0.2), r = m * 0.08;
    const leer = !this.s.elemente.length;
    this.stelle(leer ? (this.e === 'mm' ? [-20, -10, 60, 50] : [-1, -0.5, 3, 2.5]) : [x0 - r, y0 - r, x1 + r, y1 + r]);
  }
  private stelle(b: [number, number, number, number]): void { this.bereich = b; this.brett.setzeBereich(b); }
  private zoom(f: number, um: V2): void {
    const [x0, y0, x1, y1] = this.bereich, w = (x1 - x0) * f;
    if (w < 0.05 || w > 200) return;
    this.stelle([um[0] + (x0 - um[0]) * f, um[1] + (y0 - um[1]) * f, um[0] + (x1 - um[0]) * f, um[1] + (y1 - um[1]) * f]); this.malen();
  }
  /** Kästchen und Einrasten richten sich nach der Vergrößerung: 1, 2 oder 5 mal eine Zehnerpotenz */
  private get raster(): number { const z = 26 / this.brett.mass, e = 10 ** Math.floor(Math.log10(z)); return +([1, 2, 5, 10].map(f => f * e).find(v => v >= z)!).toFixed(6); }
  private get fein(): number { const r = this.raster; return +(/^[^1-9]*2/.test(r.toFixed(6)) ? r / 4 : r / 5).toFixed(6); }

  /* ---------- Zeichnen ---------- */
  private nimm(w: Werkzeug, malen = true): void {
    this.werkzeug = w; this.gesetzt = []; this.zeiger = null;
    if (w !== 'wahl') this.wahl = [];
    this.meldung = []; this.streit = [];
    for (const [n, k] of this.knoepfe) k.setAttribute('aria-pressed', String(n === w));
    this.brett.el.classList.toggle('zeichnet', w !== 'wahl');
    if (w === 'wahl') this.brett.bild.removeAttribute('tabindex'); else this.brett.bild.setAttribute('tabindex', '0');
    if (malen) this.malen();
  }
  /** Rastet auf vorhandene Punkte ein, sonst auf Waagerechte, Senkrechte oder Kästchen. */
  private fang(o: V2): { ort: V2; p?: number; gerade?: string } {
    const nah = 14 / this.brett.mass, p = this.s.punkte.map((q, i) => [weit(q, o), i]).filter(q => q[0] < nah).sort((a, b) => a[0] - b[0])[0];
    if (p) return { ort: this.s.punkte[p[1]], p: p[1] };
    const r = this.fein, q: V2 = [rund(o[0], r), rund(o[1], r)], v = this.werkzeug === 'linie' ? this.gesetzt.at(-1) : undefined;
    if (v && weit(v.ort, o) > nah) {
      if (Math.abs(o[1] - v.ort[1]) < nah * 0.7) return { ort: [q[0], v.ort[1]], gerade: 'waagerecht' };
      if (Math.abs(o[0] - v.ort[0]) < nah * 0.7) return { ort: [v.ort[0], q[1]], gerade: 'lotrecht' };
    }
    return { ort: q };
  }
  private stelleSetzen(o: V2): void {
    const f = this.fang(o), g = this.gesetzt, v = g.at(-1);
    if (v && weit(v.ort, f.ort) < 1e-6) { if (this.werkzeug === 'linie') this.gesetzt = []; this.malen(); return; }
    g.push(f);
    const noetig = { wahl: 9, linie: 2, rechteck: 2, kreis: 2, bogen: 3 }[this.werkzeug];
    if (g.length < noetig) { this.malen(); return; }
    let s: ISkizze = { punkte: this.s.punkte.slice(), elemente: this.s.elemente.slice(), bedingungen: this.s.bedingungen };
    const punkt = (x: { ort: V2; p?: number }): number => x.p ?? s.punkte.push(x.ort) - 1;
    const element = (art: string, p: number[], r = 0) => s.elemente.push({ art, p: [p[0], p[1] ?? -1, p[2] ?? -1], r, hilf: false }) - 1;
    const dazu = (art: string, a: number[]) => { const r = bedingen(s, { art, a: [a[0], a[1] ?? -1, a[2] ?? -1], wert: 0 }); if ('s' in r) s = r.s; };
    this.gesetzt = [];
    if (this.werkzeug === 'linie') {
      const a = punkt(g[0]), b = punkt(g[1]);
      if (s.elemente.some(e => e.art === 'linie' && e.p.includes(a) && e.p.includes(b))) { this.malen(); return; }
      const e = element('linie', [a, b]);
      const gerade = g[1].gerade ?? (Math.abs(g[0].ort[0] - g[1].ort[0]) < 1e-6 ? 'lotrecht' : Math.abs(g[0].ort[1] - g[1].ort[1]) < 1e-6 ? 'waagerecht' : '');
      if (gerade) dazu(gerade, [e]);
      // Weiter geht es vom neuen Punkt aus, außer der Zug ist an einem alten angekommen.
      if (g[1].p === undefined) this.gesetzt = [{ ort: s.punkte[b], p: b }];
    } else if (this.werkzeug === 'rechteck') {
      const [a, c] = [g[0].ort, g[1].ort];
      if (Math.abs(a[0] - c[0]) < 1e-6 || Math.abs(a[1] - c[1]) < 1e-6) { this.malen(); return; }
      const p = [punkt(g[0]), punkt({ ort: [c[0], a[1]] }), punkt(g[1]), punkt({ ort: [a[0], c[1]] })], e = [0, 1, 2, 3].map(i => element('linie', [p[i], p[(i + 1) % 4]]));
      e.forEach((x, i) => dazu(i % 2 ? 'lotrecht' : 'waagerecht', [x]));
    } else if (this.werkzeug === 'kreis') element('kreis', [punkt(g[0])], weit(g[0].ort, g[1].ort));
    else {
      const [a, b] = g.map(x => x.ort), c = o, d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
      if (Math.abs(d) < 1e-6) { this.meldung = ['Die drei Stellen liegen auf einer Geraden. Ein Bogen braucht eine Wölbung.']; this.malen(); return; }
      const q = [a, b, c].map(p => p[0] ** 2 + p[1] ** 2), m: V2 = [(q[0] * (b[1] - c[1]) + q[1] * (c[1] - a[1]) + q[2] * (a[1] - b[1])) / d, (q[0] * (c[0] - b[0]) + q[1] * (a[0] - c[0]) + q[2] * (b[0] - a[0])) / d];
      const A = punkt(g[0]), B = punkt(g[1]), M = punkt({ ort: m });
      // Bögen laufen gegen den Uhrzeiger. Liegt der dritte Punkt rechts der Strecke vom Anfang zum Ende, stimmt die Reihenfolge schon.
      element('bogen', (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0 ? [M, A, B] : [M, B, A]);
    }
    const l = loesen(s);
    this.meldung = [];
    this.setze(l ?? s);
  }

  /* ---------- Maus, Finger, Tasten ---------- */
  private ding(e: Event): IDing | null { const d = (e.target as Element).closest<SVGElement>('[data-ding]')?.dataset.ding; return d ? { was: d[0] as Was, i: +d.slice(1) } : null; }
  private runter(e: PointerEvent): void {
    if ((e.target as Element).closest('.pgriff') || e.button) return;
    e.preventDefault();
    const o = this.brett.ort(e);
    this.zug = { ding: this.ding(e), von: o, px: [e.clientX, e.clientY], s: this.s, los: false, bereich: this.bereich };
    this.brett.bild.setPointerCapture(e.pointerId);
    if (this.werkzeug !== 'wahl') { this.zeiger = o; this.stelleSetzen(o); }
  }
  private bewegt(e: PointerEvent): void {
    const z = this.zug, o = this.brett.ort(e);
    if (this.werkzeug !== 'wahl') { this.zeiger = o; if (z && Math.hypot(e.clientX - z.px[0], e.clientY - z.px[1]) > 14) z.los = true; if (this.gesetzt.length || e.pointerType === 'mouse') this.malen(); return; }
    if (!z || (!z.los && Math.hypot(e.clientX - z.px[0], e.clientY - z.px[1]) < 5)) return;
    z.los = true;
    if (z.ding?.was !== 'e') { const d: V2 = [(e.clientX - z.px[0]) / this.brett.mass, (e.clientY - z.px[1]) / this.brett.mass], [x0, y0, x1, y1] = z.bereich; this.stelle([x0 - d[0], y0 + d[1], x1 - d[0], y1 + d[1]]); this.malen(); return; }
    const x = z.s.elemente[z.ding.i], r = this.fein;
    if (x.art === 'kreis') { const l = loesen(this.s, { radius: [z.ding.i, Math.max(r, rund(weit(o, this.s.punkte[x.p[0]]), r))] }); if (l) this.setze(l); return; }
    const d: V2 = [rund(o[0] - z.von[0], r), rund(o[1] - z.von[1], r)], l = loesen(this.s, { punkte: new Map(x.p.filter(p => p >= 0).map(p => [p, [z.s.punkte[p][0] + d[0], z.s.punkte[p][1] + d[1]]])) });
    if (l) this.setze(l);
  }
  private hoch(e: PointerEvent): void {
    const z = this.zug; this.zug = null;
    if (!z) return;
    if (this.werkzeug !== 'wahl') { if (z.los && this.gesetzt.length) this.stelleSetzen(this.brett.ort(e)); return; }
    if (!z.los) this.tippen(z.ding); else if (z.ding) this.malen();
  }
  private tippen(d: IDing | null): void {
    this.meldung = []; this.streit = [];
    if (!d) this.wahl = [];
    else if (this.wahl.some(x => gleich(x, d))) this.wahl = this.wahl.filter(x => !gleich(x, d));
    else {
      const dazu = d.was === 'b' || this.wahl.some(x => x.was === 'b') ? [d] : [...this.wahl, d];
      // Führt das Dritte zu nichts, fängt die Auswahl damit neu an.
      this.wahl = dazu.length < 2 || this.moeglich(dazu) ? dazu : [d];
    }
    this.malen();
  }
  private taste(e: KeyboardEvent): void {
    if (e.key === 'Escape') { if (this.gesetzt.length) { this.gesetzt = []; this.malen(); } else if (this.werkzeug !== 'wahl') this.nimm('wahl'); else this.tippen(null); return; }
    if (this.werkzeug !== 'wahl') {
      const w = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, V2>)[e.key], r = this.raster;
      if (w) { e.preventDefault(); const z = this.zeiger ?? [0, 0]; this.zeiger = [rund(z[0] + w[0] * r, r), rund(z[1] + w[1] * r, r)]; this.malen(); }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.zeiger ??= [0, 0]; this.stelleSetzen(this.zeiger); }
      return;
    }
    const d = this.ding(e);
    if (d && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.tippen(d); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && (d || this.wahl.length)) { e.preventDefault(); this.loeschen(this.wahl.length ? this.wahl : [d!]); }
  }

  /* ---------- Bedingungen ---------- */
  private passt(d: IDing, was: string): boolean {
    if (was === 'p') return d.was === 'p';
    return d.was === 'e' && (was === 'e' || (this.s.elemente[d.i].art === 'linie') === (was === 'l'));
  }
  /** Bringt die Auswahl in die Reihenfolge, die eine Bedingung braucht. ganz: Es darf nichts fehlen. */
  private reihe(l: IDing[], nimmt: string[], ganz = true): IDing[] | null {
    if (ganz ? l.length !== nimmt.length : l.length > nimmt.length) return null;
    const rest = l.slice(), aus: IDing[] = [];
    for (const n of nimmt) { const i = rest.findIndex(d => this.passt(d, n)); if (i < 0) { if (ganz) return null; continue; } aus.push(...rest.splice(i, 1)); }
    return rest.length ? null : aus;
  }
  private moeglich(l: IDing[]): boolean { return Object.values(BEDINGUNGEN).some(b => b.nimmt.some(n => this.reihe(l, n, false))); }
  private passende(): [string, Bezug][] {
    return Object.entries(BEDINGUNGEN).flatMap(([art, b]) => { for (const n of b.nimmt) { const r = this.reihe(this.wahl, n); if (r) { const a = [-1, -1, -1] as Bezug; r.forEach((d, i) => { a[i] = d.i; }); return [[art, a] as [string, Bezug]]; } } return []; });
  }
  private name(b: IBedingung): string { const d = BEDINGUNGEN[b.art]; return d.mass ? `${d.name} ${kurz(b.wert)}${d.mass === '°' ? '°' : ` ${this.e}`}` : d.name; }
  private festlegen(art: string, a: Bezug): void {
    const b: IBedingung = { art, a, wert: 0 };
    if (hatMass(b)) b.wert = art === 'winkel' ? rund(gemessen(this.s, b), 1) || 1 : Math.max(this.stufe, rund(gemessen(this.s, b), this.stufe));
    const r = bedingen(this.s, b);
    this.streit = [];
    if ('s' in r) { this.meldung = []; this.wahl = hatMass(b) ? [{ was: 'b', i: r.s.bedingungen.length - 1 }] : []; this.setze(r.s); if (hatMass(b)) this.feldwunsch = true; return; }
    if (r.nein === 'doppelt') this.meldung = [hatMass(b) ? `${this.name({ ...b, wert: gemessen(this.s, b) })} steht schon fest. Das folgt aus dem, was du bereits festgelegt hast.` : `„${BEDINGUNGEN[art].name}“ gilt schon. Das folgt aus dem, was du bereits festgelegt hast.`];
    else {
      this.streit = r.mit;
      this.meldung = [`„${this.name(b)}“ geht nicht${r.mit.length ? ', rot markiert ist, was dagegen spricht.' : '. Es widerspricht dem, was schon festliegt.'}`, ...r.mit.slice(0, 2).map(i => el('button', { type: 'button', onclick: () => { const weg = entfernen(this.s, new Set(), new Set([i])), n = bedingen(weg, b); if ('s' in n) { this.meldung = []; this.streit = []; this.wahl = []; this.setze(n.s); } } }, `Dafür ohne „${this.name(this.s.bedingungen[i])}“`))];
    }
    this.malen();
  }
  private feldwunsch = false;
  private loeschen(l: IDing[]): void {
    const von = (w: Was) => new Set(l.filter(d => d.was === w && (w !== 'p' || d.i)).map(d => d.i));
    this.wahl = []; this.meldung = []; this.streit = [];
    this.setze(entfernen(this.s, von('e'), von('b'), von('p')));
  }
  private wackelnLassen(): void {
    if (!this.a.freiheiten || this.lauf) return;
    if (wenigBewegung()) { this.meldung = ['Was blau gezeichnet ist, lässt sich noch verschieben.']; this.malen(); return; }
    const s = this.s, l = this.a.richtungen.slice(0, 4), an = performance.now(), weite = 26 / this.brett.mass;
    const bild = (t: number) => {
      const i = Math.floor((t - an) / 800);
      if (i >= l.length) { this.lauf = 0; this.s = s; this.malen(); return; }
      this.s = wackeln(s, l[i], Math.sin((t - an) / 800 * 2 * Math.PI) * weite); this.malen(); this.s = s;
      this.lauf = requestAnimationFrame(bild);
    };
    this.lauf = requestAnimationFrame(bild);
  }

  /* ---------- Bild ---------- */
  private griffe(): IPunktgriff[] {
    if (this.werkzeug !== 'wahl') return [];
    return this.s.punkte.map((p, i): IPunktgriff => ({
      id: `p${i}`, ort: p, name: i ? `Punkt ${i}${this.a.fest[i] ? ', liegt fest' : ''}` : 'Nullpunkt', raster: this.fein, klein: true,
      farbe: this.wahl.some(d => d.was === 'p' && d.i === i) ? 'wahl' : this.offen.includes(i) ? 'offen' : !i ? 'null' : this.a.fest[i] ? '' : 'a',
      bewegt: o => { const l = i ? loesen(this.s, { punkte: new Map([[i, o]]) }) : null; if (l) { this.ziel = o; this.setze(l); } },
      weg: () => this.loeschen([{ was: 'p', i }]),
      los: bewegt => {
        if (!bewegt) { this.tippen({ was: 'p', i }); return; }
        // Auf einem anderen Punkt losgelassen: Aus zweien wird einer.
        const s = this.lesen(), hier = this.ziel ?? s.punkte[i], nah = 11 / this.brett.mass, j = s.punkte.findIndex((q, k) => k !== i && weit(q, hier) < nah);
        this.ziel = null;
        const v = j >= 0 ? vereinen(s, i, j) : null;
        if (v) { this.wahl = []; this.setze(v); }
      }
    }));
  }
  private ziel: V2 | null = null;
  private offen: number[] = [];
  private malen(): void {
    const b = this.brett, s = this.s;
    if (!s || !b.breite) return;
    const u = umriss(s), o: SVGElement[] = [b.raster(this.raster), b.linie([[-999, 0], [999, 0]], 'nullachse'), b.linie([[0, -999], [0, 999]], this.lage.achse ? 'achse' : 'nullachse')];
    if (this.lage.achse) o.push(b.text([0, 0], 'Drehachse', 'klein', 6, 70 - b.y(0)));
    this.offen = this.lage.offen ? [] : u.offen;
    for (const g of this.lage.geist ?? []) o.push(b.linie(g, 'geist', true));
    if (u.ringe.length && !this.lage.offen) o.push(svg('path', { d: u.ringe.map(r => b.weg(r, true)).join(''), class: `flaeche${this.lage.falsch ? ' falsch' : ''}` }));
    s.elemente.forEach((e, i) => {
      const g = this.wahl.some(d => d.was === 'e' && d.i === i), d = b.weg(strecke(s, e), e.art === 'kreis'), fest = this.a.festesElement[i];
      o.push(svg('g', { class: `strich${fest ? '' : ' frei'}${e.hilf ? ' hilf' : ''}${g ? ' gewaehlt' : ''}`, 'data-ding': `e${i}`, role: 'button', tabindex: this.werkzeug === 'wahl' ? 0 : undefined, 'aria-pressed': String(g), 'aria-label': `${e.art === 'linie' ? 'Linie' : e.art === 'kreis' ? 'Kreis' : 'Bogen'} ${i + 1}${fest ? ', liegt fest' : ''}` }, svg('path', { d, class: 'fang' }), svg('path', { d })));
    });
    if (this.lage.schwer) o.push(b.kreis(this.lage.schwer, 5, 'schwer'));
    if (!this.lauf) o.push(...this.zeichenMalen());
    o.push(...this.vorschau());
    const fokus = (document.activeElement as SVGElement | null)?.dataset?.ding;
    b.zeichnen(o, this.griffe());
    if (fokus) b.bild.querySelector<SVGElement>(`[data-ding="${fokus}"]`)?.focus({ preventScroll: true });
    const n = this.a.freiheiten;
    this.stand.hidden = !s.elemente.length;
    this.stand.className = `freiheit${n ? '' : ' voll'}`;
    this.stand.textContent = n ? `Noch ${n} ${n === 1 ? 'Freiheit' : 'Freiheiten'}` : 'Liegt ganz fest';
    this.stand.title = n ? 'Zeigt, was sich noch bewegen lässt' : 'Jeder Punkt ist durch Bedingungen und Maße bestimmt';
    this.leisteMalen();
  }
  private vorschau(): SVGElement[] {
    const b = this.brett, g = this.gesetzt, o: SVGElement[] = [];
    if (this.werkzeug === 'wahl') return o;
    this.s.punkte.forEach(p => o.push(b.kreis(p, 4, 'spunkt')));
    g.forEach(x => o.push(b.kreis(x.ort, 5, 'sneu')));
    if (!this.zeiger) return o;
    const f = this.fang(this.zeiger), a = g[0]?.ort;
    if (a && this.werkzeug === 'linie') o.push(b.linie([g.at(-1)!.ort, f.ort], 'svor'), b.text(mitte(g.at(-1)!.ort, f.ort), `${kurz(weit(g.at(-1)!.ort, f.ort))} ${this.e}${f.gerade ? ` ${f.gerade === 'waagerecht' ? '―' : '|'}` : ''}`, 'klein', 10, -8));
    if (a && this.werkzeug === 'rechteck') o.push(b.linie([a, [f.ort[0], a[1]], f.ort, [a[0], f.ort[1]]], 'svor', true), b.text(f.ort, `${kurz(Math.abs(f.ort[0] - a[0]))} × ${kurz(Math.abs(f.ort[1] - a[1]))} ${this.e}`, 'klein', 10, -8));
    if (a && this.werkzeug === 'kreis') o.push(b.kreis(a, weit(a, f.ort) * b.mass, 'svor'), b.text(f.ort, `R ${kurz(weit(a, f.ort))} ${this.e}`, 'klein', 10, -8));
    if (a && this.werkzeug === 'bogen') o.push(b.linie([...g.map(x => x.ort), f.ort], 'svor'));
    o.push(b.kreis(f.ort, f.p === undefined ? 4 : 9, f.p === undefined ? 'sneu' : 'sfang'));
    return o;
  }
  /** Zeichen an den Strichen und Maße daneben. Beides lässt sich anklicken. */
  private zeichenMalen(): SVGElement[] {
    const b = this.brett, s = this.s, o: SVGElement[] = [], voll = new Map<string, number>(), stufe = { breite: 0, hoehe: 0 };
    const P = (i: number): V2 => s.punkte[i], px = (p: V2): V2 => [b.x(p[0]), b.y(p[1])];
    const alle = s.punkte.slice(1), mx = px(alle.length ? [(Math.min(...alle.map(p => p[0])) + Math.max(...alle.map(p => p[0]))) / 2, (Math.min(...alle.map(p => p[1])) + Math.max(...alle.map(p => p[1]))) / 2] : [0, 0]);
    const [gx0, gy0] = this.grenzen();
    const gruppe = (nr: number, klasse: string, ...k: SVGElement[]) => { const d = s.bedingungen[nr]; return svg('g', { class: `${klasse}${this.wahl.some(x => x.was === 'b' && x.i === nr) ? ' gewaehlt' : ''}${this.streit.includes(nr) ? ' streit' : ''}`, 'data-ding': `b${nr}`, role: 'button', tabindex: this.werkzeug === 'wahl' ? 0 : undefined, 'aria-label': `Bedingung: ${this.name(d)}` }, svg('title', {}, this.name(d)), ...k); };
    const symbol = (nr: number, art: string, x: number, y: number) => o.push(gruppe(nr, 'bzeichen', svg('rect', { x: x - 9, y: y - 9, width: 18, height: 18, rx: 2 }), svg('path', { d: BEDINGUNGEN[art].zeichen, transform: `translate(${x - 7.2} ${y - 7.2}) scale(.6)` })));
    const platz = (k: string) => { const n = voll.get(k) ?? 0; voll.set(k, n + 1); return n; };
    const amElement = (nr: number, art: string, i: number) => {
      const e = s.elemente[i], n = platz(`e${i}`), d = (n % 2 ? -1 : 1) * Math.ceil(n / 2) * 21;
      if (e.art !== 'linie') { const l = strecke(s, e), q = px(l[Math.floor(l.length * (e.art === 'kreis' ? 0.875 : 0.5))]), m = px(P(e.p[0])), r = Math.hypot(q[0] - m[0], q[1] - m[1]) || 1; symbol(nr, art, q[0] - (q[0] - m[0]) / r * 15 + d, q[1] - (q[1] - m[1]) / r * 15); return; }
      const [A, B] = [px(P(e.p[0])), px(P(e.p[1]))], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, r: V2 = [(B[0] - A[0]) / l, (B[1] - A[1]) / l], m = mitte(A, B);
      // Zeichen innen, Maße außen
      const in_ = (mx[0] - m[0]) * -r[1] + (mx[1] - m[1]) * r[0] < 0 ? -1 : 1;
      symbol(nr, art, m[0] + r[0] * d - r[1] * in_ * 15, m[1] + r[1] * d + r[0] * in_ * 15);
    };
    const pfeil = (A: V2, B: V2) => { const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, r: V2 = [(B[0] - A[0]) / l, (B[1] - A[1]) / l], k = (p: V2, v: number) => `M${p[0] + r[0] * 7 * v - r[1] * 3.5} ${p[1] + r[1] * 7 * v + r[0] * 3.5}L${p[0]} ${p[1]}L${p[0] + r[0] * 7 * v + r[1] * 3.5} ${p[1] + r[1] * 7 * v - r[0] * 3.5}`; return `M${A[0]} ${A[1]}L${B[0]} ${B[1]}${l > 24 ? k(A, 1) + k(B, -1) : ''}`; };
    const mass = (nr: number, text: string, A: V2, B: V2, hilfen: [V2, V2][], T: V2 = mitte(A, B)) => {
      const w = text.length * 7.4 + 10;
      o.push(gruppe(nr, 'bmass', svg('path', { d: pfeil(A, B) + hilfen.map(([p, q]) => `M${p[0]} ${p[1]}L${q[0]} ${q[1]}`).join('') }), svg('rect', { x: T[0] - w / 2, y: T[1] - 11, width: w, height: 22 }), svg('text', { x: T[0], y: T[1] + 5 }, text)));
    };
    s.bedingungen.forEach((d, nr) => {
      const [i, j] = d.a, t = `${kurz(d.wert)}${d.art === 'winkel' ? '°' : ''}`;
      const entlang = (p: V2, q: V2, weg: number) => { const A = px(p), B = px(q), l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, r: V2 = [-(B[1] - A[1]) / l, (B[0] - A[0]) / l], m = mitte(A, B), v = (m[0] - mx[0]) * r[0] + (m[1] - mx[1]) * r[1] < 0 ? -weg : weg, A2: V2 = [A[0] + r[0] * v, A[1] + r[1] * v], B2: V2 = [B[0] + r[0] * v, B[1] + r[1] * v]; mass(nr, t, A2, B2, [[A, A2], [B, B2]]); };
      switch (d.art) {
        case 'waagerecht': case 'lotrecht': amElement(nr, d.art, i); break;
        case 'parallel': case 'rechtwinklig': case 'gleich': amElement(nr, d.art, i); amElement(nr, d.art, j); break;
        case 'tangente': amElement(nr, d.art, j); break;
        case 'laenge': { const [p, q] = s.elemente[i].p; entlang(P(p), P(q), 24 + 20 * platz(`m${i}`)); break; }
        case 'abstand': entlang(P(i), P(j), 24); break;
        case 'breite': { const A = px(P(i)), B = px(P(j)), y = b.y(gy0) + 26 + 24 * stufe.breite++; mass(nr, t, [A[0], y], [B[0], y], [[A, [A[0], y]], [B, [B[0], y]]]); break; }
        case 'hoehe': { const A = px(P(i)), B = px(P(j)), x = b.x(gx0) - 26 - 30 * stufe.hoehe++; mass(nr, t, [x, A[1]], [x, B[1]], [[A, [x, A[1]]], [B, [x, B[1]]]]); break; }
        case 'linienabstand': { const e = s.elemente[j], p = P(i), q = P(e.p[0]), r = P(e.p[1]), l = weit(q, r) || 1, u = ((p[0] - q[0]) * (r[0] - q[0]) + (p[1] - q[1]) * (r[1] - q[1])) / l / l; mass(nr, t, px(p), px([q[0] + (r[0] - q[0]) * u, q[1] + (r[1] - q[1]) * u]), []); break; }
        case 'radius': { const e = s.elemente[i], l = strecke(s, e), q = px(l[Math.floor(l.length * (e.art === 'kreis' ? 0.125 : 0.5))]), m = px(P(e.p[0])); mass(nr, `R ${t}`, m, q, []); break; }
        case 'winkel': {
          const A = s.elemente[i].p, B = s.elemente[j].p, [u, v] = schenkel(s, i, j), ecke = A.slice(0, 2).find(p => B.slice(0, 2).includes(p)), m = px(ecke === undefined ? mitte(P(A[0]), P(A[1])) : P(ecke));
          const ri = (p: Bezug, f: number) => Math.atan2((P(p[1])[1] - P(p[0])[1]) * f, (P(p[1])[0] - P(p[0])[0]) * f), w1 = ri(A, u); let w = ri(B, v) - w1;
          while (w > Math.PI) w -= 2 * Math.PI; while (w < -Math.PI) w += 2 * Math.PI;
          const R = 34, auf = (f: number, r = R): V2 => [m[0] + r * Math.cos(w1 + w * f), m[1] - r * Math.sin(w1 + w * f)], T = auf(0.5, R + 20);
          o.push(gruppe(nr, 'bmass', svg('path', { d: Array.from({ length: 13 }, (_, n) => `${n ? 'L' : 'M'}${auf(n / 12).join(' ')}`).join('') }), svg('rect', { x: T[0] - 18, y: T[1] - 11, width: 36, height: 22 }), svg('text', { x: T[0], y: T[1] + 5 }, t)));
          break;
        }
        case 'hoehengleich': case 'uebereinander': { const m = mitte(px(P(i)), px(P(j))); o.push(svg('path', { d: `M${px(P(i)).join(' ')}L${px(P(j)).join(' ')}`, class: 'bverweis' })); symbol(nr, d.art, m[0] + 21 * platz(`${m}`), m[1]); break; }
        case 'symmetrisch': { const A = px(P(i)), B = px(P(j)), m = mitte(A, B); o.push(svg('path', { d: `M${A.join(' ')}L${B.join(' ')}`, class: 'bverweis' })); symbol(nr, d.art, m[0], m[1] + 14 + 21 * platz(`${m}`)); break; }
        default: { const q = px(P(i)), n = platz(`p${i}`); symbol(nr, d.art, q[0] + 17 + 21 * n, q[1] + 17); }
      }
    });
    return o;
  }
  private leisteMalen(): void {
    const w = this.wahl, k = (name: string, pfad: string, tun: () => void, klasse = '') => el('button', { type: 'button', className: klasse, onclick: tun }, zeichen(pfad), name), weg = k('Löschen', WEG, () => this.loeschen(w), 'weg');
    const aktiv = document.activeElement;
    if (this.unten.contains(aktiv) && aktiv?.tagName === 'INPUT' && w[0]?.was === 'b' && aktiv.getAttribute('data-nr') === String(w[0].i) && !this.meldung.length) return;
    let inhalt: (Node | string)[];
    if (this.werkzeug !== 'wahl') inhalt = this.meldung.length ? [el('p', null, ...this.meldung)] : [el('p', null, WERKZEUGE[this.werkzeug][2]), this.gesetzt.length ? k('Fertig', 'M5 13l4 4L19 7', () => { this.gesetzt = []; this.malen(); }) : k('Fertig', 'M5 13l4 4L19 7', () => this.nimm('wahl'))];
    else if (this.meldung.length) inhalt = [el('p.nein', null, ...this.meldung.filter(x => typeof x === 'string')), ...this.meldung.filter(x => typeof x !== 'string')];
    else if (w[0]?.was === 'b') {
      const b = this.s.bedingungen[w[0].i], d = BEDINGUNGEN[b.art], nr = w[0].i;
      if (d.mass) {
        const e = el('input', { type: 'text', inputMode: 'decimal', value: kurz(b.wert, 4).replace(/\./g, ''), 'aria-label': d.name, 'data-nr': String(nr) });
        const nimm = () => {
          const v = +e.value.trim().replace(',', '.'), jetzt = this.lesen();
          if (!jetzt.bedingungen[nr] || v === jetzt.bedingungen[nr].wert) return;
          const gut = Number.isFinite(v) && v > 0 && v <= (d.mass === '°' ? 180 : 1000), r = gut ? messen(jetzt, nr, v) : null;
          e.blur();
          if (r) this.setze(r); else { this.meldung = [gut ? `Mit ${kurz(v)}${d.mass === '°' ? '°' : ` ${this.e}`} geht die Skizze nicht auf. Was sonst noch festliegt, lässt das nicht zu.` : 'Hier passt nur eine Zahl größer als null.']; this.malen(); }
        };
        e.onchange = nimm; e.onkeydown = x => { if (x.key === 'Enter') { nimm(); this.wahl = []; this.malen(); } if (x.key === 'Escape') { this.wahl = []; e.blur(); this.malen(); } };
        inhalt = [el('label', null, d.name, e, d.mass === '°' ? '°' : this.e), weg];
        if (this.feldwunsch) { this.feldwunsch = false; queueMicrotask(() => { e.focus({ preventScroll: true }); e.select(); }); }
      } else inhalt = [el('p', null, d.name), weg];
    } else if (w.length) {
      const e = w.every(d => d.was === 'e'), hilf = e && w.every(d => this.s.elemente[d.i].hilf);
      const zwei = w.length === 2 && w.every(d => d.was === 'p');
      inhalt = [...this.passende().map(([art, a]) => k(BEDINGUNGEN[art].name, BEDINGUNGEN[art].zeichen, () => this.festlegen(art, a))),
        ...(zwei ? [k('Zusammenlegen', 'M4 12h6M20 12h-6M7 9l3 3-3 3M17 9l-3 3 3 3', () => { const v = vereinen(this.s, w[0].i, w[1].i); if (v) { this.wahl = []; this.setze(v); } else { this.meldung = ['Diese Punkte lassen sich nicht zusammenlegen.']; this.malen(); } })] : []),
        ...(e ? [k(hilf ? 'Normaler Strich' : 'Hilfslinie', 'M4 20l3-3M10 14l3-3M16 8l3-3', () => { const s = { ...this.s, elemente: this.s.elemente.map((x, i) => w.some(d => d.i === i) ? { ...x, hilf: !hilf } : x) }; this.wahl = []; this.setze(s); })] : []),
        ...(w.some(d => d.was !== 'p' || d.i) ? [weg] : [])];
    } else inhalt = [el('p', null, this.lage.hinweis || (this.s.elemente.length ? 'Klick einen Strich oder Punkte an. Dann siehst du, was du festlegen kannst.' : 'Nimm oben ein Werkzeug und zeichne los.')), ...(this.a.freiheiten && this.s.elemente.length && !this.lage.hinweis ? [k('Rest vermaßen', BEDINGUNGEN.breite.zeichen, () => this.setze(bestimmen(this.s, this.stufe)))] : [])];
    this.unten.replaceChildren(...inhalt);
  }
}
