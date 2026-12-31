/** Die Leiste, aus der die Blöcke gezogen werden. */
import type { IBaustein } from './sprache.ts';
import { FARBE } from './bausteine.ts';

type Eintrag = IBaustein & { kind: 'block' };
const v = (block: IBaustein) => ({ shadow: block });
const zahl = (n: string | number): IBaustein => ({ type: 'zahl', fields: { ZAHL: String(n) } });
const text = (t: string, f = false): IBaustein => ({ type: 'text', fields: { TEXT: t }, ...(f && { extraState: { q: '"', f: 1 } }) });
const name = (n: string): IBaustein => ({ type: 'name', fields: { NAME: n } });
const vergleich = (): IBaustein => ({ type: 'vergleiche', fields: { OP: '>' }, inputs: { A: { block: name('x') }, B: v(zahl(0)) } });
const b = (type: string, rest: Omit<IBaustein, 'type'> = {}): Eintrag => ({ kind: 'block', type, ...rest });

function aufruf(n: string, werte: IBaustein[], tun = false, vor: string[] = []): Eintrag {
  return b(tun ? 'aufruf_tun' : 'aufruf', {
    extraState: { n, a: werte.map((_, i) => vor[i] ?? '') },
    inputs: Object.fromEntries(werte.map((w, i) => [`W${i}`, v(w)]))
  });
}
function methode(n: string, objekt: string, werte: IBaustein[], tun = false): Eintrag {
  const e = aufruf(n, werte, tun);
  e.extraState.m = true;
  e.inputs!.VON = { block: name(objekt) };
  return e;
}
const rechnung = (op: string) => b('rechne', { fields: { OP: op }, inputs: { A: v(zahl(1)), B: v(zahl(1)) } });
const wenn = (extraState: object) => b('falls', { extraState, inputs: { WENN0: { block: vergleich() } } });

export interface INamen {
  variablen: string[];
  funktionen: { name: string; anzahl: number }[];
}

export function variablen({ variablen }: INamen): Eintrag[] {
  return [
    b('setze', { fields: { ZIEL: 'x' }, inputs: { WERT: v(zahl(0)) } }),
    b('aendere', { fields: { ZIEL: 'x', OP: '+=' }, inputs: { WERT: v(zahl(1)) } }),
    ...(variablen.length ? variablen : ['x']).map(n => b('name', { fields: { NAME: n } }))
  ];
}

export function funktionen({ funktionen }: INamen): Eintrag[] {
  const namen = (n: number) => Array.from({ length: n }, () => zahl(0));
  return [
    b('funktion', { fields: { NAME: 'flaeche', PARAM: 'breite, hoehe' } }),
    b('gib_zurueck'),
    ...(funktionen.length ? funktionen : [{ name: 'funktion', anzahl: 1 }]).flatMap(f => [
      aufruf(f.name, namen(f.anzahl)),
      aufruf(f.name, namen(f.anzahl), true)
    ]),
    b('klasse', { fields: { NAME: 'Bauteil' } })
  ];
}

const gruppe = (name: string, colour: string, inhalt: Eintrag[] | string) => ({
  kind: 'category',
  name,
  colour,
  ...(typeof inhalt === 'string' ? { custom: inhalt } : { contents: inhalt })
});

export const LEISTE = {
  kind: 'categoryToolbox',
  contents: [
    gruppe('Ausgabe', FARBE.ausgabe, [
      aufruf('print', [text('Hallo')], true),
      aufruf('print', [text('Ergebnis:'), name('x')], true),
      aufruf('input', [text('Wie heißt du?')]),
      b('werte', { inputs: { WERT: { block: name('x') } } })
    ]),
    gruppe('Variablen', FARBE.variablen, 'VARIABLEN'),
    gruppe('Rechnen', FARBE.rechnen, [
      b('zahl', { fields: { ZAHL: '0' } }),
      ...['+', '-', '*', '/', '**', '%'].map(rechnung),
      aufruf('round', [zahl('3.14159'), zahl(2)]),
      aufruf('int', [text('5')]),
      aufruf('float', [text('2.5')]),
      aufruf('abs', [zahl(-1)]),
      aufruf('math.sqrt', [zahl(9)])
    ]),
    gruppe('Text', FARBE.text, [
      b('text', { fields: { TEXT: 'Text' } }),
      b('text', { fields: { TEXT: 'x ist {x}' }, extraState: { q: '"', f: 1 } }),
      b('rechne', { fields: { OP: '+' }, inputs: { A: v(text('Bau')), B: v(text('Informatik')) } }),
      aufruf('str', [zahl(5)]),
      methode('upper', 'x', []),
      methode('lower', 'x', [])
    ]),
    gruppe('Wenn', FARBE.logik, [
      wenn({ s: 0, e: false }),
      wenn({ s: 0, e: true }),
      b('vergleiche', { fields: { OP: '==' }, inputs: { A: v(zahl(1)), B: v(zahl(1)) } }),
      b('vergleiche', { fields: { OP: '<' }, inputs: { A: v(zahl(1)), B: v(zahl(2)) } }),
      b('verbinde', { fields: { OP: 'and' } }),
      b('nicht'),
      b('wahr', { fields: { WERT: 'True' } })
    ]),
    gruppe('Schleifen', FARBE.schleifen, [
      b('fuer', { fields: { ZIEL: 'i' }, inputs: { WERT: { block: aufruf('range', [zahl(5)]) } } }),
      b('fuer', { fields: { ZIEL: 'element' }, inputs: { WERT: { block: name('liste') } } }),
      b('solange', { inputs: { WENN0: { block: vergleich() } } }),
      aufruf('range', [zahl(1), zahl(11)]),
      aufruf('range', [zahl(0), zahl(10), zahl(2)]),
      b('springe', { fields: { WAS: 'break' } }),
      b('springe', { fields: { WAS: 'continue' } })
    ]),
    gruppe('Listen', FARBE.listen, [
      b('liste', { extraState: { z: 3 }, inputs: { W0: v(zahl(1)), W1: v(zahl(2)), W2: v(zahl(3)) } }),
      b('element', { inputs: { VON: { block: name('liste') }, STELLE: v(zahl(0)) } }),
      methode('append', 'liste', [zahl(4)], true),
      methode('remove', 'liste', [zahl(4)], true),
      aufruf('len', [name('liste')]),
      aufruf('sum', [name('liste')]),
      aufruf('min', [name('liste')]),
      aufruf('max', [name('liste')]),
      aufruf('sorted', [name('liste')]),
      b('ausschnitt', { fields: { TEIL: '0:2' }, inputs: { VON: { block: name('liste') } } }),
      b('woerterbuch', { extraState: { z: 1 }, inputs: { S0: v(text('breite')), W0: v(zahl(3)) } })
    ]),
    gruppe('Funktionen', FARBE.funktionen, 'FUNKTIONEN'),
    gruppe('Python', FARBE.python, [
      b('kommentar', { fields: { TEXT: 'Was macht dieser Teil?' } }),
      b('importiere', { fields: { MODUL: 'math' } }),
      b('importiere', { fields: { MODUL: 'numpy', ALS: 'np' }, extraState: { als: true } }),
      b('importiere_aus', { fields: { MODUL: 'math', NAMEN: 'sqrt, pi' } }),
      b('gliederung', { extraState: { k: ['try', 'except'] }, fields: { KOPF1: 'ValueError' } }),
      b('gliederung', { extraState: { k: ['with'] }, fields: { KOPF0: 'open("daten.txt") as datei' } }),
      b('roh', { fields: { CODE: 'pass' } }),
      b('roh_wert', { fields: { CODE: 'x' } })
    ])
  ]
};
