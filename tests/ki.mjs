// Prüft ohne Browser, wie Themen zum Üben aus Notebooks entstehen: node tests/ki.mjs
import assert from 'node:assert/strict';
import { aufgabenTitel, bereiche, notebookAus } from '../extensions/ki-fragen/src/material.ts';

const md = (...source) => ({ cell_type: 'markdown', source });
const code = source => ({ cell_type: 'code', source, outputs: [{ text: 'AUSGABE' }] });
const b = bereiche({
  cells: [
    md('# **Kontroll**strukturen\n', 'Einleitung ![x](data:image/png;base64,AAAA)'),
    code('# kein Titel\nx = 1'),
    md('## `if`-Verzweigung\n', '```\n# auch kein Titel\n```'),
    code('if x: pass'),
    md('### Feinheiten\nmehr'),
    md('## (*nicht prüfungsrelevant*) Extras\nGeheimnis'),
    md('### Darunter\nauch nicht'),
    md('## Schleifen'),
    code('for i in range(3): print(i)'),
    md('## Leer')
  ]
});
assert.deepEqual(b.map(x => [x.titel, x.ebene, x.nichtRelevant]), [
  ['Ganzes Notebook', 0, false], ['if-Verzweigung', 2, false], ['Feinheiten', 3, false],
  ['(nicht prüfungsrelevant) Extras', 2, true], ['Darunter', 3, true], ['Schleifen', 2, false]
]);
assert.match(b[1].text, /if x: pass[\s\S]*mehr$/);
assert.doesNotMatch(b[1].text, /range/);
assert.doesNotMatch(b[0].text, /Geheimnis|auch nicht|AUSGABE|base64/);
assert.match(b[0].text, /range\(3\)/);
assert.equal(bereiche({ cells: [] })[0].text, '');
assert.equal(bereiche({ cells: [md('# (nicht prüfungsrelevant) Plotten\nText')] })[0].nichtRelevant, true);
assert.equal(aufgabenTitel('\n### Aufgabe 2: Die `Betonmenge`\nText'), 'Die Betonmenge');
assert.equal(notebookAus({ format: 'base64', content: Buffer.from('{"a":"ü"}').toString('base64') }).a, 'ü');
assert.equal(notebookAus({ format: 'json', content: { a: 1 } }).a, 1);
console.log('ok      Themen aus Notebooks');
