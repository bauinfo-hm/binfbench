/** Python zu Blöcken. Was keinen eigenen Block hat, kommt wörtlich in einen Python-Block. */
import { ausruecken, baum, fehlerstelle, kinder } from './sprache.ts';
import type { IBaustein, IHerkunft, IKopf, Knoten } from './sprache.ts';
import { herkunft, koepfe, rumpf } from './schreiben.ts';

/** Methoden, die einen eigenen Text im Block haben. Sie zeigen ihr Objekt als eigenen Block. */
export const METHODEN = new Set(['append', 'insert', 'remove', 'pop', 'sort', 'upper', 'lower', 'split', 'join', 'replace', 'strip']);
/** Längere Listen werden als Text gezeigt, sonst sprengen Datentabellen die Ansicht. */
const MAX_TEILE = 12;

const RECHNEN = new Set(['+', '-', '*', '/', '//', '%', '**']);
const VERGLEICHE = new Set(['==', '!=', '<', '>', '<=', '>=', 'in', 'not in', 'is', 'is not']);

export type Gelesen = { programm: IBaustein | undefined; einheit: string } | { fehlerZeile: number };

export function lesen(quelle: string): Gelesen {
  let wurzel = baum(quelle);
  let fehler = fehlerstelle(wurzel);
  if (fehler >= 0) {
    // Befehle von Jupyter wie %matplotlib oder !pip sind kein Python. Für den Parser werden sie zu Kommentaren.
    if (/^\s*%%/.test(quelle)) {
      return { programm: { type: 'roh', fields: { CODE: quelle } }, einheit: '    ' };
    }
    // Zahlen wie 1. und ein yield ohne Wert kennt der Parser nicht. Die Ersetzungen sind gleich lang, gelesen wird das Original.
    wurzel = baum(
      quelle
        .replace(/^([ \t]*)[%!](?=.)/gm, '$1#')
        .replace(/(?<![\w.])(\d+)\.(?![\w.])/g, '$10')
        .replace(/\byield(?=[ \t]*($|\)))/gm, 'yiel_')
    );
    const zweiter = fehlerstelle(wurzel);
    if (zweiter >= 0) {
      return { fehlerZeile: quelle.slice(0, zweiter).split('\n').length };
    }
  }
  const leser = new Leser(quelle, wurzel);
  return { programm: leser.programm(), einheit: leser.einheit };
}

class Leser {
  einheit = '    ';
  private kommentare: Knoten[] = [];
  private naechster = 0;
  private einheitFest = false;

  private quelle: string;
  private wurzel: Knoten;

  constructor(quelle: string, wurzel: Knoten) {
    this.quelle = quelle;
    this.wurzel = wurzel;
    wurzel.cursor().iterate(k => {
      if (k.name === 'Comment') {
        this.kommentare.push(k.node);
      }
    });
  }

  programm(): IBaustein | undefined {
    return this.kette(saetze(this.wurzel), 0, this.quelle.length);
  }

  // ---- Zeilen und Kommentare ---------------------------------------------------

  private text = (k: { from: number; to: number }) => this.quelle.slice(k.from, k.to);
  private zeilenanfang = (stelle: number) => this.quelle.lastIndexOf('\n', stelle - 1) + 1;
  private spalte = (stelle: number) => stelle - this.zeilenanfang(stelle);
  private beginntZeile = (stelle: number) => !this.quelle.slice(this.zeilenanfang(stelle), stelle).trim();

  private leerzeilen(stelle: number): number {
    const davor = this.quelle.slice(0, this.zeilenanfang(stelle)).split('\n').slice(0, -1);
    let n = 0;
    while (n < davor.length && !davor[davor.length - 1 - n].trim()) {
      n++;
    }
    return this.beginntZeile(stelle) ? n : 0;
  }

  /** Merkt sich die Schreibweise von `von` bis `bis` und nimmt einen Kommentar am Zeilenende mit. */
  private kopf(von: number, bis: number, mitKommentar = true): IKopf {
    while (this.kommentare[this.naechster]?.from < bis) {
      this.naechster++;
    }
    const k = this.kommentare[this.naechster];
    const dahinter = mitKommentar && k && !this.quelle.slice(bis, k.from).includes('\n') && !this.quelle.slice(bis, k.from).trim();
    if (dahinter) {
      this.naechster++;
    }
    const q = this.quelle.slice(von, dahinter ? k.to : bis);
    return { q: ausruecken(q, this.spalte(von)), n: '', k: dahinter ? this.text(k) : '', l: this.leerzeilen(von) };
  }

  private fertig(b: IBaustein, stellen: IKopf[]): IBaustein {
    koepfe(b).forEach((n, i) => (stellen[i].n = n));
    b.data = JSON.stringify({ koepfe: stellen } satisfies IHerkunft);
    return b;
  }

  /** Eigene Kommentarzeilen bis zu einer Stelle, mindestens so weit eingerückt wie der Teil, zu dem sie gehören */
  private notizen(bis: number, spalte = 0): IBaustein[] {
    const liste: IBaustein[] = [];
    for (let k = this.kommentare[this.naechster]; k && k.from < bis && this.spalte(k.from) >= spalte; k = this.kommentare[this.naechster]) {
      const text = this.text(k);
      const kopf = this.kopf(k.from, k.to);
      liste.push(
        this.fertig(
          text.startsWith('#')
            ? { type: 'kommentar', fields: { TEXT: text.replace(/^# ?/, '') } }
            : { type: 'roh', fields: { CODE: text } },
          [kopf]
        )
      );
    }
    return liste;
  }

  // ---- Anweisungen ----------------------------------------------------------------

  private kette(liste: Knoten[], spalte: number, bis: number): IBaustein | undefined {
    const alle: IBaustein[] = [];
    liste.forEach((satz, i) => {
      alle.push(...this.notizen(satz.from));
      alle.push(this.anweisung(satz, liste[i + 1]?.from ?? bis));
    });
    alle.push(...this.notizen(bis, spalte));
    alle.forEach((b, i) => alle[i + 1] && (b.next = { block: alle[i + 1] }));
    return alle[0];
  }

  private anweisung(satz: Knoten, bis: number): IBaustein {
    const teile = kinder(satz).filter(k => k.name !== 'Comment');
    const abschnitte = teile.filter(k => k.name === 'Body');
    // Kommentare mitten in einer Anweisung hätten in den Blöcken keinen Platz.
    const kommentarIn = (von: number, ende: number) => this.kommentare.some(k => k.from > von && k.from < ende);
    let anfang = satz.from;
    const gestoert = abschnitte.length
      ? abschnitte.some(a => {
          const kopfAnfang = anfang;
          anfang = a.to;
          const wort = teile.find(t => t.from >= kopfAnfang && t.name !== 'Body');
          return kommentarIn(wort?.from ?? kopfAnfang, a.from);
        })
      : kommentarIn(satz.from, satz.to);
    const b = gestoert ? null : abschnitte.length ? this.gegliedert(satz, teile) : this.einfach(satz, teile);
    if (!b) {
      // Manche Knoten nehmen den Zeilenumbruch am Ende mit.
      const ende = satz.from + this.text(satz).trimEnd().length;
      const kopf = this.kopf(satz.from, ende);
      const nurText = kopf.k ? ausruecken(this.quelle.slice(satz.from, ende), this.spalte(satz.from)) : kopf.q;
      return this.fertig({ type: 'roh', fields: { CODE: nurText } }, [kopf]);
    }
    if (!abschnitte.length) {
      return this.fertig(b, [this.kopf(satz.from, satz.to)]);
    }
    const stellen: IKopf[] = [];
    let von = satz.from;
    b.inputs ??= {};
    abschnitte.forEach((a, i) => {
      const inhalt = saetze(a);
      const neueZeile = this.beginntZeile(inhalt[0].from);
      stellen.push(this.kopf(von, a.from + 1, neueZeile));
      const spalte = neueZeile ? this.spalte(inhalt[0].from) : Infinity;
      if (neueZeile && !this.einheitFest) {
        const aussen = this.zeilenanfang(satz.from);
        this.einheit = this.quelle.slice(this.zeilenanfang(inhalt[0].from), inhalt[0].from).slice(/^[ \t]*/.exec(this.quelle.slice(aussen))![0].length) || '    ';
        this.einheitFest = true;
      }
      const danach = teile.find(t => t.from >= a.to);
      const block = this.kette(inhalt, danach ? 0 : spalte, danach?.from ?? bis);
      // Ein einzelnes pass hält nur den Platz frei. Im Block ist dafür einfach eine leere Stelle.
      const leer = block?.fields?.WAS === 'pass' && !block.next && herkunft(block).every(k => !k.k && !k.l);
      if (block && !leer) {
        b.inputs![rumpf(b, i)] = { block };
      }
      von = danach?.from ?? a.to;
    });
    return this.fertig(b, stellen);
  }

  private einfach(satz: Knoten, teile: Knoten[]): IBaustein | null {
    const mehrzeilig = (s: string) => s.includes('\n');
    switch (satz.name) {
      case 'AssignStatement':
      case 'UpdateStatement': {
        const wo = teile.map(t => /^(Assign|Update)Op$/.test(t.name)).lastIndexOf(true);
        if (wo < 1) {
          return null;
        }
        const ziel = this.quelle.slice(satz.from, teile[wo - 1].to);
        const WERT = this.reihe(teile.slice(wo + 1));
        const op = this.text(teile[wo]);
        if (mehrzeilig(ziel) || !WERT || (op !== '=' && !AENDERN.has(op))) {
          return null;
        }
        return op === '='
          ? { type: 'setze', fields: { ZIEL: ziel }, inputs: WERT }
          : { type: 'aendere', fields: { ZIEL: ziel, OP: op }, inputs: WERT };
      }
      case 'ExpressionStatement': {
        if (teile.length === 1 && teile[0].name === 'String' && mehrzeilig(this.text(teile[0]))) {
          return null;
        }
        const WERT = this.reihe(teile);
        const innen = WERT?.WERT?.block;
        return !WERT || !innen ? null : innen.type === 'aufruf' ? { ...innen, type: 'aufruf_tun' } : { type: 'werte', inputs: WERT };
      }
      case 'ReturnStatement': {
        if (teile.length === 1) {
          return { type: 'gib_zurueck', extraState: { leer: true } };
        }
        const WERT = this.reihe(teile.slice(1));
        return WERT && { type: 'gib_zurueck', inputs: WERT };
      }
      case 'BreakStatement':
      case 'ContinueStatement':
      case 'PassStatement':
        return { type: 'springe', fields: { WAS: this.text(satz) } };
      case 'ImportStatement': {
        const text = this.text(satz);
        const aus = /^from\s+(\S+)\s+import\s+([^()\\\n]+)$/.exec(text);
        if (aus) {
          return { type: 'importiere_aus', fields: { MODUL: aus[1], NAMEN: aus[2] } };
        }
        const als = /^import\s+([^\s,]+)\s+as\s+([^\s,]+)$/.exec(text);
        if (als) {
          return { type: 'importiere', extraState: { als: true }, fields: { MODUL: als[1], ALS: als[2] } };
        }
        const nur = /^import\s+([^\\\n]+)$/.exec(text);
        return nur && { type: 'importiere', fields: { MODUL: nur[1] } };
      }
    }
    return null;
  }

  private gegliedert(satz: Knoten, teile: Knoten[]): IBaustein | null {
    const woerter = teile.filter((t, i) => i === 0 || teile[i - 1].name === 'Body');
    const vorRumpf = (i: number) => {
      const wo = teile.indexOf(woerter[i]);
      return teile.slice(wo + 1, teile.findIndex((t, j) => j > wo && t.name === 'Body'));
    };
    if (satz.name === 'IfStatement') {
      const inputs: IBaustein['inputs'] = {};
      const hatElse = this.text(woerter[woerter.length - 1]) === 'else';
      const bedingungen = woerter.length - (hatElse ? 1 : 0);
      for (let i = 0; i < bedingungen; i++) {
        this.stecke(inputs, `WENN${i}`, vorRumpf(i)[0]);
      }
      return { type: 'falls', extraState: { s: bedingungen - 1, e: hatElse }, inputs };
    }
    if (satz.name === 'WhileStatement' && woerter.length === 1) {
      const inputs: IBaustein['inputs'] = {};
      this.stecke(inputs, 'WENN0', vorRumpf(0)[0]);
      return { type: 'solange', inputs };
    }
    if (satz.name === 'ForStatement' && woerter.length === 1 && this.text(woerter[0]) === 'for') {
      const kopf = vorRumpf(0);
      const wo = kopf.findIndex(t => t.name === 'in');
      const ziel = this.quelle.slice(kopf[0].from, kopf[wo - 1].to);
      const inputs = this.reihe(kopf.slice(wo + 1));
      return !inputs || ziel.includes('\n') ? null : { type: 'fuer', fields: { ZIEL: ziel }, inputs };
    }
    if (satz.name === 'FunctionDefinition' && this.text(woerter[0]) === 'def') {
      const kopf = vorRumpf(0);
      const param = kopf.find(t => t.name === 'ParamList')!;
      const typ = kopf.find(t => t.name === 'TypeDef');
      const PARAM = this.text(param).slice(1, -1).trim();
      if (PARAM.includes('\n') || kopf[0].name !== 'VariableName' || kopf[1] !== param) {
        return null;
      }
      const fields: Record<string, string> = { NAME: this.text(kopf[0]), PARAM };
      if (typ) {
        fields.ERGEBNIS = this.text(typ).replace(/^->\s*/, '');
      }
      return { type: 'funktion', fields, ...(typ && { extraState: { r: true } }) };
    }
    if (satz.name === 'ClassDefinition') {
      const [name, basis] = vorRumpf(0);
      const BASIS = basis ? this.text(basis).slice(1, -1).trim() : '';
      return BASIS.includes('\n') || (basis && basis.name !== 'ArgList')
        ? null
        : { type: 'klasse', fields: { NAME: this.text(name), BASIS } };
    }
    // Alles andere mit eingerücktem Teil: Die Kopfzeile bleibt Text, der Inhalt wird zu Blöcken.
    if (!teile.some(t => t.name === 'Body')) {
      return null;
    }
    const k: string[] = [];
    const fields: Record<string, string> = {};
    woerter.forEach((w, i) => {
      const rest = vorRumpf(i);
      k.push(this.text(w));
      if (rest.length) {
        fields[`KOPF${i}`] = this.quelle.slice(w.to, rest[rest.length - 1].to).trim();
      }
    });
    return Object.values(fields).some(f => f.includes('\n')) ? null : { type: 'gliederung', extraState: { k }, fields };
  }

  // ---- Ausdrücke ------------------------------------------------------------------

  private stecke(inputs: NonNullable<IBaustein['inputs']>, name: string, k: Knoten): void {
    const block = this.ausdruck(k);
    if (block) {
      inputs[name] = { block };
    }
  }

  /** Ein Wert oder mehrere durch Komma getrennte, die Python zu einem Tupel zusammenfasst */
  private reihe(teile: Knoten[]): NonNullable<IBaustein['inputs']> | null {
    const inputs: NonNullable<IBaustein['inputs']> = {};
    if (!teile.length) {
      return null;
    }
    if (teile.length === 1) {
      this.stecke(inputs, 'WERT', teile[0]);
      return inputs;
    }
    if (!teile.some(t => t.name === ',')) {
      return null;
    }
    const block = this.sammlung('tupel', teile);
    return block && { WERT: { block } };
  }

  private sammlung(type: string, teile: Knoten[]): IBaustein | null {
    const werte = teile.filter(t => t.name !== ',');
    if (werte.length > MAX_TEILE || werte.some(t => t.name === '*')) {
      return null;
    }
    const inputs: NonNullable<IBaustein['inputs']> = {};
    werte.forEach((t, i) => this.stecke(inputs, `W${i}`, t));
    return { type, extraState: { z: werte.length }, inputs };
  }

  /** `null` steht für eine Lücke. */
  private ausdruck(k: Knoten): IBaustein | null {
    return k.name === 'Ellipsis' ? null : (this.bekannt(k) ?? { type: 'roh_wert', fields: { CODE: ausruecken(this.text(k), this.spalte(k.from)) } });
  }

  private bekannt(k: Knoten): IBaustein | null {
    const teile = kinder(k);
    const text = this.text(k);
    const inputs: NonNullable<IBaustein['inputs']> = {};
    switch (k.name) {
      case 'VariableName':
        return { type: 'name', fields: { NAME: text } };
      case 'Number':
        return { type: 'zahl', fields: { ZAHL: text } };
      case 'Boolean':
      case 'None':
        return { type: 'wahr', fields: { WERT: text } };
      case 'String':
      case 'FormatString': {
        const t = /^([fF]?)(['"])([^]*)\2$/.exec(text);
        return !t || text.includes('\n') || /^[fF]?('''|""")/.test(text)
          ? null
          : { type: 'text', fields: { TEXT: t[3] }, extraState: { q: t[2], ...(t[1] && { f: 1 }) } };
      }
      case 'ParenthesizedExpression':
        return teile.length === 3 && !/^(Yield|Named)/.test(teile[1].name) && teile[1].name !== 'Ellipsis' ? this.bekannt(teile[1]) : null;
      case 'BinaryExpression': {
        const [a, b] = [teile[0], teile[teile.length - 1]];
        const op = teile.slice(1, -1).map(this.text).join(' ');
        if (op === 'and' || op === 'or') {
          return this.logik(k);
        }
        const type = RECHNEN.has(op) ? 'rechne' : VERGLEICHE.has(op) ? 'vergleiche' : null;
        const vergleicht = (t: Knoten) => t.name === 'BinaryExpression' && VERGLEICHE.has(kinder(t).slice(1, -1).map(this.text).join(' '));
        // a < b < c ist in Python ein einziger Vergleich und lässt sich nicht verschachteln.
        if (!type || (type === 'vergleiche' && (vergleicht(a) || vergleicht(b)))) {
          return null;
        }
        this.stecke(inputs, 'A', a);
        this.stecke(inputs, 'B', b);
        return { type, fields: { OP: op }, inputs };
      }
      case 'UnaryExpression': {
        const op = this.text(teile[0]);
        if (op !== '-') {
          return op === 'not' ? this.logik(k) : null;
        }
        if (teile[1].name === 'Number') {
          return { type: 'zahl', fields: { ZAHL: `-${this.text(teile[1])}` } };
        }
        this.stecke(inputs, 'A', teile[1]);
        return { type: 'minus', inputs };
      }
      case 'CallExpression':
        return this.aufruf(teile[0], kinder(teile[1]).slice(1, -1));
      case 'ArrayExpression':
        return this.sammlung('liste', teile.slice(1, -1));
      case 'TupleExpression':
        return this.sammlung('tupel', teile.slice(1, -1));
      case 'DictionaryExpression': {
        const paare = teile.slice(1, -1).filter(t => t.name !== ',' && t.name !== ':');
        if (paare.some(t => t.name === '**') || paare.length % 2 || paare.length > MAX_TEILE * 2) {
          return null;
        }
        paare.forEach((t, i) => this.stecke(inputs, `${i % 2 ? 'W' : 'S'}${i >> 1}`, t));
        return { type: 'woerterbuch', extraState: { z: paare.length / 2 }, inputs };
      }
      case 'MemberExpression': {
        const letzter = teile[teile.length - 1];
        if (letzter.name === 'PropertyName') {
          if (/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(text)) {
            return { type: 'name', fields: { NAME: text } };
          }
          this.stecke(inputs, 'VON', teile[0]);
          return { type: 'eigenschaft', fields: { NAME: this.text(letzter) }, inputs };
        }
        // Je nach Fassung stehen die eckigen Klammern im Knoten Subscript oder direkt hier.
        const innen = letzter.name === 'Subscript' ? kinder(letzter) : teile.slice(1);
        const TEIL = this.quelle.slice(innen[0].to, innen[innen.length - 1].from).trim();
        this.stecke(inputs, 'VON', teile[0]);
        if (innen.length === 3 && !['Slice', ':'].includes(innen[1].name)) {
          this.stecke(inputs, 'STELLE', innen[1]);
          return { type: 'element', inputs };
        }
        return TEIL.includes('\n') ? null : { type: 'ausschnitt', fields: { TEIL }, inputs };
      }
    }
    return null;
  }

  /** Der Parser liest `not a or b` als `not (a or b)`. Deshalb wird die Rangfolge hier selbst bestimmt. */
  private logik(k: Knoten): IBaustein | null {
    const folge: (string | Knoten)[] = [];
    const flach = (t: Knoten): boolean => {
      const teile = kinder(t);
      if (t.name === 'UnaryExpression' && this.text(teile[0]) === 'not') {
        folge.push('not');
        return flach(teile[1]);
      }
      if (t.name === 'BinaryExpression' && ['and', 'or'].includes(teile[1].name)) {
        const links = flach(teile[0]);
        folge.push(teile[1].name);
        return links && flach(teile[2]);
      }
      folge.push(t);
      return !['ConditionalExpression', 'LambdaExpression'].includes(t.name);
    };
    if (!flach(k)) {
      return null;
    }
    const block = (b: IBaustein | null) => (b ? { block: b } : {});
    const nicht = (): IBaustein | null => {
      const t = folge.shift()!;
      return t === 'not' ? { type: 'nicht', inputs: { A: block(nicht()) } } : this.ausdruck(t as Knoten);
    };
    const kette = (op: string, teil: () => IBaustein | null) => () => {
      let links = teil();
      while (folge[0] === op) {
        folge.shift();
        links = { type: 'verbinde', fields: { OP: op }, inputs: { A: block(links), B: block(teil()) } };
      }
      return links;
    };
    return kette('or', kette('and', nicht))();
  }

  private aufruf(ziel: Knoten, argumente: Knoten[]): IBaustein | null {
    const inputs: NonNullable<IBaustein['inputs']> = {};
    const a: string[] = [];
    for (let i = 0; i < argumente.length; i++) {
      let vor = '';
      if (['*', '**'].includes(argumente[i].name)) {
        vor = argumente[i++].name;
      } else if (argumente[i + 1]?.name === 'AssignOp' && this.text(argumente[i + 1]) === '=') {
        vor = `${this.text(argumente[i])}=`;
        i += 2;
      }
      // Etwas wie sum(x for x in y)
      if (!argumente[i] || (argumente[i + 1] && argumente[i + 1].name !== ',')) {
        return null;
      }
      this.stecke(inputs, `W${a.length}`, argumente[i]);
      a.push(vor);
      i++;
    }
    if (a.length > MAX_TEILE) {
      return null;
    }
    const name = this.text(ziel);
    const letzter = ziel.lastChild;
    const methode = ziel.name === 'MemberExpression' && letzter?.name === 'PropertyName' ? this.text(letzter) : '';
    if (/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(name) && !METHODEN.has(methode)) {
      return { type: 'aufruf', extraState: { n: name, a }, inputs };
    }
    if (!methode) {
      return null;
    }
    this.stecke(inputs, 'VON', ziel.firstChild!);
    return { type: 'aufruf', extraState: { n: methode, a, m: true }, inputs };
  }
}

const AENDERN = new Set(['+=', '-=', '*=', '/=', '//=', '%=', '**=']);

/** Die Anweisungen eines Abschnitts. Mit ; getrennte zählen einzeln. */
function saetze(abschnitt: Knoten): Knoten[] {
  return kinder(abschnitt)
    .filter(k => k.name !== 'Comment' && k.name !== ':' && k.name !== ';')
    .flatMap(k => (k.name === 'StatementGroup' ? saetze(k) : [k]));
}
