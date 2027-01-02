/** Ein Modell für den 3D-Drucker vorbereiten: verkleinern, richtig hinlegen, prüfen, als STL in Millimetern speichern */
import { de, einheit, el, kreuz, kurz, laden, minus, punkt, type V3 } from './helfer.ts';
import { alsStl, volumen, type INetz } from './kern.ts';
import type { Halter } from './station.ts';

/** Übliche Grenzen von Druckern, die Kunststoff in Schichten auftragen. Der eigene Drucker kann mehr oder weniger. */
const BETT = 220, WAND = 0.8, STEIL = Math.cos(Math.PI / 4), PLA = 1.24;
/** Sechs Arten, ein Modell hinzulegen: welche Achse danach nach oben zeigt */
const LAGEN: ((p: V3) => V3)[] = [p => p, p => [p[0], -p[1], -p[2]], p => [p[0], -p[2], p[1]], p => [p[0], p[2], -p[1]], p => [-p[2], p[1], p[0]], p => [p[2], p[1], -p[0]]];
interface IBefund { b: V3; standflaeche: number; ueberhang: number; duenn: number; stuecke: number; gramm: number }

const drehen = (n: INetz, lage: number): INetz => ({ ...n, ecken: n.ecken.map(LAGEN[lage]) });
/** Ins Kleine übersetzt: Millimeter, Unterkante bei null, mittig */
function klein(n: INetz, mm: number): { n: INetz; f: number } {
  const u: V3 = [Infinity, Infinity, Infinity], o: V3 = [-Infinity, -Infinity, -Infinity];
  for (const e of n.ecken) for (let i = 0; i < 3; i++) { u[i] = Math.min(u[i], e[i]); o[i] = Math.max(o[i], e[i]); }
  const f = mm / Math.max(...minus(o, u));
  return { f, n: { ...n, ecken: n.ecken.map(e => [(e[0] - (u[0] + o[0]) / 2) * f, (e[1] - (u[1] + o[1]) / 2) * f, (e[2] - u[2]) * f]) } };
}
function unten(n: INetz): { stand: number; haengt: number; alles: number } {
  let stand = 0, haengt = 0, alles = 0;
  for (const d of n.dreiecke) {
    const [a, b, c] = d.map(i => n.ecken[i]), q = kreuz(minus(b, a), minus(c, a)), l = Math.hypot(...q);
    if (!l) continue;
    alles += l / 2;
    if (-q[2] / l > 0.999 && Math.max(a[2], b[2], c[2]) < 0.05) stand += l / 2; else if (-q[2] / l > STEIL + 1e-6) haengt += l / 2;
  }
  return { stand, haengt, alles };
}
/** Misst an den größten Dreiecken, wie weit es nach innen bis zur anderen Seite ist. Eine Stichprobe, kein Beweis. */
function duennste(n: INetz): number {
  const t = n.dreiecke.map(d => { const [a, b, c] = d.map(i => n.ecken[i]), ab = minus(b, a), ac = minus(c, a), q = kreuz(ab, ac); return { a, ab, ac, q, l: Math.hypot(...q) }; }).filter(x => x.l > 1e-9), probe = t.slice().sort((x, y) => y.l - x.l).slice(0, Math.min(300, Math.floor(6e6 / t.length)));
  let min = Infinity;
  for (const p of probe) {
    const r = einheit(p.q).map(v => -v) as V3, o = p.a.map((v, i) => v + (p.ab[i] + p.ac[i]) * 0.31 + r[i] * 1e-4) as V3;
    for (const x of t) {
      const h = kreuz(r, x.ac), det = punkt(x.ab, h);
      // Nur Flächen, durch die der Strahl den Körper wieder verlässt, und die ihm ungefähr gegenüberliegen
      if (punkt(r, x.q) / x.l < 0.5 || Math.abs(det) < 1e-12) continue;
      const s = minus(o, x.a), u = punkt(s, h) / det;
      if (u < 0 || u > 1) continue;
      const q = kreuz(s, x.ab), v = punkt(r, q) / det;
      if (v < 0 || u + v > 1) continue;
      const w = punkt(x.ac, q) / det;
      if (w > 1e-3 && w < min) min = w;
    }
  }
  return min;
}
function stuecke(n: INetz): number {
  const v = n.ecken.map((_, i) => i), wurzel = (i: number): number => { while (v[i] !== i) i = v[i] = v[v[i]]; return i; };
  for (const [a, b, c] of n.dreiecke) { v[wurzel(a)] = wurzel(b); v[wurzel(b)] = wurzel(c); }
  return new Set(n.dreiecke.map(d => wurzel(d[0]))).size;
}
export function druckPruefen(n: INetz): IBefund {
  const o: V3 = [0, 0, 0], u: V3 = [0, 0, 0];
  for (const e of n.ecken) for (let i = 0; i < 3; i++) { o[i] = Math.max(o[i], e[i]); u[i] = Math.min(u[i], e[i]); }
  const f = unten(n);
  return { b: minus(o, u), standflaeche: f.stand, ueberhang: f.haengt / (f.alles || 1), duenn: duennste(n), stuecke: stuecke(n), gramm: Math.abs(volumen(n)) / 1000 * PLA };
}

const groesse = (n: INetz): number => { let g = 0; for (let i = 0; i < 3; i++) { let u = Infinity, o = -Infinity; for (const e of n.ecken) { u = Math.min(u, e[i]); o = Math.max(o, e[i]); } g = Math.max(g, o - u); } return g; };
/** letztes liefert das Netz in Metern. */
export function druck(h: Halter<any>, letztes: () => INetz | null, bessern?: (maengel: string) => void): HTMLDetailsElement {
  let vonHand = false;
  let mm = 0, lage = 0, warten = 0;
  const regler = el('input', { type: 'range', id: 'druckmass', min: '10', max: '250', step: '1', value: '80' }), aus = el('output', { htmlFor: 'druckmass' });
  const text = el('p'), liste = el('ul.pruefungen'), knopf = el('button.knopf', { type: 'button' }, 'STL für den Drucker');
  const legen = el('button.knopf.zweit', { type: 'button', title: 'Sucht unter sechs Lagen die mit den wenigsten freien Unterseiten' }, 'Günstig hinlegen');
  const hilfe = el('button.knopf.zweit', { type: 'button', hidden: true }, 'KI soll das beheben');
  const d = el('details.druck', null, el('summary', null, 'Für den 3D-Druck vorbereiten'), el('div.regler', null, el('label', { htmlFor: 'druckmass' }, 'Längste Seite im Druck'), aus, regler), text, liste, el('div.reihe', null, knopf, legen, hilfe));
  const rechnen = () => {
    const n = letztes();
    // Was klein genug ist, wird zuerst in Originalgröße vorgeschlagen.
    const echt = n ? groesse(n) * 1000 : 0;
    if (!vonHand) { mm = echt && echt <= BETT ? echt : 80; regler.value = String(Math.round(mm)); }
    aus.textContent = `${kurz(mm / 10, 1)} cm`; knopf.disabled = legen.disabled = !n;
    if (!n) { text.textContent = 'Noch gibt es keinen Körper.'; liste.replaceChildren(); return; }
    const k = klein(drehen(n, lage), mm), b = druckPruefen(k.n), m = b.b.map(v => de(v / 10, 1));
    const faktor = 1000 / k.f, massstab = Math.abs(faktor - 1) < 0.005 ? 'Originalgröße' : faktor > 1 ? `Maßstab 1 : ${kurz(faktor, faktor < 10 ? 1 : 0)}` : `${kurz(1 / faktor, 1)}-fach vergrößert`;
    text.textContent = `${m.join(' × ')} cm groß, ${massstab}. Massiv gedruckt wären es ${kurz(b.gramm, 0)} g PLA, mit der üblichen Füllung deutlich weniger.`;
    const zeilen: [boolean, string, string][] = [
      [b.stuecke === 1, 'Ein Stück', b.stuecke === 1 ? 'Alles hängt zusammen.' : `${b.stuecke} lose Teile, die nebeneinander oder ineinander liegen.`],
      [Math.max(b.b[0], b.b[1], b.b[2]) <= BETT, 'Größe', b.b.every(v => v <= BETT) ? `Passt in einen üblichen Drucker mit ${BETT / 10} cm.` : `Größer als die üblichen ${BETT / 10} cm.`],
      [b.standflaeche > 0.1 * b.b[0] * b.b[1], 'Stand', b.standflaeche > 0.1 * b.b[0] * b.b[1] ? 'Steht auf einer ebenen Fläche.' : 'Berührt das Druckbett kaum. Leg es anders hin oder gib ihm einen Fuß.'],
      [b.ueberhang < 0.005, 'Überhang', b.ueberhang < 0.005 ? 'Nichts hängt flacher als 45° in der Luft.' : `${kurz(Math.max(1, b.ueberhang * 100), 0)} % der Oberfläche hängen frei. Dort baut das Druckprogramm Stützen.`],
      [b.duenn >= WAND, 'Dünnste Stelle', Number.isFinite(b.duenn) ? `etwa ${de(b.duenn, 1)} mm, nötig sind ${de(WAND, 1)} mm.${b.duenn < WAND ? ' Druck größer oder mach sie dicker.' : ''}` : 'nicht messbar']
    ];
    liste.replaceChildren(...zeilen.map(([gut, name, t]) => el('li', { className: gut ? 'gut' : 'schlecht' }, el('span', null, el('b', null, name, el('span.nurton', null, gut ? ' (in Ordnung)' : ' (prüfen)')), ` ${t}`))));
    const maengel = zeilen.filter(z => !z[0]);
    hilfe.hidden = !bessern || !maengel.length;
    hilfe.onclick = () => bessern?.(maengel.map(([, name, t]) => `${name}: ${t}`).join('\n'));
    liste.querySelectorAll('li').forEach((li, i) => li.prepend(h.haken(zeilen[i][0])));
  };
  const bald = () => { clearTimeout(warten); warten = window.setTimeout(() => { if (d.open && d.isConnected) rechnen(); }, 250); };
  regler.oninput = () => { vonHand = true; mm = +regler.value; aus.textContent = `${kurz(mm / 10, 1)} cm`; bald(); };
  legen.onclick = () => { const n = letztes(); if (!n) return; const note = LAGEN.map((_, i) => { const f = unten(klein(drehen(n, i), 100).n); return f.haengt - f.stand * 0.5 + i * 1e-6; }); lage = note.indexOf(Math.min(...note)); rechnen(); };
  knopf.onclick = () => { const n = letztes(); if (n) laden('druck.stl', alsStl(klein(drehen(n, lage), mm).n), 'model/stl'); };
  d.addEventListener('toggle', () => { if (d.open) rechnen(); });
  h.eigenes(d);
  h.nachher(() => { if (d.open) bald(); });
  return d;
}
