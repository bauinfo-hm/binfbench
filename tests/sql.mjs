// Prüft Zerlegen, CSV, TinyDB und Fehlertexte ohne Browser: node tests/sql.mjs
import assert from 'node:assert/strict';
import { csvAlsSQL, csvLesen, csvSchreiben } from '../extensions/sql/src/csv.ts';
import { dokumentText, ohneWerte } from '../extensions/sql/src/ki.ts';
import { anweisungBei, teilen } from '../extensions/sql/src/teilen.ts';
import { ausEingabe, datenbankAus, erklaeren, kopfzeile, literal, name } from '../extensions/sql/src/texte.ts';
import { alsSQL } from '../extensions/sql/src/tinydb.ts';
import { vergleichen } from '../extensions/sql/src/wechsel.ts';

const sql = text => teilen(text).map(a => a.sql);

// ---- Was sich in einer Tabelle geändert hat ---------------------------------------------------
{
  const z = (k, ...werte) => ({ k, werte });
  const arten = (a, b) => vergleichen(a, b).map(x => x.art + x.anders.join());
  assert.deepEqual(arten(undefined, [z('1', 1)]), ['gleich']);
  assert.deepEqual(arten([z('1', 1, 'a'), z('2', 2, 'b'), z('3', 3, null)], [z('1', 1, 'a'), z('3', 3, 'x'), z('4', 4, '')]), ['gleich', 'weg', 'anders1', 'neu']);
}

// ---- Zerlegen ---------------------------------------------------------------------------------
assert.deepEqual(sql(''), []);
assert.deepEqual(sql(';; -- nur Kommentar'), []);
assert.deepEqual(sql("SELECT 'a;b' ; SELECT \"c;\" -- ; nein\n; /* ; */ SELECT 1"), ["SELECT 'a;b' ;", 'SELECT "c;" -- ; nein\n;', 'SELECT 1']);
assert.deepEqual(sql("SELECT 'it''s; ok';SELECT [a;b]"), ["SELECT 'it''s; ok';", 'SELECT [a;b]']);
const trigger = 'CREATE TRIGGER t AFTER INSERT ON a BEGIN\n UPDATE a SET x = CASE WHEN 1 THEN 2 END;\n DELETE FROM b;\nEND;';
assert.deepEqual(sql(`${trigger}\nSELECT 1;`), [trigger, 'SELECT 1;']);
assert.deepEqual(sql('BEGIN; DELETE FROM a; END;'), ['BEGIN;', 'DELETE FROM a;', 'END;']);
{
  const text = '-- Kopf\nSELECT 1;\n\nSELECT 2;\n';
  const liste = teilen(text);
  assert.equal(anweisungBei(liste, 0).sql, 'SELECT 1;');
  assert.equal(anweisungBei(liste, text.indexOf('1;') + 2).sql, 'SELECT 1;');
  assert.equal(anweisungBei(liste, text.indexOf('SELECT 2') - 1).sql, 'SELECT 2;');
  assert.equal(anweisungBei(liste, text.length).sql, 'SELECT 2;');
  assert.equal(anweisungBei([], 0), undefined);
}

// ---- Schreibweisen ------------------------------------------------------------------------------
assert.equal(name('Größe'), 'Größe');
assert.equal(name('order'), '"order"');
assert.equal(name('a "b"'), '"a ""b"""');
assert.equal(literal("O'Neil"), "'O''Neil'");
assert.equal(literal(null), 'NULL');
const spalte = (typ, pflicht = false) => ({ name: 'x', typ, schluessel: 0, pflicht, standard: null, berechnet: false });
assert.equal(ausEingabe('1,5', spalte('REAL')), 1.5);
assert.equal(ausEingabe('12', spalte('INTEGER')), 12n);
assert.equal(ausEingabe('012', spalte('TEXT')), '012');
assert.equal(ausEingabe('', spalte('TEXT')), null);
assert.equal(ausEingabe('', spalte('TEXT', true)), '');

// ---- Verbindung in der ersten Zeile -----------------------------------------------------------------
assert.equal(datenbankAus('-- Datenbank: daten/a b.db  \nSELECT 1'), 'daten/a b.db');
assert.equal(datenbankAus('SELECT 1 -- Datenbank'), null);
{
  const text = '-- Aufgabe 1\n-- Datenbank: a.db\nSELECT 1;';
  const { from, to, insert } = kopfzeile(text, 'b.db');
  assert.equal(text.slice(0, from) + insert + text.slice(to), '-- Aufgabe 1\n-- Datenbank: b.db\nSELECT 1;');
}

// ---- CSV ------------------------------------------------------------------------------------------------
{
  const c = csvLesen('\uFEFFName;Fläche;PLZ;Anzahl\r\n"Raum; ""A""";1.234,5;01069;3\r\nB;;80333;\r\n');
  assert.deepEqual(c.spalten, ['Name', 'Fläche', 'PLZ', 'Anzahl']);
  assert.deepEqual(c.typen, ['TEXT', 'REAL', 'TEXT', 'INTEGER']);
  assert.deepEqual(c.zeilen, [['Raum; "A"', 1234.5, '01069', 3], ['B', null, '80333', null]]);
  assert.match(csvAlsSQL('räume', c)[0], /^CREATE TABLE räume \(\n    Name TEXT,/);
  assert.equal(csvLesen('a,A,\n1.5,2,x').spalten.join(), 'a,A_2,spalte_3');
  assert.equal(csvSchreiben(['a', 'b'], [[1.5, 'x;y'], [null, 'z']]), '\uFEFFa;b\r\n1,5;"x;y"\r\n;z\r\n');
}

// ---- TinyDB -----------------------------------------------------------------------------------------------
assert.equal(
  alsSQL('{"_default": {}, "Raeume": {"1": {"RaumID": 1, "Typ": "Büro"}, "3": {"Typ": "Labor", "Geräte": ["a"]}}}'),
  "CREATE TABLE Raeume (doc_id INTEGER PRIMARY KEY, RaumID INTEGER, Typ TEXT, Geräte TEXT);\n" +
    "INSERT INTO Raeume VALUES (1, 1, 'Büro', NULL), (3, NULL, 'Labor', '[\"a\"]');"
);
assert.throws(() => alsSQL('{"a": 1}'), /keine TinyDB-Datei/);
assert.throws(() => alsSQL('{'), /kein gültiges JSON/);

// ---- Fehlertexte ----------------------------------------------------------------------------------------------
const schema = [{ name: 'benutzer', spalten: [{ name: 'geburtsdatum' }], verweise: [] }];
assert.match(erklaeren('SQLITE_ERROR: sqlite3 result code 1: no such table: benutzr', schema), /„benutzr“ gibt es nicht\. Meinst du „benutzer“\?/);
assert.match(erklaeren('no such column: geburtdatum', schema), /Meinst du „geburtsdatum“/);
assert.match(erklaeren('near "FORM": syntax error', schema), /bei „FORM“/);
assert.equal(erklaeren('etwas anderes', schema), 'etwas anderes');
console.log('ok      SQL zerlegen, CSV, TinyDB und Fehlertexte');

// ---- Was die KI zu sehen bekommt ---------------------------------------------------------------------------------
{
  assert.equal(ohneWerte('SELECT * FROM a WHERE x = 1;'), 'SELECT * FROM a WHERE x = 1;');
  assert.equal(ohneWerte("INSERT INTO a (x) VALUES ('Mu)ster'), (abs(-2)) ON CONFLICT DO NOTHING;"), 'INSERT INTO a (x) VALUES /* 2 Zeile(n) weggelassen */ ON CONFLICT DO NOTHING;');
  assert.equal(ohneWerte('INSERT INTO a VALUES (1), (2), (3);', 2), 'INSERT INTO a VALUES (1), (2) /* 1 weitere Zeile(n) weggelassen */;');
  assert.equal(ohneWerte('INSERT INTO a SELECT * FROM b;'), 'INSERT INTO a SELECT * FROM b;');
  const text = "-- Aufgabe: zähle\nSELECT 1;\n\nINSERT INTO a VALUES ('geheim');";
  const ausgabe = dokumentText(text, text.indexOf('SELECT'));
  assert.match(ausgabe, /^-- Aufgabe: zähle\n\n### Anweisung 1 \(ausgewählt\)\nSELECT 1;\n\n### Anweisung 2\nINSERT/);
  assert.doesNotMatch(ausgabe, /geheim/);
}
console.log('ok      Text für die KI ohne Tabellenzeilen');
