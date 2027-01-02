// Prüft Fragen und Auswertung der Live-Runde ohne Browser: node tests/umfrage.mjs
import assert from 'node:assert/strict';
import { auswerten, frageZu, inWorten, lageLesen, rueckblick, stimmtBis, werteAls01 } from '../extensions/lektion/src/umfrage.ts';

const wahl = frageZu({ art: 'vorhersagen', titel: 't', antworten: ['3', '6'], richtig: 2 }, [], 'Was?');
assert.equal(wahl.richtig, 'B');
assert.ok(!JSON.stringify(wahl.lage).includes('richtig'), 'Lösung geht mit der Frage hinaus');
assert.deepEqual(auswerten(wahl.lage, { A: 1, B: 3 }, 'B').map(e => [e.anzahl, e.anteil, e.richtig]), [[1, 0.25, false], [3, 0.75, true]]);
// Auswertung nach der Runde: nur Summen, kleine Gruppen ohne Ergebnis, die letzte Abstimmung zählt
const runde = (schritt, stimmen) => ({ schritt, ...wahl, stimmen, da: 9 });
const bericht = rueckblick({ titel: 'T', datum: '1.1.2027', gemeldet: [{ schritt: '2. y', zeichen: [['Zu schnell', 3]] }], fragen: [runde('1. x', { A: 6, B: 2 }), runde('1. x', { A: 1, B: 7 }), runde('2. y', { A: 5, B: 2 }), runde('3. z', { A: 3 })] });
const oben = bericht.slice(0, bericht.indexOf('## Fragen'));
assert.ok(oben.includes('**2. y**: 29 % richtig') && !oben.includes('1. x') && !oben.includes('3. z'), oben);
assert.match(bericht, /### 1\. x, 2\. Mal[^#]*\| 6 ✓ \| 7 \| 88 % \|/);
assert.match(bericht, /### 3\. z\n\nWas\?\n\nWeniger als 5 Antworten/);
assert.match(bericht, /Zu schnell \(3\)/);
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
