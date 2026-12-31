// Prüft die Texte der Fehlersuche ohne Browser: node tests/hilfe.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { bereinigen, geraet } from '../extensions/hilfe/src/bericht.ts';
import { erkennen, server } from '../extensions/hilfe/src/erkennen.ts';
import { erklaeren, stelle } from '../extensions/hilfe/src/fehlertexte.ts';

// ---- Echte Fehlermeldungen von Python, damit die Muster wirklich passen ----------------
const FAELLE = [
  ['print((1)', 'nie geschlossen'], ['x = 1)', 'keiner geöffneten'], ['x = "abc', 'Anführungszeichen'], ['if True\n  pass', 'Doppelpunkt'],
  ['if x = 1:\n  pass', 'Vergleich'], ['a + b = 3', 'Links vom'], ['x = [1 2]', 'Komma'], ['1 = x', 'Links vom'], ['x = 5m', 'Buchstaben'], ['x = 007', 'Null'],
  ['return 1', 'Stelle'], ['for i in range(3):\nprint(i)', 'eingerückte'], ['x = 1\n  y = 2', 'weiter eingerückt'], ['if True:\n    x = 1\n  y = 2', 'Einrückungen'],
  ['print(“a”)', 'Zeichen'], ['x = = 2', 'versteht'],
  ['print(hoehe)', '„hoehe“'], ['def f():\n  print(a)\n  a = 1\nf()', '„a“'],
  ['"a" + 1', 'Text und eine ganze Zahl'], ['1 + "a"', 'Links steht eine ganze Zahl, rechts ein Text'], ['None * 2', 'kein Wert'], ['"a" < 1', 'vergleichen'], ['"5" * 3.2', 'malgenommen'],
  ['def f(a, b): pass\nf(1)', 'fehlt eine Angabe: b'], ['def f(a): pass\nf(1, 2)', 'erwartet aber 1'], ['def f(a=1): pass\nf(1, 2)', '0 bis 1'], ['def f(): pass\nf(x=1)', '„x“'],
  ['sum = 3\nsum([1])', 'eine ganze Zahl'], ['x = 3\nx[0]', 'keine Einträge'], ['for i in 5: pass', 'Eintrag für Eintrag'], ['[1]["a"]', 'ganze Zahl'], ['"abc"[0] = "x"', 'stückweise'],
  ['int("3.5")', "'3.5'"], ['float("2,5")', "'2,5'"], ['a, b = 1, 2, 3', 'Namen'], ['a, b = [1]', 'Namen'], ['import math\nmath.sqrt(-1)', 'nicht möglich'],
  ['[1][3]', 'nicht gibt'], ['{"a": 1}["b"]', "'b'"], ['None.sort()', '„sort“'], ['import math\nmath.wurzel(2)', '„wurzel“'], ['"a".foo()', '„foo“'],
  ['1 / 0', 'null geteilt'], ['open("fehlt.csv")', "'fehlt.csv'"], ['import gibtsnicht', '„gibtsnicht“'], ['from math import wurzel', '„wurzel“'],
  ['def f(): f()\nf()', 'immer wieder'], ['assert 1 == 2', 'assert'], ['2.0 ** 5000', 'zu groß'], ['raise RuntimeError("x")', 'angehalten']
];
const meldungen = JSON.parse(execFileSync('python3', ['-c', `
import json, sys
aus = []
for code in json.load(sys.stdin):
    try:
        exec(compile(code, "x", "exec"), {})
        aus.append(["", ""])
    except BaseException as e:
        aus.append([type(e).__name__, e.msg if isinstance(e, SyntaxError) else str(e)])
print(json.dumps(aus))`], { input: JSON.stringify(FAELLE.map(f => f[0])), stdio: ['pipe', 'pipe', 'ignore'] }));
FAELLE.forEach(([code, erwartet], i) => {
  const { heisst } = erklaeren(...meldungen[i]);
  assert.ok(heisst.includes(erwartet), `${code}\n  ${meldungen[i].join(': ')}\n  → ${heisst}`);
});

// ---- Stelle im Code ----------------------------------------------------------------------
assert.deepEqual(stelle('File \x1b[36mCell In[4], line 3\x1b[39m\n'), { lauf: 4, zeile: 3, tief: false });
assert.deepEqual(stelle('Cell In[4], line 3\n…\nCell In[2], line 7, in f()\n…\nFile /lib/x.py:12, in g()\n'), { lauf: 2, zeile: 7, tief: true });
assert.equal(stelle('nichts'), null);

// ---- Bericht: nichts Geheimes und nichts Persönliches --------------------------------------
const geheim = bereinigen(
  'Fehler bei max.muster@hm.edu, hm-abcd12ef, https://gitlab.lrz.de/muster/repo?code=geheim123, Bearer abcdefgh12345678, ' +
  'schlüssel: sk-1234567890, /Users/max/x, „Max Muster.ipynb“ ist weg, 803a183c2decfc921b3536eb6abc76805f964a33'
);
for (const wort of ['muster', 'Muster', 'abcd12ef', 'geheim123', 'abcdefgh', '1234567890', '/max', '803a183c']) {
  assert.ok(!geheim.includes(wort), `${wort} steht noch in: ${geheim}`);
}
assert.ok(geheim.includes('https://gitlab.lrz.de/…') && geheim.includes('[Datei].ipynb'), geheim);
assert.equal(geraet('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0'), 'Edge 140, Windows');
assert.equal(geraet('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'), 'Safari 18, iOS');

// ---- Meldung → Thema -------------------------------------------------------------------------
for (const [text, thema] of [
  ['Das LRZ-GitLab antwortet nicht.', 'kurs'], ['Python-Crashkurs: Seit einer Minute geht es nicht weiter. Lade die Seite neu und versuch es noch einmal.', 'kurs'],
  ['Der Ordner ist nicht mehr erreichbar. Deine Dateien liegen weiter im Browser.', 'dateien'], ['QuotaExceededError', 'speicher'],
  ['Dein Browser hat das Anmeldefenster blockiert. Erlaube Pop-ups für diese Seite', 'anmeldung'],
  ['Die Blöcke konnten nicht geladen werden. Prüf deine Internetverbindung und lade die Seite neu.', 'internet'],
  ['Die Datei ist keine lesbare SQLite-Datenbank.', 'sql'], ['„a.ipynb“ ist nicht im OneDrive gesichert.', 'onedrive'], ['Etwas ganz anderes', null]
]) {
  assert.equal(erkennen(text), thema, text);
}
assert.equal(server('api.github.com antwortet mit Fehler 500.'), 'api.github.com');

// Texte zu Anmeldung und VPN stehen nur in kurse.json.
for (const datei of ['themen', 'pruefungen']) {
  assert.ok(!/eduVPN|LDAP/.test(readFileSync(new URL(`../extensions/hilfe/src/${datei}.ts`, import.meta.url), 'utf8')), datei);
}
console.log(`ok      ${FAELLE.length} Fehlermeldungen, Bericht und Zuordnung`);
