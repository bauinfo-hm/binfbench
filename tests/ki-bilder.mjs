// Prüft Fotosätze und das Netz von „KI erleben“ ohne Browser: node tests/ki-bilder.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Der Ordner hat absichtlich keine package.json, Node erkennt die Module am Inhalt.
const { lesen, schreiben, zumPruefen, TEXTE } = await import('../ki/bilder/satz.js');
const { Netz, drehen, zufall } = await import('../ki/bilder/netz.js');

const text = readFileSync(new URL('../ki/bilder/beispiele/risse.json', import.meta.url), 'utf8');
const s = lesen(text);
assert.deepEqual(s.gruppen.map(g => g.bilder.length), [140, 140]);
assert.ok(s.quelle && s.quelleLink, 'Die Herkunft der Fotos muss dabeistehen');
assert.deepEqual(lesen(schreiben(s)), s, 'Speichern und Öffnen ändert nichts');
assert.equal(zumPruefen(140), 40);

const falsch = (wie, meldung) => { const k = JSON.parse(text); wie(k); assert.throws(() => lesen(JSON.stringify(k)), meldung); };
assert.throws(() => lesen('quatsch'), /kein Fotosatz/);
falsch(k => (k.version = 2), /neuere Fassung/);
falsch(k => delete k.titel, /Titel/);
falsch(k => (k.gruppen[0].bilder.length = 13), /13 Bilder/);
falsch(k => (k.gruppen[0].bilder[3] = 'https://fremd.example/a.jpg'), /in der Datei stehen/);
falsch(k => (k.gruppen[0].bilder[3] = 'data:image/svg+xml;base64,AAAA'), /in der Datei stehen/);
falsch(k => (k.gruppen[1].name = k.gruppen[0].name), /verschiedene Namen/);
falsch(k => (k.fallen = [{ motiv: 'constructor' }]), /bekanntes Motiv/);
falsch(k => (k.fallen = [{ name: 'Moos', bilder: [] }]), /mindestens 5/);
falsch(k => (k.stationen = ['tanzen']), /Auswahl/);
falsch(k => (k.quelleLink = 'javascript:alert(1)'), /https/);
{ const k = JSON.parse(text); delete k.texte; assert.equal(lesen(JSON.stringify(k)).texte.malen, TEXTE.malen.vorgabe); }

// Lernt das Netz? Dunkle Linien gegen Rauschen, geprüft an neuen Bildern.
const z = zufall(7);
const bild = linie => { const b = Float32Array.from({ length: 1024 }, () => z() * 0.5 - 0.25); if (linie) { const x = 4 + Math.floor(z() * 24); for (let y = 0; y < 32; y++) b[y * 32 + x] = b[y * 32 + x + 1] = -1.5; } return b; };
const x = Array.from({ length: 80 }, (_, i) => bild(i % 2)), netz = new Netz(4, 4);
for (let i = 0; i < 180; i++) { const ids = Array.from({ length: 20 }, () => Math.floor(z() * 80)); netz.lernen(ids.map(k => drehen(x[k], Math.floor(z() * 8))), ids.map(k => k % 2), 0.02); }
const richtig = Array.from({ length: 40 }, (_, i) => +(netz.ansehen(bild(i % 2)).wert > 0.5) === i % 2).filter(Boolean).length;
assert.ok(richtig >= 36, `Das Netz lernt nicht: ${richtig} von 40`);
console.log('KI erleben: in Ordnung');
