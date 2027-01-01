import { autocompletion } from '@codemirror/autocomplete';
import { sql, SQLite } from '@codemirror/lang-sql';
import { Compartment, Extension, Prec, StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, keymap, tooltips } from '@codemirror/view';

import { anweisungBei, teilen } from './teilen.ts';
import type { ITabelle } from './texte.ts';

const fehlerSetzen = StateEffect.define<{ from: number; to: number } | null>();

const fehlerFeld = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (alt, tr) => {
    for (const e of tr.effects) {
      if (e.is(fehlerSetzen)) {
        return e.value ? Decoration.set([Decoration.mark({ class: 'binf-sql-fehlerstelle' }).range(e.value.from, e.value.to)]) : Decoration.none;
      }
    }
    return tr.docChanged ? Decoration.none : alt;
  },
  provide: f => EditorView.decorations.from(f)
});

/** Ein Balken am Rand zeigt, welche Anweisung „Ausführen“ nimmt. */
const aktuelleAnweisung = EditorView.decorations.compute(['doc', 'selection'], ({ doc, selection }) => {
  const a = anweisungBei(teilen(doc.toString()), selection.main.head);
  if (!a) {
    return Decoration.none;
  }
  const linien = [];
  for (let n = doc.lineAt(a.von).number; n <= doc.lineAt(a.bis).number; n++) {
    linien.push(Decoration.line({ class: 'binf-sql-aktuell' }).range(doc.line(n).from));
  }
  return Decoration.set(linien);
});

export class SqlEditor {
  private sprache = new Compartment();

  /** Ohne Tasten in den Zellen einer Lektion, dort führt das Notebook aus. */
  constructor(private view: EditorView, tasten?: { ausfuehren: (weiter: boolean) => void }) {
    const taste = (key: string, weiter: boolean) => ({
      key,
      preventDefault: true,
      run: () => {
        tasten?.ausfuehren(weiter);
        return true;
      }
    });
    view.dispatch({
      effects: StateEffect.appendConfig.of([
        ...(tasten ? [Prec.highest(keymap.of([taste('Shift-Enter', true), taste('Mod-Enter', false)])), aktuelleAnweisung] : [tooltips({ parent: document.body }), EditorView.lineWrapping]),
        Prec.highest(this.sprache.of(this.fuer([]))),
        autocompletion({ icons: false }),
        fehlerFeld,
        EditorView.contentAttributes.of({ 'aria-label': 'SQL-Anweisungen' })
      ])
    });
  }

  private fuer(tabellen: ITabelle[]): Extension {
    return sql({
      dialect: SQLite,
      upperCaseKeywords: true,
      schema: Object.fromEntries(tabellen.map(t => [t.name, t.spalten.map(s => ({ label: s.name, detail: s.typ, type: 'property' }))]))
    });
  }

  schema(tabellen: ITabelle[]): void {
    this.view.dispatch({ effects: this.sprache.reconfigure(this.fuer(tabellen)) });
  }

  get text(): string {
    return this.view.state.doc.toString();
  }

  /** Markierter Text oder die Anweisung am Cursor */
  auswahl(): { sql: string; von: number; bis: number }[] {
    const { from, to } = this.view.state.selection.main;
    if (from !== to) {
      const teil = teilen(this.text.slice(from, to));
      return teil.map(a => ({ sql: a.sql, von: a.von + from, bis: a.bis + from }));
    }
    const a = anweisungBei(teilen(this.text), from);
    return a ? [a] : [];
  }

  /** Setzt den Cursor in die Anweisung hinter dieser Stelle. */
  weiter(bis: number): void {
    const naechste = teilen(this.text).find(a => a.von >= bis);
    if (naechste) {
      this.view.dispatch({ selection: { anchor: naechste.von }, scrollIntoView: true });
    }
  }

  fehler(from: number): void {
    const laenge = this.view.state.doc.length;
    const ab = Math.min(from, Math.max(0, laenge - 1));
    const wort = /^([\p{L}\p{N}_]+|.)/su.exec(this.text.slice(ab))?.[0].length ?? 1;
    if (laenge) {
      this.view.dispatch({ effects: fehlerSetzen.of({ from: ab, to: Math.min(laenge, ab + wort) }) });
    }
  }

  fehlerWeg(): void {
    this.view.dispatch({ effects: fehlerSetzen.of(null) });
  }

  ersetzen(bereich: { from: number; to: number; insert: string }): void {
    this.view.dispatch({ changes: bereich });
  }

  /** Hängt eine Anweisung hinter der an dieser Stelle an und stellt den Cursor hinein. */
  einfuegen(anweisung: string, stelle = this.view.state.selection.main.head, fokus = true): void {
    const a = teilen(this.text).find(x => x.von <= stelle && x.bis >= stelle);
    const zeile = this.view.state.doc.lineAt(a?.bis ?? stelle);
    const offen = a && !a.sql.endsWith(';') ? ';' : '';
    const davor = zeile.to ? '\n\n' : '';
    const ab = a ? zeile.to : this.view.state.doc.length;
    this.view.dispatch({
      changes: offen && a ? [{ from: a.bis, insert: offen }, { from: ab, insert: `${davor}${anweisung}\n` }] : { from: ab, insert: `${davor}${anweisung}\n` },
      selection: { anchor: ab + offen.length + davor.length },
      scrollIntoView: true
    });
    if (fokus) {
      this.view.focus();
    }
  }
}
