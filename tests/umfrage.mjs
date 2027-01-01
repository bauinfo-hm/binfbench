// Prüft Fragen und Auswertung der Live-Runde ohne Browser: node tests/umfrage.mjs
import assert from 'node:assert/strict';
import { auswerten, frageZu, inWorten, lageLesen, stimmtBis, werteAls01 } from '../extensions/lektion/src/umfrage.ts';

const wahl = frageZu({ art: 'vorhersagen', titel: 't', antworten: ['3', '6'], richtig: 2 }, [], 'Was?');
assert.equal(wahl.richtig, 'B');
assert.ok(!JSON.stringify(wahl.lage).includes('richtig'), 'Lösung geht mit der Frage hinaus');
assert.deepEqual(auswerten(wahl.lage, { A: 1, B: 3 }, 'B').map(e => [e.anzahl, e.anteil, e.richtig]), [[1, 0.25, false], [3, 0.75, true]]);
// Umfrage ohne richtige Antwort
const umfrage = frageZu({ art: 'vorhersagen', titel: 't', antworten: ['Ja', 'Nein'] }, [], '');
assert.equal(umfrage.richtig, undefined);
assert.equal(auswerten(umfrage.lage, { A: 1 }, undefined)[0].richtig, undefined);

const fehler = frageZu({ art: 'fehler', titel: 't', fehlerzeile: 3 }, ['a = 1', '', 'print(b)'], 'Wo?');
assert.deepEqual(auswerten(fehler.lage, { 1: 1, 3: 2 }, fehler.richtig).map(e => e.anzahl), [1, 2]);
assert.match(inWorten(fehler.lage, { 1: 1, 3: 2 }, '3'), /^2 von 3/);

const ordnen = frageZu({ art: 'ordnen', titel: 't', loesungCode: 'a = 1\nb = 2\nprint(a)\nprint(a)' }, [], 'Ordne');
assert.equal([...ordnen.richtig].map(b => ordnen.lage.zeilen[b.charCodeAt(0) - 65]).join('|'), 'a = 1|b = 2|print(a)|print(a)');
const tausch = ordnen.richtig.slice(0, 2) + ordnen.richtig[3] + ordnen.richtig[2];
assert.equal(stimmtBis(ordnen.lage, tausch, ordnen.richtig), 4, 'Gleiche Zeilen darf man vertauschen');
assert.notEqual(stimmtBis(ordnen.lage, 'ABCD', ordnen.richtig), 4, 'Schon richtig sortiert');
assert.equal(auswerten(ordnen.lage, { [ordnen.richtig]: 2, [tausch]: 1 }, ordnen.richtig)[0].anzahl, 3);

const tabelle = { namen: ['a', 'b'], zeilen: [{ zeile: 1, werte: ['1', '–'] }, { zeile: 2, werte: ['1', "'x'"] }] };
const werte = frageZu({ art: 'werte', titel: 't', tabelle }, [], '');
assert.equal(werteAls01(tabelle, ['1.0', '', 'Max Muster', 'x']), '101', 'Eingetipptes darf nicht hinaus');
assert.deepEqual(auswerten(werte.lage, { 101: 2, 111: 1 }).map(e => e.anzahl), [3, 1, 3]);

assert.equal(frageZu({ art: 'loesen', titel: 'Selbst' }, [], 'x').lage.art, 'fertig');
assert.equal(frageZu({ art: 'erklaeren', titel: 'x' }, [], ''), null);
for (const l of [null, 1, {}, { art: 'constructor', frage: 'x' }, { art: 'wahl', frage: 'x' }, { art: 'werte', frage: 'x', tabelle: { namen: ['a'], zeilen: [null] } }]) assert.equal(lageLesen(l), null);
assert.ok(lageLesen(werte.lage));
console.log('ok      Fragen und Auswertung der Live-Runde');
