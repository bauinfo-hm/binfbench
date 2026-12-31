// Prüft die Übersetzung zwischen Python und Blöcken ohne Browser: node tests/bloecke.mjs
import assert from 'node:assert/strict';
import { lesen } from '../extensions/bloecke/src/lesen.ts';
import { schreiben } from '../extensions/bloecke/src/schreiben.ts';

const hin = q => {
  const g = lesen(q);
  assert(!('fehlerZeile' in g), `Zeile ${g.fehlerZeile} nicht lesbar:\n${q}`);
  return g;
};
/** Vergisst die ursprüngliche Schreibweise, damit jede Zeile neu aus den Blöcken entsteht. */
const vergessen = b => {
  for (; b; b = b.next?.block) {
    if (b.data) b.data = JSON.stringify({ koepfe: JSON.parse(b.data).koepfe.map(k => ({ ...k, n: '?' })) });
    Object.values(b.inputs ?? {}).forEach(i => vergessen(i.block));
  }
};
const neu = q => {
  const { programm, einheit } = hin(q);
  vergessen(programm);
  return schreiben(programm, einheit).quelle;
};
/** Alle Blöcke eines Typs */
const suche = (b, type, liste = []) => {
  for (; b; b = b.next?.block) {
    if (b.type === type) liste.push(b);
    Object.values(b.inputs ?? {}).forEach(i => suche(i.block, type, liste));
  }
  return liste;
};

// ---- Unveränderte Blöcke geben den Text Zeichen für Zeichen zurück -----------------------
for (const q of [
  '', 'x=1', "x = 'a'  # b", '# nur\n#Kommentar', 'if a :\n  b( 1,2 )\n  # innen\nelse:\n  c\n# außen',
  'for i in range( 3 ):\n\tprint(i)  # Tab', 'x = [\n    1,  # eins\n    2,\n]', 'def f(a, b=2) -> int:\n    """Text\n  schief"""\n    return a',
  '%matplotlib inline\n!pip install x\nx = 1', '%%time\nx = 1', 'try:\n    a\nexcept ValueError as e:\n    b\nfinally:\n    c',
  '@d\ndef f():\n    pass\n\n\nclass A(B):\n    x = 1', 'x = 1./2', 'print("a",\n      "b")', 'if a: b', 'while True:\n    break\n\n\nx'
]) {
  const { programm, einheit } = hin(q);
  if (q !== 'if a: b') assert.equal(schreiben(programm, einheit).quelle, q);
}

// ---- Neu geschriebene Blöcke bedeuten dasselbe -------------------------------------------
for (const [q, soll] of [
  ['x=(a+b)*c', 'x = (a + b) * c'], ['x=a-(b-c)', 'x = a - (b - c)'], ['x=(a-b)-c', 'x = a - b - c'], ['x=a**-b', 'x = a ** -b'],
  ['x=(-a)**2', 'x = (-a) ** 2'], ['x=-a**2', 'x = -a ** 2'], ['x=(-2)**2', 'x = (-2) ** 2'], ['x=2**(3**2)', 'x = 2 ** 3 ** 2'], ['x=(2**3)**2', 'x = (2 ** 3) ** 2'],
  ['x=not a or b', 'x = not a or b'], ['x=not (a or b) and c', 'x = not (a or b) and c'], ['x=a and not b or c', 'x = a and not b or c'],
  ['x=a<b<c', 'x = a<b<c'], ['x=(a<b)==c', 'x = (a < b) == c'], ['a,b=b,a', 'a,b = (b, a)'], ['x=(1,)', 'x = (1,)'],
  ['f(*a,k=1,**b)', 'f(*a, k=1, **b)'], ['s=sum(i for i in y)', 's = sum(i for i in y)'], ['"a".join(x)[1:2]', '"a".join(x)[1:2]'],
  ['x=(lambda y:y)(1)', 'x = (lambda y:y)(1)'], ['x=(a if b else c)+1', 'x = (a if b else c) + 1'], ["x='sagt \"ja\"'", "x = 'sagt \"ja\"'"],
  ['if a:\n b\nelif c:\n d\nelse:\n e', 'if a:\n b\nelif c:\n d\nelse:\n e'], ['x = ...', 'x = ...']
]) {
  assert.equal(neu(q), soll);
}

// ---- Eine Änderung fasst nur ihre Zeile an -------------------------------------------------
{
  const { programm, einheit } = hin("a=1 # eins\n\nfor i in  range(3): # Schleife\n  print( i )\n  b=2 # zwei");
  suche(programm, 'setze')[1].inputs.WERT.block.fields.ZAHL = '5';
  assert.equal(schreiben(programm, einheit).quelle, 'a=1 # eins\n\nfor i in  range(3): # Schleife\n  print( i )\n  b = 5  # zwei');
}
{
  // „sonst, wenn“ dazwischen: der Kommentar bleibt bei „sonst“
  const { programm } = hin('if a:\n    b\nelse:  # Rest\n    c');
  programm.extraState = { s: 1, e: true };
  assert.equal(schreiben(programm).quelle, 'if a:\n    b\nelif ...:\n    pass\nelse:  # Rest\n    c');
}
// ---- Lücken, Texte und Fehler ------------------------------------------------------------------
assert.equal(schreiben({ type: 'fuer', fields: { ZIEL: 'i' } }).quelle, 'for i in ...:\n    pass');
assert.equal(hin('x = ...').programm.inputs.WERT, undefined);
for (const [t, soll] of [['a"b', "'a\"b'"], ['a"b\'c', '"a\\"b\'c"'], ['C:\\', '"C:\\\\"'], ['a\\n', '"a\\n"']]) {
  assert.equal(schreiben({ type: 'werte', inputs: { WERT: { block: { type: 'text', fields: { TEXT: t } } } } }).quelle, soll);
}
assert.equal(lesen('x = 1\ny = (2 +').fehlerZeile, 2);
console.log('ok      Übersetzung zwischen Python und Blöcken');
