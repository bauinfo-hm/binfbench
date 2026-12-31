/** Aussehen und Verhalten der Blöcke. Die Übersetzung nach Python steht in schreiben.ts. */
import { registerFieldMultilineInput } from '@blockly/field-multilineinput';
import * as Blockly from 'blockly/core';

export const FARBE = {
  start: '#c42b2b',
  ausgabe: '#0033cc',
  variablen: '#b3400e',
  rechnen: '#1b7a3d',
  text: '#7a3e9d',
  logik: '#8a6100',
  schleifen: '#a1195b',
  listen: '#00707a',
  funktionen: '#5a3fc0',
  python: '#4a4a4a'
};

interface IBauart {
  farbe: string;
  hilfe: string;
  /** Wert, Anweisung oder der Start */
  form: 'wert' | 'tun' | 'start';
  bauen: (b: Block, zustand: any) => void;
  anfang?: any;
}
type Block = Blockly.BlockSvg & { zustand: any };

// ---- Eingaben der Studierenden --------------------------------------------------

const VARIABLE = /^[\p{L}_][\p{L}\p{N}_]*$/u;

/** Aus „meine zahl“ wird `meine_zahl`. Alles andere bleibt, denn links vom = darf auch `liste[0]` stehen. */
const name = (s: string): string | null => {
  const t = s.trim();
  if (!t || /^\d/.test(t)) {
    return null;
  }
  const verbunden = t.replace(/\s+/g, '_');
  return VARIABLE.test(verbunden) ? verbunden : t;
};
const zahl = (s: string): string | null => {
  const t = s.trim().replace(',', '.');
  return /^-?(0[xXbBoO][\da-fA-F_]+|(\d[\d_]*\.?[\d_]*|\.\d[\d_]*)([eE][+-]?\d+)?[jJ]?)$/.test(t) ? t : null;
};

const texteingabe = (wert: string, pruefung?: (s: string) => string | null) => {
  const f = new Blockly.FieldTextInput(wert, pruefung);
  f.maxDisplayLength = 40;
  return f;
};
const auswahl = (paare: [string, string][]) =>
  new Blockly.FieldDropdown(paare, undefined);

// Vergleiche und Rechenzeichen zeigen das Zeichen aus Python, damit man es im Code wiedererkennt.
const zeichen = (liste: string[], worte: Record<string, string> = {}) =>
  auswahl(liste.map(z => [worte[z] ? `${z}   ${worte[z]}` : z, z]));

// ---- Knöpfe zum Erweitern -----------------------------------------------------------

const bild = (pfad: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#fff"/><path d="${pfad}" stroke="#161616" stroke-width="2.5"/></svg>`
  )}`;
const PLUS = bild('M6 12h12M12 6v12');
const MINUS = bild('M6 12h12');

const knopf = (b: Block, art: 'plus' | 'minus', titel: string, neu: (z: any) => any, weg: string[] = []) =>
  new Blockly.FieldImage(art === 'plus' ? PLUS : MINUS, 26, 26, titel, () => aendern(b, neu({ ...b.zustand }), weg));

/** Ändert die Form eines Blocks so, dass „Rückgängig“ sie wieder herstellt. */
function aendern(b: Block, neu: any, weg: string[]): void {
  if (b.isInFlyout) {
    return;
  }
  Blockly.Events.setGroup(true);
  for (const eingang of weg) {
    const ziel = b.getInputTargetBlock(eingang);
    if (ziel && !ziel.isShadow()) {
      ziel.unplug();
      ziel.bumpNeighbours();
    }
  }
  const alt = JSON.stringify(b.zustand);
  Blockly.Events.disable();
  try {
    b.loadExtraState!(neu);
  } finally {
    Blockly.Events.enable();
  }
  Blockly.Events.fire(new (Blockly.Events.get(Blockly.Events.BLOCK_CHANGE))(b, 'mutation', null, alt, JSON.stringify(neu)));
  Blockly.Events.setGroup(false);
}

/** Baut die Eingänge neu auf und steckt alles wieder an, was vorher dran war. */
function umbauen(b: Block, bauen: () => void): void {
  const vorher = b.inputList.map(e => ({
    name: e.name,
    ziel: e.connection?.targetBlock(),
    schatten: e.connection?.getShadowState(true)
  }));
  // Den Namen eines Aufrufs bringt der neue Zustand selbst mit.
  const felder = new Map([...b.getFields()].filter(f => f.name && !b.type.startsWith('aufruf')).map(f => [f.name!, f.getValue()]));
  for (const { name: n, ziel } of vorher) {
    if (n && ziel && !ziel.isShadow()) {
      ziel.unplug();
    }
  }
  while (b.inputList.length) {
    b.inputList[0].connection?.setShadowState(null);
    b.removeInput(b.inputList[0].name, true);
  }
  bauen();
  for (const [n, wert] of felder) {
    b.getField(n)?.setValue(wert);
  }
  for (const { name: n, ziel, schatten } of vorher) {
    const eingang = n && b.getInput(n);
    if (eingang && eingang.connection) {
      if (schatten) {
        eingang.connection.setShadowState(schatten);
      }
      if (ziel && !ziel.isShadow()) {
        eingang.connection.connect((ziel.outputConnection ?? ziel.previousConnection)!);
      }
    }
  }
}

const NULL = { type: 'zahl', fields: { ZAHL: '0' } };
const LEER = { type: 'text', fields: { TEXT: '' } };

/** Eingang mit Vorgabewert für neu hinzugefügte Plätze */
const platz = (b: Block, n: string, vorgabe?: object) => {
  const e = b.appendValueInput(n);
  if (vorgabe && b.zustand.neu === n) {
    e.connection!.setShadowState(vorgabe as Blockly.serialization.blocks.State);
  }
  return e;
};

// ---- Aufrufe von Funktionen ------------------------------------------------------------

/** Text vor jedem Eingang. Die passende Fassung richtet sich nach der Zahl der Eingänge. */
const BEKANNT: Record<string, { farbe: string; hilfe: string; texte: string[][]; mehr?: object }> = {
  print: { farbe: FARBE.ausgabe, hilfe: 'Zeigt Texte und Werte unter der Zelle an.', texte: [['gib aus']], mehr: LEER },
  input: { farbe: FARBE.ausgabe, hilfe: 'Stellt eine Frage und wartet auf eine Antwort. Die Antwort ist immer ein Text.', texte: [['frage nach']] },
  int: { farbe: FARBE.rechnen, hilfe: 'Macht aus einem Text oder einer Kommazahl eine ganze Zahl.', texte: [['ganze Zahl aus']] },
  float: { farbe: FARBE.rechnen, hilfe: 'Macht aus einem Text eine Kommazahl.', texte: [['Kommazahl aus']] },
  round: { farbe: FARBE.rechnen, hilfe: 'Rundet eine Zahl.', texte: [['runde'], ['runde', 'Nachkommastellen']] },
  abs: { farbe: FARBE.rechnen, hilfe: 'Der Betrag, also die Zahl ohne Minus.', texte: [['Betrag von']] },
  'math.sqrt': { farbe: FARBE.rechnen, hilfe: 'Die Quadratwurzel. Braucht vorher „importiere math“.', texte: [['Wurzel aus']] },
  str: { farbe: FARBE.text, hilfe: 'Macht aus einer Zahl einen Text.', texte: [['Text aus']] },
  range: {
    farbe: FARBE.schleifen,
    hilfe: 'Zahlen der Reihe nach. Die letzte Zahl ist nicht mehr dabei: bis vor 5 heißt 0, 1, 2, 3, 4.',
    texte: [['Zahlen von 0 bis vor'], ['Zahlen von', 'bis vor'], ['Zahlen von', 'bis vor', 'in Schritten von']]
  },
  len: { farbe: FARBE.listen, hilfe: 'Zählt die Elemente einer Liste oder die Zeichen eines Textes.', texte: [['Länge von']] },
  sum: { farbe: FARBE.listen, hilfe: 'Zählt alle Zahlen einer Liste zusammen.', texte: [['Summe von']] },
  min: { farbe: FARBE.listen, hilfe: 'Der kleinste Wert.', texte: [['kleinster Wert von']] },
  max: { farbe: FARBE.listen, hilfe: 'Der größte Wert.', texte: [['größter Wert von']] },
  sorted: { farbe: FARBE.listen, hilfe: 'Eine sortierte Kopie der Liste.', texte: [['sortiert:']] }
};
const BEKANNTE_METHODEN: typeof BEKANNT = {
  append: { farbe: FARBE.listen, hilfe: 'Fügt der Liste hinten ein Element hinzu.', texte: [['hänge hinten an:']] },
  remove: { farbe: FARBE.listen, hilfe: 'Entfernt das erste Element mit diesem Wert.', texte: [['entferne den Wert']] },
  insert: { farbe: FARBE.listen, hilfe: 'Fügt an einer Stelle ein Element ein.', texte: [[], ['füge an Stelle', 'ein:']] },
  upper: { farbe: FARBE.text, hilfe: 'Der Text in Großbuchstaben.', texte: [] },
  lower: { farbe: FARBE.text, hilfe: 'Der Text in Kleinbuchstaben.', texte: [] }
};

function aufruf(b: Block, z: { n?: string; a?: string[]; m?: boolean }): void {
  const { n = 'funktion', a = [], m = false } = z;
  const bekannt = (m ? BEKANNTE_METHODEN : BEKANNT)[n];
  const texte = bekannt?.texte.find(t => t.length === a.length) ?? (n === 'print' && a.length ? bekannt.texte[0] : undefined);
  b.setColour(bekannt?.farbe ?? FARBE.funktionen);
  b.setTooltip(bekannt?.hilfe ?? 'Führt eine Funktion aus. In die Felder kommen die Werte, mit denen sie arbeiten soll.');
  if (m) {
    b.appendValueInput('VON').appendField(texte ? 'bei' : '');
  }
  if (!texte) {
    b.appendDummyInput('KOPF')
      .appendField(m ? '.' : 'führe aus')
      .appendField(texteingabe(n, neu => {
        const gut = name(neu);
        if (gut) {
          b.zustand = { ...b.zustand, n: gut };
        }
        return gut;
      }), 'NAME');
  }
  a.forEach((vor, i) => {
    const eingang = platz(b, `W${i}`, n === 'print' ? LEER : NULL);
    const text = [texte?.[i], vor.replace(/=$/, ' =')].filter(Boolean).join(' ') || (i && texte ? 'und' : '');
    if (text) {
      eingang.appendField(text);
    }
  });
  if (!texte || n === 'print') {
    // Neue Werte kommen vor die benannten, sonst wäre es kein gültiges Python.
    const wo = a.findIndex(v => v);
    const reihe = b.appendDummyInput('MEHR');
    if (wo < 0) {
      reihe.appendField(knopf(b, 'plus', 'Noch ein Wert', s => ({ ...s, a: [...a, ''], neu: `W${a.length}` })));
    }
    if (a.length) {
      reihe.appendField(knopf(b, 'minus', 'Letzten Wert entfernen', s => ({ ...s, a: a.slice(0, -1) }), [`W${a.length - 1}`]));
    }
  }
}

// ---- Alle Blöcke -----------------------------------------------------------------------------

const reihe = (anfang: string, ende: string) => (b: Block, { z = 0 }: { z?: number }) => {
  b.appendDummyInput('KOPF').appendField(anfang);
  for (let i = 0; i < z; i++) {
    const e = platz(b, `W${i}`, NULL);
    if (i) {
      e.appendField(',');
    }
  }
  const schluss = b.appendDummyInput('MEHR').appendField(ende);
  schluss.appendField(knopf(b, 'plus', 'Noch ein Element', s => ({ ...s, z: z + 1, neu: `W${z}` })));
  if (z) {
    schluss.appendField(knopf(b, 'minus', 'Letztes Element entfernen', s => ({ ...s, z: z - 1 }), [`W${z - 1}`]));
  }
};
const zwei = (ops: () => Blockly.Field) => (b: Block) => {
  b.appendValueInput('A');
  b.appendValueInput('B').appendField(ops(), 'OP');
};

const ABSCHNITTE: Record<string, string> = {
  try: 'versuche', except: 'bei Fehler', else: 'sonst', finally: 'am Ende immer', with: 'mit', for: 'wiederhole für', while: 'wiederhole solange'
};

const ARTEN: Record<string, IBauart> = {
  start: {
    form: 'start', farbe: FARBE.start, hilfe: 'Hier beginnt das Programm. Python liest von oben nach unten.',
    bauen: b => b.appendDummyInput().appendField('Start')
  },

  // Werte
  name: {
    form: 'wert', farbe: FARBE.variablen, hilfe: 'Der Wert, der gerade unter diesem Namen gespeichert ist.',
    bauen: b => b.appendDummyInput().appendField(texteingabe('x', name), 'NAME')
  },
  zahl: {
    form: 'wert', farbe: FARBE.rechnen, hilfe: 'Eine Zahl. In Python steht ein Punkt statt des Kommas.',
    bauen: b => b.appendDummyInput().appendField(texteingabe('0', zahl), 'ZAHL')
  },
  text: {
    form: 'wert', farbe: FARBE.text, hilfe: 'Ein Text. In Python steht er in Anführungszeichen.',
    bauen: (b, z) => {
      const zeile = b.appendDummyInput().appendField(z.f ? 'Text mit {Werten} „' : '„');
      zeile.appendField(texteingabe(''), 'TEXT').appendField('“');
      if (z.f) {
        b.setTooltip('Ein Text, in dem {name} durch den Wert ersetzt wird. In Python steht ein f davor.');
      }
    }
  },
  wahr: {
    form: 'wert', farbe: FARBE.logik, hilfe: 'Wahr, falsch oder nichts.',
    bauen: b => b.appendDummyInput().appendField(auswahl([['wahr', 'True'], ['falsch', 'False'], ['nichts', 'None']]), 'WERT')
  },
  rechne: {
    form: 'wert', farbe: FARBE.rechnen, hilfe: 'Rechnet mit zwei Werten. Klammern setzt Python-Code passend zu den Blöcken.',
    bauen: zwei(() => zeichen(['+', '-', '*', '/', '//', '%', '**'], {
      '*': 'mal', '/': 'geteilt', '//': 'geteilt, ohne Rest', '%': 'Rest beim Teilen', '**': 'hoch'
    }))
  },
  minus: { form: 'wert', farbe: FARBE.rechnen, hilfe: 'Dreht das Vorzeichen um.', bauen: b => b.appendValueInput('A').appendField('−') },
  vergleiche: {
    form: 'wert', farbe: FARBE.logik, hilfe: 'Vergleicht zwei Werte. Das Ergebnis ist wahr oder falsch.',
    bauen: zwei(() => zeichen(['==', '!=', '<', '>', '<=', '>=', 'in', 'not in', 'is', 'is not'], {
      '==': 'gleich', '!=': 'ungleich', '<': 'kleiner', '>': 'größer', '<=': 'höchstens', '>=': 'mindestens',
      in: 'kommt vor in', 'not in': 'kommt nicht vor in', is: 'ist', 'is not': 'ist nicht'
    }))
  },
  verbinde: {
    form: 'wert', farbe: FARBE.logik, hilfe: 'und: beides muss stimmen. oder: eines genügt.',
    bauen: zwei(() => auswahl([['und', 'and'], ['oder', 'or']]))
  },
  nicht: { form: 'wert', farbe: FARBE.logik, hilfe: 'Macht aus wahr falsch und umgekehrt.', bauen: b => b.appendValueInput('A').appendField('nicht') },
  aufruf: { form: 'wert', farbe: FARBE.funktionen, hilfe: '', bauen: aufruf, anfang: { n: 'funktion', a: [] } },
  liste: { form: 'wert', farbe: FARBE.listen, hilfe: 'Mehrere Werte in einer festen Reihenfolge.', bauen: reihe('Liste [', ']'), anfang: { z: 0 } },
  tupel: { form: 'wert', farbe: FARBE.listen, hilfe: 'Mehrere Werte, die zusammengehören und sich nicht mehr ändern.', bauen: reihe('Gruppe (', ')'), anfang: { z: 0 } },
  woerterbuch: {
    form: 'wert', farbe: FARBE.listen, hilfe: 'Ein Wörterbuch: Zu jedem Schlüssel gehört ein Wert.', anfang: { z: 0 },
    bauen: (b, { z = 0 }) => {
      b.appendDummyInput('KOPF').appendField('Wörterbuch {');
      for (let i = 0; i < z; i++) {
        const e = platz(b, `S${i}`, LEER);
        if (i) {
          e.appendField(',');
        }
        platz(b, `W${i}`, NULL).appendField(':');
      }
      const schluss = b.appendDummyInput('MEHR').appendField('}');
      schluss.appendField(knopf(b, 'plus', 'Noch ein Paar', s => ({ ...s, z: z + 1 })));
      if (z) {
        schluss.appendField(knopf(b, 'minus', 'Letztes Paar entfernen', s => ({ ...s, z: z - 1 }), [`S${z - 1}`, `W${z - 1}`]));
      }
    }
  },
  element: {
    form: 'wert', farbe: FARBE.listen, hilfe: 'Holt ein Element heraus. Python zählt ab 0: Das erste Element hat die Stelle 0.',
    bauen: b => {
      b.appendValueInput('VON').appendField('aus');
      b.appendValueInput('STELLE').appendField('das Element [');
      b.appendDummyInput().appendField(']');
    }
  },
  ausschnitt: {
    form: 'wert', farbe: FARBE.listen, hilfe: 'Ein Teil der Liste, zum Beispiel 1:3 für die Stellen 1 und 2.',
    bauen: b => {
      b.appendValueInput('VON').appendField('aus');
      b.appendDummyInput().appendField('den Teil [').appendField(texteingabe('0:2'), 'TEIL').appendField(']');
    }
  },
  eigenschaft: {
    form: 'wert', farbe: FARBE.funktionen, hilfe: 'Eine Eigenschaft eines Objekts.',
    bauen: b => {
      b.appendValueInput('VON');
      b.appendDummyInput().appendField('.').appendField(texteingabe('name', name), 'NAME');
    }
  },
  roh_wert: {
    form: 'wert', farbe: FARBE.python, hilfe: 'Ein Stück Python, für das es keinen eigenen Block gibt. Du kannst es hier direkt ändern.',
    bauen: b => b.appendDummyInput().appendField('Python').appendField(mehrzeilig(''), 'CODE')
  },

  // Anweisungen
  setze: {
    form: 'tun', farbe: FARBE.variablen, hilfe: 'Speichert einen Wert unter einem Namen. In Python ist das ein einfaches =.',
    bauen: b => b.appendValueInput('WERT').appendField('setze').appendField(texteingabe('x', name), 'ZIEL').appendField('auf')
  },
  aendere: {
    form: 'tun', farbe: FARBE.variablen, hilfe: 'Rechnet mit dem alten Wert weiter und speichert das Ergebnis unter demselben Namen.',
    bauen: b =>
      b.appendValueInput('WERT').appendField('ändere').appendField(texteingabe('x', name), 'ZIEL')
        .appendField(zeichen(['+=', '-=', '*=', '/=', '//=', '%=', '**='], { '+=': 'plus', '-=': 'minus', '*=': 'mal', '/=': 'geteilt' }), 'OP')
  },
  aufruf_tun: { form: 'tun', farbe: FARBE.funktionen, hilfe: '', bauen: aufruf, anfang: { n: 'funktion', a: [] } },
  werte: {
    form: 'tun', farbe: FARBE.ausgabe, hilfe: 'Berechnet einen Wert. Steht er ganz am Ende der Zelle, zeigt das Notebook ihn an.',
    bauen: b => b.appendValueInput('WERT').appendField('zeige am Ende')
  },
  falls: {
    form: 'tun', farbe: FARBE.logik, hilfe: 'Führt den inneren Teil nur aus, wenn die Bedingung stimmt.', anfang: { s: 0, e: false },
    bauen: (b, { s = 0, e = false }) => {
      for (let i = 0; i <= s; i++) {
        const zeile = b.appendValueInput(`WENN${i}`).appendField(i ? 'sonst, wenn' : 'wenn');
        if (i && i === s) {
          zeile.appendField(knopf(b, 'minus', '„sonst, wenn“ entfernen', z => ({ ...z, s: s - 1 }), [`WENN${i}`, `TUN${i}`]));
        }
        b.appendStatementInput(`TUN${i}`);
      }
      if (e) {
        b.appendDummyInput('SONSTKOPF').appendField('sonst')
          .appendField(knopf(b, 'minus', '„sonst“ entfernen', z => ({ ...z, e: false }), ['SONST']));
        b.appendStatementInput('SONST');
      }
      const mehr = b.appendDummyInput('MEHR')
        .appendField(knopf(b, 'plus', '„sonst, wenn“ hinzufügen', z => ({ ...z, s: s + 1 }))).appendField('sonst, wenn');
      if (!e) {
        mehr.appendField(knopf(b, 'plus', '„sonst“ hinzufügen', z => ({ ...z, e: true }))).appendField('sonst');
      }
    }
  },
  solange: {
    form: 'tun', farbe: FARBE.schleifen, hilfe: 'Wiederholt den inneren Teil, solange die Bedingung stimmt.',
    bauen: b => {
      b.appendValueInput('WENN0').appendField('wiederhole, solange');
      b.appendStatementInput('TUN0');
    }
  },
  fuer: {
    form: 'tun', farbe: FARBE.schleifen, hilfe: 'Geht alle Werte der Reihe nach durch. Der aktuelle Wert steht jeweils unter dem Namen.',
    bauen: b => {
      b.appendValueInput('WERT').appendField('wiederhole für jedes').appendField(texteingabe('i', name), 'ZIEL').appendField('in');
      b.appendStatementInput('TUN0');
    }
  },
  springe: {
    form: 'tun', farbe: FARBE.schleifen, hilfe: 'Steuert die Schleife, in der dieser Block steht.',
    bauen: b =>
      b.appendDummyInput().appendField(
        auswahl([['Schleife abbrechen', 'break'], ['weiter mit dem nächsten Durchlauf', 'continue'], ['nichts tun', 'pass']]), 'WAS'
      )
  },
  funktion: {
    form: 'tun', farbe: FARBE.funktionen, hilfe: 'Gibt einem Stück Programm einen Namen. Es läuft erst, wenn du die Funktion ausführst.',
    bauen: (b, { r = false }) => {
      const kopf = b.appendDummyInput().appendField('Funktion').appendField(texteingabe('meine_funktion', name), 'NAME')
        .appendField('mit (').appendField(texteingabe(''), 'PARAM').appendField(')');
      if (r) {
        kopf.appendField('Ergebnis:').appendField(texteingabe('None'), 'ERGEBNIS');
      }
      b.appendStatementInput('TUN0');
    }
  },
  gib_zurueck: {
    form: 'tun', farbe: FARBE.funktionen, hilfe: 'Beendet die Funktion und liefert das Ergebnis an die Stelle, an der sie ausgeführt wurde.',
    bauen: (b, { leer = false }) =>
      leer ? b.appendDummyInput().appendField('verlasse die Funktion') : b.appendValueInput('WERT').appendField('gib zurück')
  },
  klasse: {
    form: 'tun', farbe: FARBE.funktionen, hilfe: 'Ein Bauplan für eigene Objekte.',
    bauen: b => {
      b.appendDummyInput().appendField('Klasse').appendField(texteingabe('Bauteil', name), 'NAME')
        .appendField('baut auf (').appendField(texteingabe(''), 'BASIS').appendField(')');
      b.appendStatementInput('TUN0');
    }
  },
  gliederung: {
    form: 'tun', farbe: FARBE.python, hilfe: 'Ein Abschnitt mit eigenem Inhalt.', anfang: { k: ['try', 'except'] },
    bauen: (b, { k = [] }: { k?: string[] }) => {
      k.forEach((wort, i) => {
        const kopf = b.appendDummyInput().appendField(ABSCHNITTE[wort] ?? wort);
        if (!['try', 'else', 'finally'].includes(wort)) {
          kopf.appendField(texteingabe(''), `KOPF${i}`);
        }
        b.appendStatementInput(`TUN${i}`);
      });
    }
  },
  importiere: {
    form: 'tun', farbe: FARBE.python, hilfe: 'Macht ein Paket benutzbar.',
    bauen: (b, { als = false }) => {
      const zeile = b.appendDummyInput().appendField('importiere').appendField(texteingabe('math'), 'MODUL');
      if (als) {
        zeile.appendField('als').appendField(texteingabe('np', name), 'ALS');
      }
    }
  },
  importiere_aus: {
    form: 'tun', farbe: FARBE.python, hilfe: 'Holt einzelne Teile aus einem Paket.',
    bauen: b =>
      b.appendDummyInput().appendField('aus').appendField(texteingabe('math'), 'MODUL')
        .appendField('importiere').appendField(texteingabe('sqrt'), 'NAMEN')
  },
  kommentar: {
    form: 'tun', farbe: '#666666', hilfe: 'Eine Notiz für Menschen. Python überspringt sie.',
    bauen: b => b.appendDummyInput().appendField('#').appendField(texteingabe(''), 'TEXT')
  },
  roh: {
    form: 'tun', farbe: FARBE.python, hilfe: 'Python-Code, für den es keinen eigenen Block gibt. Du kannst ihn hier direkt ändern.',
    bauen: b => b.appendDummyInput().appendField('Python').appendField(mehrzeilig('pass'), 'CODE')
  }
};

let Mehrzeilig: any;
function mehrzeilig(wert: string): Blockly.Field {
  const f = new Mehrzeilig(wert);
  f.maxDisplayLength = 60;
  f.setMaxLines?.(12);
  return f;
}

export function anmelden(): void {
  registerFieldMultilineInput();
  Mehrzeilig = Blockly.registry.getClass(Blockly.registry.Type.FIELD, 'field_multilinetext');
  for (const [art, { form, farbe, hilfe, bauen, anfang }] of Object.entries(ARTEN)) {
    const formen = !!anfang || bauen.length > 1;
    Blockly.Blocks[art] = {
      init(this: Block) {
        this.zustand = anfang ?? {};
        this.setColour(farbe);
        this.setTooltip(hilfe);
        this.setInputsInline(true);
        if (form === 'wert') {
          this.setOutput(true);
        } else {
          this.setNextStatement(true);
          if (form === 'tun') {
            this.setPreviousStatement(true);
          } else {
            (this as any).hat = 'cap';
            this.setDeletable(false);
            this.setMovable(false);
          }
        }
        bauen(this, this.zustand);
      },
      ...(formen && {
        saveExtraState(this: Block) {
          const { neu: _, ...rest } = this.zustand;
          return Object.keys(rest).length ? rest : null;
        },
        loadExtraState(this: Block, zustand: any) {
          this.zustand = zustand ?? {};
          umbauen(this, () => bauen(this, this.zustand));
        }
      })
    };
  }
}
