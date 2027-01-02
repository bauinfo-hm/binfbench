// Prüft Format und Selbstcheck der Lektionen ohne Browser: node tests/lektion.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { ersetzen, fuellen, istLeer, leeren, teilen, umschalten } from '../extensions/lektion/src/luecken.ts';
import { abweichung, aendert, beginntLeer, kennung, notebookAusSql, sortiert, sqlAus, tabellenAbweichung, zellenAus } from '../extensions/lektion/src/sql.ts';
import { codezeilen, gleich, mischen, richtigeZeilen } from '../extensions/lektion/src/uebungen.ts';
import { ARTEN, einsetzen, entwurf, finden, leeresSkript, lesen, MERKMAL, mitnehmen, schreiben, stufen, verloren, verweis, wiederholen, zusammenbauen } from '../extensions/lektion/src/format.ts';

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

// ---- Beschreibung in docs/lektion-format.md: vollständig, und was heute gilt, bleibt gültig ------------
const lies = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const [form, beschreibung] = [lies('extensions/lektion/src/format.ts'), lies('docs/lektion-format.md')];
for (const art of ['ILektion', 'ISchritt']) {
  const felder = [...form.match(new RegExp(`interface ${art} \\{([^]*?)\\n\\}`))[1].matchAll(/^  (\w+)\??:/gm)].map(m => m[1]);
  assert.ok(felder.length > 5);
  for (const f of [...felder, ...Object.keys(ARTEN)]) assert.ok(beschreibung.includes(`| \`${f}\` |`), `${f} fehlt in docs/lektion-format.md`);
}
lesen(beschreibung.match(/```json\n([^]*?)```/)[1]);
for (const d of ['04_python_funktionen', 'baustelle']) {
  const datei = JSON.parse(lies(`tests/material/lektion/${d}.lektion`));
  assert.deepEqual(JSON.parse(schreiben(lesen(JSON.stringify(datei)))), JSON.parse(schreiben(datei)), `${d} ändert sich beim Speichern`);
}
// ---- IFC-Modell im Schritt ---------------------------------------------------------------------------------
const suche = { art: 'loesen', titel: 'Wand', auftrag: 'Welche?', modell: 'haus.ifc', gesucht: ['a', 'b'] };
const mitModell = lesen(JSON.stringify({ ...l, schritte: [suche] }));
const suchheft = zusammenbauen(mitModell, nb, () => 'z');
assert.ok(!suchheft.cells.some(c => c.cell_type === 'code'), 'Wer im Modell sucht, braucht keine leere Zelle');
assert.ok(!JSON.stringify(leeresSkript(suchheft)).includes('gesucht'), 'Lösung steht im Leeren Skript');
assert.deepEqual(stufen(suchheft.metadata[MERKMAL].schritte[0], true).at(-1).art, 'aufloesung');
assert.ok(zusammenbauen(lesen(JSON.stringify({ ...l, schritte: [{ ...suche, start: 'x = 1' }] })), nb, () => 'z').cells.some(c => c.cell_type === 'code'));
for (const falsch of ['../haus.ifc', 'haus.txt', 3, ['a.ifc', null]]) assert.throws(() => lesen(JSON.stringify({ ...l, schritte: [{ ...suche, modell: falsch }] })), /modell/);

const app = anwendung => lesen(JSON.stringify({ ...l, schritte: [{ art: 'loesen', titel: 'KI', anwendung }] }));
assert.ok(!zusammenbauen(app({ name: 'ki-bilder' }), nb, () => 'z').cells.some(c => c.cell_type === 'code'), 'Neben einer Anwendung steht keine leere Zelle');
for (const falsch of [{ name: 'https://x.de' }, {}, { name: 'ki-bilder', datei: '../x.json' }, { name: 'ki-bilder', start: 'x' }]) assert.throws(() => app(falsch), /Anwendung|JSON|Anfang/);
assert.throws(() => lesen(JSON.stringify({ ...l, schritte: [{ ...suche, anwendung: { name: 'ki-bilder' } }] })), /nicht beides/);

const spaeter = { ...l, neu: { a: 1 }, schritte: [{ ...l.schritte[0], neu: ['b'] }] };
assert.deepEqual(JSON.parse(schreiben(lesen(JSON.stringify(spaeter)))), JSON.parse(schreiben(spaeter)), 'Unbekannte Felder gehen verloren');

// ---- Fragen ohne Code und kopierte Schritte ---------------------------------------------------------
const quiz = { art: 'erklaeren', titel: 'Q', zellen: [], frage: 'Was?', antworten: ['a', 'b'] };
const arten = (s, vorn) => stufen(zusammenbauen({ ...l, schritte: [s] }, nb, () => 'z').metadata[MERKMAL].schritte[0], vorn).map(x => x.art);
assert.deepEqual(arten({ ...quiz, richtig: 2 }, true), ['anfang', 'aufloesung']);
assert.deepEqual(arten(quiz, true), ['anfang'], 'Eine Umfrage hat nichts aufzulösen');
assert.deepEqual(arten({ ...quiz, art: 'vorhersagen', richtig: 1 }, false), ['anfang', 'aufloesung']);
assert.deepEqual(arten({ ...quiz, art: 'vorhersagen', richtig: 1, zellen: l.schritte[0].zellen }, false), ['anfang', 'ergebnis']);
assert.deepEqual(einsetzen(mitnehmen(l.schritte[2], nb, 'a.ipynb'), nb), l.schritte[2], 'Im selben Notebook bleiben die Verweise');
const fremd = einsetzen(mitnehmen(l.schritte[2], nb, 'a.ipynb'), { ...nb, cells: [] });
assert.ok(fremd.code === 'def g(x):\n    return 2 * x' && fremd.auftrag.startsWith('## Übung') && !fremd.zellen.length);
assert.equal(einsetzen(mitnehmen(l.schritte[0], nb, 'a.ipynb'), null).start, nb.cells[1].source);
const noch = wiederholen({ ...quiz, richtig: 2, zellen: l.schritte[1].zellen }, nb, 'a.ipynb');
assert.ok(!noch.zellen.length && noch.auftrag.includes('```python\nprint(f(2))\n```') && noch.richtig === 2, noch.auftrag);
assert.ok(!JSON.stringify(leeresSkript(zusammenbauen({ ...l, schritte: [fremd] }, { ...nb, cells: [] }, () => 'z'))).includes('2 * x'), 'Eigene Lösung steht im leeren Skript');

// ---- Tipps und Lösung kommen nur beim Vorführen mit „Weiter“ --------------------------------------
const s = { art: 'loesen', titel: '', tipps: ['a', 'b'], loesungCode: 'x', merke: 'm' };
assert.deepEqual(stufen(s, false).map(x => x.art), ['anfang', 'merke']);
assert.deepEqual(stufen(s, true).map(x => x.art), ['anfang', 'tipp', 'tipp', 'loesung', 'ergebnis', 'merke']);

// ---- Übungen ----------------------------------------------------------------------------------------
assert.deepEqual(stufen({ art: 'loesen', titel: '', arbeitszeit: 5, merke: 'm' }, true).map(x => x.art), ['anfang', 'arbeit', 'merke']);
assert.deepEqual(stufen({ art: 'loesen', titel: '', arbeitszeit: 5 }, false).map(x => x.art), ['anfang']);
const tabelle = { namen: ['a'], zeilen: [{ zeile: 1, werte: ['1'] }, { zeile: 2, werte: ['–'] }] };
assert.deepEqual(stufen({ art: 'werte', titel: '', tabelle, laeuft: true }, true).map(x => x.art), ['anfang', 'zeile', 'zeile', 'ergebnis']);
assert.deepEqual(stufen({ art: 'werte', titel: '', tabelle }, false).map(x => x.art), ['anfang', 'aufloesung']);
const uebung = s => JSON.stringify({ ...l, schritte: [{ titel: 'x', ...s }] });
assert.deepEqual(lesen(schreiben(lesen(uebung({ art: 'werte', zellen: [], tabelle })))).schritte[0].tabelle, tabelle);
assert.throws(() => lesen(uebung({ art: 'werte', tabelle: { namen: ['a', 'b'], zeilen: [{ zeile: 1, werte: ['1'] }] } })), /jede Zeile/);
assert.throws(() => lesen(uebung({ art: 'fehler', fehlerzeile: 'zwei' })), /fehlerzeile/);
const ordnung = zusammenbauen(lesen(uebung({ art: 'ordnen', code: 'a = 1\nprint(a)' })), nb, () => 'z');
assert.ok(!ordnung.cells.some(c => String(c.source).includes('print(a)')), 'Die Reihenfolge ist verraten');
for (const code of ['a', 'a\nb', 'x = 1\nx = 1', 'a\nb\nc\nd', 'def f():\n    a\n\n    b\nf()']) {
  const z = codezeilen(code);
  const folge = mischen(z);
  assert.deepEqual([...folge].sort(), z.map((_, i) => i));
  assert.ok(new Set(z).size === 1 || richtigeZeilen(z, folge) < z.length, `${code} ist schon geordnet`);
}
assert.equal(richtigeZeilen(['a', 'a', 'b'], [1, 0, 2]), 3);
for (const [a, b, gut] of [['8', '8.0', true], ["'Wand'", 'Wand', true], ['(1,2)', '(1, 2)', true], ['', '0', false], ['3,4', '3.4', false], ['True', 'False', false]]) {
  assert.equal(gleich(a, b), gut, `${a} und ${b}`);
}

// ---- Lücken ------------------------------------------------------------------------------------------
const fertig = 'def f(x):\n    y = 2 * x\n    return y\n\nprint(f(3))';
const { leer, offen } = leeren(fertig, [{ von: 2, bis: 2, text: 'Verdoppeln' }, { von: 3, bis: 3 }, { von: 5, bis: 5 }]);
assert.equal(leer, 'def f(x):\n    # Lücke 1: Verdoppeln\n    ...\n    # Lücke 2\n    ...\n\n# Lücke 3\n...');
let voll = leer;
offen.forEach((o, i) => {
  assert.ok(istLeer(voll, i + 1, o));
  voll = fuellen(voll, i + 1, o);
  assert.ok(!istLeer(voll, i + 1, o));
});
assert.equal(voll.split('\n').filter(z => !z.includes('# Lücke')).join('\n'), fertig);
const eigenes = leer.replace('...', '...\n    y = x + x');
assert.equal(fuellen(eigenes, 1, offen[0]), eigenes, 'Selbst Geschriebenes wurde überschrieben');

// In SQL ist „#“ kein Kommentar
const magie = '%%sql\nSELECT name\nFROM wand\nWHERE dicke > 0.3';
assert.equal(leeren(magie, [{ von: 4, bis: 4, text: 'Dicke' }]).leer, '%%sql\nSELECT name\nFROM wand\n-- Lücke 1: Dicke\n...');
const alles = leeren(magie, [{ von: 1, bis: 4 }]);
assert.equal(alles.leer, '%%sql\n-- Lücke 1\n...', '„%%sql“ muss oben bleiben');
assert.equal(fuellen(alles.leer, 1, alles.offen[0]), '%%sql\n-- Lücke 1\nSELECT name\nFROM wand\nWHERE dicke > 0.3');
const abfrage = `a = "'''"  # '''\ndf = pd.read_sql('''\n  SELECT name\n  FROM wand\n''', v)\ndf\nt = \"\"\"\nHallo\n\"\"\"`;
assert.equal(leeren(abfrage, [{ von: 1, bis: 1 }, { von: 4, bis: 4 }, { von: 6, bis: 6 }, { von: 8, bis: 8 }]).leer,
  `# Lücke 1\n...\ndf = pd.read_sql('''\n  SELECT name\n  -- Lücke 2\n  ...\n''', v)\n# Lücke 3\n...\nt = \"\"\"\n# Lücke 4\n...\n\"\"\"`);

assert.equal(leeren(`# neu\n${fertig}`, [{ von: 2, bis: 2, beginnt: 'y = 2 * x' }]).offen[0].code, '    y = 2 * x', 'Die Lücke ist nicht mitgerückt');
const falsch = leer.replace('...', 'y = x * x\n    y = y + 1');
assert.equal(ersetzen(falsch, 1, offen[0]), fuellen(leer, 1, offen[0]), 'Musterlösung ersetzt den eigenen Versuch nicht sauber');
assert.equal(ersetzen(leer.replace(/\.\.\.$/, 'print(1)\nprint(2)'), 3, offen[2]), fuellen(leer, 3, offen[2]));
const nur = l => l.map(({ von, bis }) => [von, bis]);
assert.deepEqual(nur(umschalten(umschalten([], 2), 3)), [[2, 3]]);
assert.deepEqual(nur(umschalten([{ von: 3, bis: 3 }], 2)), [[2, 3]]);
assert.deepEqual(nur(teilen([{ von: 2, bis: 4 }], 3)), [[2, 2], [3, 4]]);
assert.deepEqual(nur(umschalten([{ von: 2, bis: 4 }], 3)), [[2, 2], [4, 4]]);
assert.deepEqual(umschalten([{ von: 2, bis: 2 }], 2), []);
const gemeinsam = zusammenbauen(lesen(uebung({ art: 'gemeinsam', code: fertig, luecken: [{ von: 2, bis: 2, notiz: 'geheim' }], notiz: 'geheim' })), nb, () => 'z');
assert.ok(JSON.stringify(gemeinsam).includes('2 * x') && !JSON.stringify(gemeinsam.cells).includes('2 * x'));
assert.ok(!/2 \* x|geheim/.test(JSON.stringify(leeresSkript(gemeinsam))), 'Die Lösung steht im leeren Skript');

// Lektionen in SQL: Die SQL-Datei ist die Grundlage, aus ihr werden Zellen und wieder eine SQL-Datei.
{
  const teile = zellenAus("-- Datenbank: a.db\n\n/*\n## Titel\n\nText; mit Semikolon\n*/\n\n-- Zuerst\nSELECT ';\n\n' AS x;\nSELECT 2; -- Ende\n\nSELECT 3\n\nFROM t");
  assert.deepEqual(teile.map(z => z.art), ['markdown', 'code', 'code']);
  assert.equal(teile[0].text, '## Titel\n\nText; mit Semikolon');
  assert.equal(teile[2].text, 'SELECT 3\n\nFROM t');
  const sql = readFileSync(new URL('./material/lektion/baustelle.sql', import.meta.url), 'utf8');
  const vorlage = notebookAusSql(sql, 'baustelle.sql');
  assert.equal(vorlage.metadata.binf_sql.datenbank, 'baustelle.db');
  assert.deepEqual(zellenAus(sqlAus(vorlage)), zellenAus(sql), 'Hin und zurück ändert die SQL-Datei');
  const lektion = lesen(readFileSync(new URL('./material/lektion/baustelle.lektion', import.meta.url), 'utf8'));
  assert.deepEqual(verloren(lektion, vorlage), []);
  assert.ok(beginntLeer(lektion, sql) && !beginntLeer(lektion, 'SELECT 1; -- create table') && !beginntLeer({ ...lektion, beginnt: 'datenbank' }, sql));
  const fertig = zusammenbauen(lektion, vorlage, () => 'z');
  assert.ok(fertig.cells.some(z => [z.source].flat().join('').includes('-- Lücke 1:')) && !fertig.cells.some(z => [z.source].flat().join('').includes('# Lücke')), 'In SQL ist „#“ kein Kommentar');
  const leer = sqlAus(leeresSkript(fertig));
  assert.ok(leer.startsWith('-- Datenbank: baustelle.db') && leer.includes('---- Schritt 16:') && !/Auf drei Dinge achten|'Holzbau Weiß', 'Freising'|LEFT JOIN lieferungen/.test(leer), 'Lösung oder Notiz im leeren Skript');
  const vorschlag = entwurf(vorlage, 'x/baustelle.sql');
  assert.deepEqual(vorschlag.schritte.slice(1, 4).map(s => [s.art, s.titel]), [['erklaeren', 'Tabelle lieferanten füllen'], ['erklaeren', 'Die zweite Tabelle'], ['erklaeren', 'Tabelle lieferungen füllen']]);
  assert.ok(vorschlag.titel === 'Was liegt auf der Baustelle?' && vorschlag.schritte.some(s => s.art === 'vorhersagen' && s.titel === 'Tabelle lieferungen abfragen'));
  assert.ok(aendert('insert into t values (1)') && aendert("REPLACE INTO t VALUES ('a')") && !aendert("SELECT replace(a, 'update', '') -- delete\nFROM t"));
  assert.equal(kennung('-- Eine mögliche Lösung\nSELECT 1;\n'), kennung('SELECT 1;'));
  const t = (spalten, ...zeilen) => ({ spalten, zeilen });
  const soll = t(['a', 'b'], ['x', 1], ['y', null]);
  assert.equal(abweichung(t(['n', 'm'], ['y', null], ['x', 1.0]), soll, false), null);
  assert.match(abweichung(t(['n', 'm'], ['y', null], ['x', 1]), soll, true), /Reihenfolge/);
  assert.match(abweichung(t(['n', 'm'], ['x', 1]), soll, false), /1 Zeile, erwartet: 2/);
  assert.match(abweichung(t(['n'], ['x'], ['y']), soll, false), /1 Spalte/);
  assert.match(abweichung(t(['n', 'm'], ['x', 1], ['y', 0]), soll, false), /y \| 0/, 'NULL ist nicht 0');
  assert.match(abweichung(null, soll, false), /SELECT/);
  assert.equal(tabellenAbweichung({ T: t(['b', 'a'], [1, 'x'], [null, 'y']) }, { t: soll }), null);
  assert.match(tabellenAbweichung({}, { t: soll }), /fehlt noch/);
  assert.match(tabellenAbweichung({ t: t(['a', 'b'], ['x', 2], ['y', null]) }, { t: soll }), /x \| 2/);
  assert.ok(sortiert('SELECT a FROM t ORDER BY a') && !sortiert('SELECT a FROM t'));
}

// Die Lösungen der Probe-Lektion stimmen mit dem überein, was Python wirklich tut.
const probe = lesen(readFileSync(new URL('./material/lektion/04_python_funktionen.lektion', import.meta.url), 'utf8'));
for (const s of probe.schritte.filter(s => s.tabelle)) {
  const spur = JSON.parse(execFileSync('python3', ['-c', `
import contextlib, io, json, sys
d = json.load(sys.stdin); spur = []; offen = {}; g = {}
def merke(rahmen, zeile):
    spur.append([zeile, {n: repr({**g, **rahmen.f_locals}[n]) for n in d["namen"] if n in {**g, **rahmen.f_locals}}])
def verfolge(rahmen, art, _):
    if rahmen.f_code.co_filename != "uebung": return
    if art == "call" and rahmen.f_code.co_name != "<module>": merke(rahmen, rahmen.f_lineno)
    elif art in ("line", "return"):
        if rahmen in offen: merke(rahmen, offen[rahmen])
        offen[rahmen] = rahmen.f_lineno
    return verfolge
code = compile(d["code"], "uebung", "exec")
with contextlib.redirect_stdout(io.StringIO()):
    sys.settrace(verfolge); exec(code, g); sys.settrace(None)
print(json.dumps(spur))`], { input: JSON.stringify({ code: s.start, namen: s.tabelle.namen }) }).toString());
  for (const z of s.tabelle.zeilen) {
    const soll = Object.fromEntries(s.tabelle.namen.map((n, i) => [n, z.werte[i]]).filter(([, w]) => w !== '–'));
    assert.ok(spur.some(([zeile, w]) => zeile === z.zeile && JSON.stringify(w) === JSON.stringify(soll)), `Tabelle, Zeile ${z.zeile}: ${JSON.stringify(soll)} passt nicht zu ${JSON.stringify(spur)}`);
  }
}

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
