/** Editor für eine Zelle: Farben, Einrücken, Vorschläge und Erklärungen aus Python */
import { acceptCompletion, autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, type CompletionContext } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, highlightActiveLine, hoverTooltip, keymap, lineNumbers, placeholder, tooltips } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

import { el } from '../oberflaeche.ts';
import type { Python } from './python.ts';

const farben = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword], color: 'var(--code-wort)', fontWeight: '600' }, { tag: [t.string, t.special(t.string)], color: 'var(--code-text)' },
  { tag: t.comment, color: 'var(--code-notiz)', fontStyle: 'italic' }, { tag: [t.number, t.bool, t.null], color: 'var(--code-zahl)' }, { tag: [t.function(t.variableName), t.function(t.propertyName), t.className], color: 'var(--code-ruf)' }
]);
const setzeFehler = StateEffect.define<number | null>();
/** Die Zeile, in der es nicht weiterging. Sie bleibt markiert, bis jemand den Code ändert. */
const fehlerzeile = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (alt, tr) => {
    const e = tr.effects.find(x => x.is(setzeFehler));
    if (e) {
      return e.value && e.value <= tr.state.doc.lines ? Decoration.set(Decoration.line({ class: 'fehlerzeile' }).range(tr.state.doc.line(e.value).from)) : Decoration.none;
    }
    return tr.docChanged ? Decoration.none : alt;
  },
  provide: f => EditorView.decorations.from(f)
});

export interface IEditorRufe {
  geaendert(text: string): void;
  laufen(weiter: boolean): void;
  /** Mit der Pfeiltaste über den Rand hinaus */
  nachbar(richtung: 1 | -1): boolean;
}
export interface IEditor {
  node: HTMLElement;
  text: string;
  fokus(): void;
  fehler(zeile: number | null): void;
  einfuegen(text: string): void;
  weg(): void;
}

export function editor(text: string, py: Python, r: IEditorRufe): IEditor {
  const stelle = (s: EditorState, p: number): [string, number, number] => {
    const z = s.doc.lineAt(p);
    return [s.doc.toString(), z.number, p - z.from];
  };
  const vorschlagen = async (c: CompletionContext) => {
    if (!c.explicit && !c.matchBefore(/[\w.]+$|(by_type|is_a)\(["']\w*$/)) {
      return null;
    }
    const a = await py.ergaenzen(...stelle(c.state, c.pos));
    return a?.liste.length ? { from: c.pos - a.laenge, options: a.liste, validFor: /^\w*$/ } : null;
  };
  const erklaerung = hoverTooltip(async (v, pos) => {
    const was = await py.erklaeren(...stelle(v.state, pos));
    return was ? { pos, create: () => ({ dom: el('div', 'erklaerung', was) }) } : null;
  }, { hoverTime: 500 });
  const am = (v: EditorView, richtung: 1 | -1) => {
    const { main } = v.state.selection, z = v.state.doc.lineAt(main.head);
    return main.empty && z.number === (richtung === 1 ? v.state.doc.lines : 1) && r.nachbar(richtung);
  };
  const v = new EditorView({
    state: EditorState.create({
      doc: text,
      extensions: [
        keymap.of([
          { key: 'Shift-Enter', run: () => (r.laufen(true), true) }, { key: 'Mod-Enter', run: () => (r.laufen(false), true) }, { key: 'ArrowDown', run: x => am(x, 1) }, { key: 'ArrowUp', run: x => am(x, -1) },
          { key: 'Tab', run: x => acceptCompletion(x) || indentMore(x), shift: indentLess },
          // Wer mit der Tastatur weiter will, kommt mit Escape aus dem Editor heraus, sonst rückt Tab nur ein.
          { key: 'Escape', run: x => (x.contentDOM.blur(), x.dom.closest<HTMLElement>('.zelle')?.focus(), true) }
        ]),
        new Compartment().of(lineNumbers()), history(), python(), indentUnit.of('    '), indentOnInput(), bracketMatching(), closeBrackets(), highlightActiveLine(), fehlerzeile, syntaxHighlighting(farben), placeholder('Python-Code'),
        autocompletion({ override: [vorschlagen], icons: false }), erklaerung,
        // An der Seite selbst, sonst schneidet der Rand des Fensters die Vorschläge ab.
        tooltips({ parent: document.body }), keymap.of([...completionKeymap, ...closeBracketsKeymap, ...historyKeymap, ...defaultKeymap]),
        EditorView.contentAttributes.of({ 'aria-label': 'Python-Code. Umschalt und Eingabe führt aus, Escape verlässt den Editor.' }), EditorView.lineWrapping,
        EditorView.updateListener.of(x => x.docChanged && r.geaendert(x.state.doc.toString()))
      ]
    })
  });
  return {
    node: v.dom,
    get text() {
      return v.state.doc.toString();
    },
    set text(neu) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: neu } });
    },
    fokus: () => v.focus(),
    fehler: zeile => v.dispatch({ effects: setzeFehler.of(zeile) }),
    einfuegen: neu => {
      const z = v.state.doc.lineAt(v.state.selection.main.head), leer = !z.text.trim();
      v.dispatch({ changes: leer ? { from: z.from, to: z.to, insert: neu } : { from: z.to, insert: `\n${neu}` }, selection: { anchor: (leer ? z.from : z.to + 1) + neu.length }, scrollIntoView: true });
      v.focus();
    },
    weg: () => v.destroy()
  };
}
