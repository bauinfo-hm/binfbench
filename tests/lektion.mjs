// Prüft Format und Selbstcheck der Lektionen ohne Browser: node tests/lektion.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { entwurf, finden, lesen, MERKMAL, schreiben, stufen, verloren, verweis, zusammenbauen } from '../extensions/lektion/src/format.ts';

const zelle = (cell_type, source) => ({ cell_type, source, metadata: {} });
const nb = {
  nbformat: 4, nbformat_minor: 4, metadata: { kernelspec: { name: 'python3' } }, cells: [
    zelle('markdown', '## Funktionen\nText'), zelle('code', 'def f(x):\n    return x + 1'), zelle('markdown', 'Aufruf'), zelle('code', ['print(', 'f(2))']),
    zelle('markdown', '## Übung\nSchreibe g.\n\nEine mögliche Lösung:'), zelle('code', 'def g(x):\n    return 2 * x')
  ]
};

// ---- Vorschlag aus dem Notebook ----------------------------------------------------------
const l = entwurf(nb, 'kurs/a.ipynb');
assert.deepEqual(l.schritte.map(s => s.art), ['erklaeren', 'vorhersagen', 'loesen']);
assert.equal(l.notebook, 'a.ipynb');
assert.deepEqual(lesen(schreiben(l)), l);

// ---- Arbeits-Notebook: Die Lösung steht in keiner Zelle ------------------------------------
let n = 0;
const arbeit = zusammenbauen(l, nb, () => `z${n++}`);
assert.ok(!arbeit.cells.some(c => String(c.source).includes('def g')), 'Lösung ist sichtbar');
assert.equal(arbeit.metadata[MERKMAL].schritte[2].loesungCode, 'def g(x):\n    return 2 * x');
assert.equal(arbeit.metadata.kernelspec.name, 'python3');
assert.equal(nb.cells[1].metadata[MERKMAL], undefined, 'Das Original wurde verändert');
const neu = structuredClone(l);
neu.schritte[0].merke = 'x';
assert.notEqual(zusammenbauen(neu, nb, () => 'z').metadata[MERKMAL].fassung, arbeit.metadata[MERKMAL].fassung);

// ---- Zellen wiederfinden, wenn sich das Notebook ändert ----------------------------------------
const v = verweis(nb.cells, 3);
assert.equal(finden([zelle('markdown', 'neu'), ...nb.cells], v), 4);
assert.equal(finden([], v), -1);
assert.equal(verloren(l, { ...nb, cells: nb.cells.slice(0, 5) }).length, 1);

// ---- Verständliche Fehler ----------------------------------------------------------------------
for (const [text, was] of [['{', /Komma/], ['{}', /keine Lektion/], [JSON.stringify({ ...l, version: 2 }), /neuere/],
  [JSON.stringify({ ...l, schritte: [{ art: 'tanzen', titel: 'x' }] }), /Schritt 1.*tanzen/], [JSON.stringify({ ...l, schritte: [{ art: 'erklaeren', titel: 'x', zellen: [3] }] }), /beginnt/]]) {
  assert.throws(() => lesen(text), was);
}

// ---- Tipps und Lösung kommen nur beim Vorführen mit „Weiter“ --------------------------------------
const s = { art: 'loesen', titel: '', tipps: ['a', 'b'], loesungCode: 'x', merke: 'm' };
assert.deepEqual(stufen(s, false).map(x => x.art), ['anfang', 'merke']);
assert.deepEqual(stufen(s, true).map(x => x.art), ['anfang', 'tipp', 'tipp', 'loesung', 'ergebnis', 'merke']);

// ---- Selbstcheck in Python ---------------------------------------------------------------------------
const FAELLE = [
  ['def f(v): return 0.1 * 3', 'f(1)', '0.3', true, ''], ['def f(v): return (0.3 * v, 1)', 'f(2)', '(0.6, 1.0)', true, ''],
  ['def f(v): return 0,3 * v', 'f(2)', '0.6', false, 'mit Punkt'], ['def f(v): return ((0, 6), 1)', 'f(2)', '(0.6, 1)', false, 'mit Punkt'],
  ['def f(v): print(v)', 'f(2)', '2', false, 'return'], ['def f(v): return (1, 2, 4)', 'f(2)', '(1, 2, 3)', false, 'Wert 3'],
  ['def f(v): return (1, 2)', 'f(2)', '(1, 2, 3)', false, '3 Werte'], ['def f(v): return "2"', 'f(2)', '2', false, 'ein Text'],
  ['', 'f(2)', '2', false, '„f“'], ['def f(v): return 1 / 0', 'f(2)', '2', false, 'bricht'], ['def f(v): return 1', 'f(2)', 'True', false, 'wahr'],
  ['def f(): return 1', 'f()', '((', false, 'nicht an dir'], ['import collections\ndef f(): return {"a": 0.1 + 0.2}', 'f()', '{"a": 0.3}', true, '']
];
const aus = JSON.parse(execFileSync('python3', ['-c', `
import json, sys
sys.path.insert(0, "pakete/binf/src/binf")
import lektion
aus = []
for code, ausdruck, erwartet, *_ in json.load(sys.stdin):
    n = {}
    exec(code, n)
    aus += lektion.bewerten([{"ausdruck": ausdruck, "erwartet": erwartet}], n)
print(json.dumps(aus))`], { input: JSON.stringify(FAELLE) }).toString().split('\n').at(-2));
FAELLE.forEach(([code, ausdruck, , gut, hinweis], i) => {
  assert.equal(aus[i].gut, gut, `${code} → ${ausdruck}: ${JSON.stringify(aus[i])}`);
  assert.ok(aus[i].hinweis.includes(hinweis), `${code}: ${aus[i].hinweis}`);
});
console.log(`ok      Format der Lektionen und ${FAELLE.length} Fälle im Selbstcheck`);
