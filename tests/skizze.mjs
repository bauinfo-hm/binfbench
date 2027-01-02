// Prüft den Löser für Skizzen mit Bedingungen, ohne Browser: node tests/skizze.mjs
import { analysieren, bedingen, bestimmen, entfernen, loesen, messen, saeubern, umriss, vereinen, gemessen, wackeln } from '../geometrie/src/skizze.ts';

const nah = (a, b, was, t = 1e-5) => { if (!(Math.abs(a - b) <= t)) throw new Error(`${was}: ${a} statt ${b}`); };
const gleich = (a, b, was) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${was}: ${JSON.stringify(a)} statt ${JSON.stringify(b)}`); };
const L = (a, b, hilf = false) => ({ art: 'linie', p: [a, b, -1], r: 0, hilf });
const B = (art, a, wert = 0) => ({ art, a: [...a, -1, -1].slice(0, 3), wert });
const ja = (s, b) => { const r = bedingen(s, b); if (!r.s) throw new Error(`${b.art} ${b.a}: ${JSON.stringify(r)}`); return r.s; };
const laenge = (s, e) => { const [a, b] = s.elemente[e].p.map(i => s.punkte[i]); return Math.hypot(a[0] - b[0], a[1] - b[1]); };
const frei = s => analysieren(s).freiheiten;

// Ein schiefes Viereck: 8 Koordinaten, jede Bedingung nimmt eine Freiheit weg
let s = { punkte: [[0, 0], [0.1, 0.2], [3.1, 0.1], [2.9, 2.2], [0.2, 1.9]], elemente: [L(1, 2), L(2, 3), L(3, 4), L(4, 1)], bedingungen: [] };
gleich(frei(s), 8, 'freies Viereck');
for (const [n, b] of [[7, B('waagerecht', [0])], [6, B('lotrecht', [1])], [5, B('parallel', [0, 2])], [4, B('rechtwinklig', [2, 3])], [3, B('laenge', [0], 4)], [2, B('laenge', [1], 2.5)]]) { s = ja(s, b); gleich(frei(s), n, `nach ${b.art}`); }
gleich(bedingen(s, B('lotrecht', [3])).nein, 'doppelt', 'vierte Seite steht schon senkrecht');
gleich(bedingen(s, B('laenge', [2], 4)).nein, 'doppelt', 'gegenüberliegende Seite ist schon 4 m lang');
const streit = bedingen(s, B('laenge', [2], 5));
gleich(streit.nein, 'widerspruch', 'gegenüberliegende Seite kann nicht 5 m lang sein');
gleich(streit.mit.includes(4), true, 'Im Weg steht die Länge 4 m');
s = vereinen(s, 0, 1);
gleich(frei(s), 0, 'am Nullpunkt festgemacht'); gleich(s.punkte.length, 4, 'ein Punkt weniger');
nah(Math.abs(umriss(s).ringe[0].reduce((a, p, i, l) => { const q = l[(i + 1) % l.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2), 10, 'Fläche');
s = messen(s, 4, 9); nah(laenge(s, 0), 9, 'Maß geändert'); nah(laenge(s, 2), 9, 'Gegenseite folgt'); nah(laenge(s, 1), 2.5, 'Höhe bleibt');

// Langloch: zwei Linien, zwei Bögen, tangential über gemeinsame Punkte
let o = { punkte: [[0, 0], [2, 0.2], [0.1, -0.5], [2, -0.4], [2.1, 0.6], [0, 0.5]], elemente: [L(2, 3), { art: 'bogen', p: [1, 3, 4], r: 0, hilf: false }, L(4, 5), { art: 'bogen', p: [0, 5, 2], r: 0, hilf: false }], bedingungen: [] };
o = loesen(o);
for (const b of [B('tangente', [0, 1]), B('tangente', [2, 1]), B('tangente', [0, 3]), B('tangente', [2, 3]), B('waagerecht', [0]), B('radius', [1], 0.4), B('hoehengleich', [0, 1])]) { const r = bedingen(o, b); if (r.s) o = r.s; else gleich(r.nein, 'doppelt', `Langloch ${b.art}`); }
o = ja(o, B('abstand', [0, 1], 3));
gleich(frei(o), 0, 'Langloch bestimmt'); gleich(umriss(o).ringe.length, 1, 'Langloch geschlossen');
nah(o.punkte[1][0], 3, 'Mitte rechts'); nah(Math.hypot(o.punkte[5][0], o.punkte[5][1]), 0.4, 'linker Radius folgt dem rechten');

// Symmetrie, Mitte, Punkt auf Linie, Winkel, Kreis berührt Linie
let m = { punkte: [[0, 0], [0, 3], [-1, 0.3], [1.3, 0.1], [0.2, 1.8], [2, 2]], elemente: [L(0, 1, true), L(2, 3), L(3, 4), L(4, 2), { art: 'kreis', p: [5, -1, -1], r: 0.5, hilf: false }], bedingungen: [] };
for (const b of [B('lotrecht', [0]), B('symmetrisch', [2, 3, 0]), B('auf', [4, 0]), B('winkel', [1, 2], 60), B('laenge', [1], 2), B('tangente', [2, 4])]) m = ja(m, b);
nah(m.punkte[2][0], -m.punkte[3][0], 'gespiegelt'); nah(laenge(m, 2), 2, 'gleichseitig'); nah(laenge(m, 3), 2, 'gleichseitig');
nah(gemessen(m, B('linienabstand', [5, 2])), m.elemente[4].r, 'Kreis berührt die Linie');
nah(gemessen(m, B('winkel', [2, 3])), 60, 'dritter Winkel', 1e-4);

// Ziehen: Der gezogene Punkt folgt der Hand, soweit die Bedingungen es zulassen.
let z = { punkte: [[0, 0], [2, 0]], elemente: [L(0, 1)], bedingungen: [B('laenge', [0], 2)] };
z = loesen(z, { punkte: new Map([[1, [0, 5]]]) });
nah(z.punkte[1][0], 0, 'Zirkel'); nah(z.punkte[1][1], 2, 'Zirkel');
const a = analysieren(z); gleich([a.freiheiten, a.fest], [1, [true, false]], 'eine Drehung bleibt');
nah(laenge(wackeln(z, a.richtungen[0], 0.5), 0), 2, 'Beim Wackeln bleibt die Länge');

// Rest vermaßen: Danach liegt alles fest, und nichts hat sich sichtbar bewegt.
const roh = { punkte: [[0, 0], [1, 1], [4, 1], [4, 2.5], [3, 3.5], [1, 3], [2, 2]], elemente: [L(1, 2), L(2, 3), L(3, 4), L(4, 5), L(5, 1), { art: 'kreis', p: [6, -1, -1], r: 0.4, hilf: false }], bedingungen: [] }, v = bestimmen(roh);
gleich(frei(v), 0, 'vermaßt'); gleich([...analysieren(v).ueberzaehlig], [], 'nichts doppelt');
roh.punkte.forEach((p, i) => nah(Math.hypot(p[0] - v.punkte[i][0], p[1] - v.punkte[i][1]), 0, `Punkt ${i} bleibt`, 0.02));

// Löschen räumt auf, Unfug aus fremden Dateien fällt heraus
const w = entfernen(s, new Set([1]), new Set());
gleich([w.elemente.length, w.bedingungen.some(b => b.art === 'lotrecht')], [3, false], 'Linie gelöscht');
gleich(umriss(w).offen.length, 2, 'danach offen');
gleich(saeubern({ punkte: [[5, 5], [1, 1]], elemente: [L(0, 9), L(0, 1), { art: 'x', p: [0, 0, 0], r: 1, hilf: false }], bedingungen: [B('laenge', [0], 1), B('waagerecht', [1]), B('erfunden', [1]), B('constructor', [1])] }), { punkte: [[0, 0], [1, 1]], elemente: [L(0, 1)], bedingungen: [B('waagerecht', [0])] }, 'Aufräumen');

// Auch ein großes Netz bleibt flott: 40 Linien, jede gleich lang und rechtwinklig zur nächsten
const n = 40; let g = { punkte: [[0, 0]], elemente: [], bedingungen: [] };
for (let i = 1; i <= n; i++) { g.punkte.push([Math.ceil(i / 2) + 0.03 * Math.sin(i), Math.floor(i / 2) + 0.03 * Math.cos(i)]); g.elemente.push(L(i - 1, i)); g.bedingungen.push(i === 1 ? B('laenge', [0], 1) : B('gleich', [0, i - 1]), ...(i > 1 ? [B('rechtwinklig', [i - 2, i - 1])] : [B('waagerecht', [0])])); }
const t = performance.now(), fertig = loesen(g); if (!fertig) throw new Error('Treppe nicht gelöst');
const dauer = performance.now() - t; gleich(frei(fertig), 0, 'Treppe bestimmt'); if (dauer > 1500) throw new Error(`zu langsam: ${dauer} ms`);
console.log(`Skizzen: in Ordnung (Treppe mit ${n} Linien in ${dauer.toFixed(0)} ms)`);
