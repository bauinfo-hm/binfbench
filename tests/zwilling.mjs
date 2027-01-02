// Prüft Rechnung und Inhalte der Zwillings-Werkstatt ohne Browser: node tests/zwilling.mjs
import { readFileSync } from 'node:fs';
import { auswerten, kennzahlen, leerePruefung, pruefen, pruefwerte } from '../zwilling/src/deutung.ts';
import { leitung, mqtt, passt, sendezeit } from '../zwilling/src/netz.ts';
import { erfuellt, lesen, schreiben } from '../zwilling/src/satz.ts';
import { standLesen } from '../zwilling/src/stand.ts';
import { LOESUNG } from './zwilling-loesungen.mjs';

let schlecht = 0;
const pruefe = (was, gut, ist = '') => { if (!gut) { schlecht++; console.log(`FEHLER  ${was} ${typeof ist === 'string' ? ist : JSON.stringify(ist)}`); } };
const nahe = (a, b, t) => Math.abs(a - b) <= t;

// Bekannte Werte: Sendezeit für 12 Byte bei EU868 und 125 kHz, ein MQTT-Paket von Hand
pruefe('Sendezeit SF7', nahe(sendezeit(7, 12), 0.0617, 0.0001), sendezeit(7, 12));
pruefe('Sendezeit SF12', nahe(sendezeit(12, 12), 1.4828, 0.0001), sendezeit(12, 12));
pruefe('MQTT QoS 0', Buffer.from(mqtt('a/b', new Uint8Array([104, 105]), 0)).toString('hex') === '30070003612f626869');
pruefe('MQTT QoS 1', Buffer.from(mqtt('a/b', new Uint8Array([104, 105]), 1, 258)).toString('hex') === '32090003612f6201026869');
pruefe('MQTT lange Nachricht', Buffer.from(mqtt('a', new Uint8Array(200), 0)).subarray(0, 4).toString('hex') === '30cb0100');
for (const [f, t, soll] of [['#', 'a/b', true], ['a/#', 'a/b/c', true], ['a/+', 'a/b/c', false], ['+/b', 'a/b', true], ['a/#/c', 'a/b/c', false], ['a', 'a/b', false], ['', 'a', false], ['a/b/#', 'a/b', true]]) pruefe(`Abonnement ${f} auf ${t}`, passt(f, t) === soll);

const s = (...l) => l.map(([platz, groesse], i) => ({ id: i + 1, platz, groesse }));
// 100 m Beton und 20 Grad ergeben etwa 20 mm
{
  const b = auswerten(standLesen({ sensoren: s(['ost', 'weg'], ['feld2', 'temperatur']) })), w = b.welt.reihe('ost', 'weg'), t = b.welt.reihe('feld2', 'temperatur');
  let u = 0, o = 0; t.forEach((v, i) => { if (v < t[u]) u = i; if (v > t[o]) o = i; });
  pruefe('1 mm je Grad', nahe((w[o] - w[u]) / (t[o] - t[u]), 1, 0.1), (w[o] - w[u]) / (t[o] - t[u]));
}
// Ein gutes Netz an der Brücke: Mit Zwilling deutlich weniger Fehlalarme als mit festen Grenzen, und kein Schaden entgeht ihm.
{
  const sensoren = s(['feld2', 'temperatur'], ['feld2', 'riss'], ['feld2', 'dehnung'], ['feld2', 'frequenz'], ['ost', 'weg'], ['pfeiler2', 'neigung'], ['pfeiler1', 'neigung'], ['feld1', 'dehnung'], ['feld3', 'dehnung']), lauf = art => { const p = leerePruefung(), st = standLesen({ jahreszeit: 'herbst', sensoren, deutung: { art } }); for (let i = 0; i < 36; i++) pruefen(st, i, p); return pruefwerte(p); }, fest = lauf('fest'), zwilling = lauf('zwilling');
  pruefe('Zwilling erkennt Schäden', zwilling.pruefschaden === 12, zwilling);
  pruefe('Zwilling meldet seltener falsch', zwilling.prueffehl < fest.prueffehl / 3, { fest, zwilling });
}
pruefe('Gleiche Saat, gleiches Ergebnis', JSON.stringify(auswerten(standLesen({ sensoren: s(['ost', 'weg']) })).spuren) === JSON.stringify(auswerten(standLesen({ sensoren: s(['ost', 'weg']) })).spuren));
pruefe('JSON passt nicht in SF12', !leitung(standLesen({ sensoren: s(['ost', 'weg']), netz: { sf: 12, format: 'json' } }), { id: 1, platz: 'ost', groesse: 'weg' }).passt);
// Fremdes und Kaputtes
{
  const st = standLesen({ bauwerk: 'turm', tage: 1e9, sensoren: [{ id: 1, platz: 'mond', groesse: 'weg' }, { id: 2, platz: 'ost', groesse: '__proto__' }, { id: 3, platz: 'ost', groesse: 'weg' }, { id: 3, platz: 'ost', groesse: 'weg' }, null], ereignisse: [{ art: 'constructor' }, { art: 'leck' }, { art: 'lager', tag: -5 }], netz: 'x' });
  pruefe('Fremder Stand wird bereinigt', st.bauwerk === 'bruecke' && st.tage === 120 && st.sensoren.length === 1 && st.ereignisse.length === 1, st);
  for (const q of ['', '{}', '[]', '{"format":"binf-zwilling","version":2}', '{"format":"binf-zwilling","version":1,"titel":"x","kapitel":[{"titel":"a","blaetter":[{"titel":"b","aufgaben":[{"text":"t","ziele":[{"wert":"toString","ist":"genau","zahl":1}]}]}]}]}']) { let f = null; try { lesen(q); } catch (e) { f = e; } pruefe(`Kaputte Datei ${q.slice(0, 20)}`, f && !(f instanceof TypeError), String(f)); }
}

// Jede mitgelieferte Aufgabe ist am Anfang ungelöst und mit der hinterlegten Einstellung lösbar.
const satz = lesen(readFileSync(new URL('../zwilling/public/beispiele/grundlagen.json', import.meta.url), 'utf8'));
pruefe('Lesen und Schreiben', JSON.stringify(lesen(schreiben(satz))) === JSON.stringify(satz));
const werte = st => { const w = kennzahlen(auswerten(st)), p = leerePruefung(); if (st.sensoren.length) for (let i = 0; i < 36; i++) pruefen(st, i, p); return st.sensoren.length ? { ...w, ...pruefwerte(p) } : w; };
for (const b of satz.kapitel.flatMap(k => k.blaetter)) {
  let st = b.stand;
  b.aufgaben.forEach((a, i) => {
    const gut = x => { const w = werte(x); return [a.ziele.every(z => erfuellt(z, w[z.wert])), Object.fromEntries(a.ziele.map(z => [z.wert, w[z.wert]]))]; }, [vor, wv] = gut(st), neu = LOESUNG[b.titel]?.[i];
    pruefe(`„${b.titel}“, Aufgabe ${i + 1}: schon vorher gelöst`, !vor, wv);
    if (!neu) return pruefe(`„${b.titel}“, Aufgabe ${i + 1}: keine Lösung hinterlegt`, false);
    st = standLesen({ ...st, ...neu, netz: { ...st.netz, ...neu.netz }, deutung: { ...st.deutung, ...neu.deutung } });
    const [nach, wn] = gut(st);
    pruefe(`„${b.titel}“, Aufgabe ${i + 1}: nicht gelöst`, nach, wn);
  });
  // Ein Rätsel braucht einen Anlass: Der Zwilling muss sich wundern.
  if (b.verdeckt && !b.zufall) { const f = auswerten(b.stand), gr = f.alarme.map(m => `${b.stand.sensoren.find(x => x.id === m.sensor).groesse} Tag ${(m.von / 144).toFixed(0)} bis ${(m.bis / 144).toFixed(0)}`); pruefe(`„${b.titel}“: keine Meldung`, gr.length > 0); if (process.env.ZEIGEN) console.log(b.titel, gr); }
}
console.log(schlecht ? `${schlecht} Fehler` : 'Zwillings-Werkstatt: Rechnung und Inhalte stimmen');
process.exit(schlecht ? 1 : 0);
