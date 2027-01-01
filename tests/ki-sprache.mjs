// Prüft Textsätze und das Sprachmodell von „KI erleben“ ohne Browser: node tests/ki-sprache.mjs
// Braucht das Modell aus node werkzeuge/sprachmodell.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { FELDER, alsZeilen, ausZeilen, lesen } = await import('../ki/sprache/satz.js');
const { modellLaden } = await import('../ki/sprache/rechnen.js');
const lies = ort => readFileSync(new URL(ort, import.meta.url));

const text = lies('../ki/sprache/beispiele/bau.json').toString();
const s = lesen(text);
for (const k of Object.keys(FELDER)) assert.deepEqual(ausZeilen(k, alsZeilen(k, s[k])), s[k], `Bearbeiten ändert „${k}“ nicht`);
const falsch = (wie, meldung) => { const k = JSON.parse(text); wie(k); assert.throws(() => lesen(JSON.stringify(k)), meldung); };
assert.throws(() => lesen('quatsch'), /kein Textsatz/);
falsch(k => (k.format = 'binf-ki-bilder'), /kein Textsatz/);
falsch(k => (k.version = 2), /neuere Fassung/);
falsch(k => delete k.titel, /Titel/);
falsch(k => (k.ziele = []), /Zielwörter/);
falsch(k => (k.fragen = ['ohne Strich']), /fünfmal Fragen/);

const m = await modellLaden(async n => new Uint8Array(lies(n === 'kern.wasm' ? '../ki/sprache/kern.wasm' : `../.cache/sprachmodell/${n}`)));
// Zerlegt genauso wie das Original, samt Umlauten, Zeichen und Leerraum
for (const [t, ids] of [
  ['Die Hauptstadt von Bayern ist', [425, 6254, 353, 3465, 374]],
  ['Größe: 3,50 m²  und   mehr\n\nÄh … „Zitat“ – 50€ 🙂', [20380, 30, 534, 16, 1262, 301, 3138, 225, 292, 225, 225, 639, 203, 203, 25847, 9537, 664, 62, 19858, 665, 1013, 2219, 1203, 225, 177, 258, 252, 229]],
  ["Donaudampfschifffahrtsgesellschaft don't", [4734, 9516, 2082, 4346, 11529, 4142, 18433, 12147]],
  ['x=1;y==2 \t z ', [92, 33, 21, 31, 93, 7667, 22, 225, 202, 303, 225]]
]) { assert.deepEqual(m.zerlegen(t), ids); assert.equal(m.text(ids), t); }

const vorn = e => { let b = 5; for (let i = 5; i < e.length; i++) if (e[i] > e[b]) b = i; return m.text([b]); };
// Die ersten Wörter des Originals, soweit es dort einen klaren Ersten gibt
for (const [t, wort] of [['Die Hauptstadt von Bayern ist', ' München'], ['Beton besteht aus Zement, Wasser und', ' Zement'], ['Eine Brücke muss', ' gebaut'], ['Die Norm DIN EN 1992 regelt', ' die']]) assert.equal(vorn(m.rechnen(m.zerlegen(t))), wort, t);

// Was die Seite übers Innere sagt: Die Antwort entsteht spät, und ohne Schicht 1 ist sie weg.
const satz = m.zerlegen('Die Hauptstadt von Bayern ist');
const { blicke } = m.mitschreiben(satz);
assert.deepEqual(Array.from({ length: 13 }, (_, l) => vorn(m.nachSchicht(l)) === ' München'), [...Array(10).fill(false), true, true, true]);
for (let k = 0; k < 144; k++) assert.ok(Math.abs(blicke[4].subarray(k * 5, k * 5 + 5).reduce((a, x) => a + x, 0) - 1) < 0.01, 'Blicke ergeben zusammen 1');
m.schalten([false, ...Array(11).fill(true)]);
assert.notEqual(vorn(m.rechnen(satz)), ' München');
m.schalten(Array(12).fill(true));
assert.equal(vorn(m.rechnen(satz)), ' München', 'Nach dem Einschalten ist alles wie vorher');
console.log('KI erleben: Sprache in Ordnung');
