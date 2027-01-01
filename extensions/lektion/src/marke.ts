import type { Cell } from '@jupyterlab/cells';
import type { CodeMirrorEditor } from '@jupyterlab/codemirror';
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';

const setzen = StateEffect.define<number | null>();
const feld = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marken, tr) {
    marken = marken.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setzen)) {
        marken = e.value && e.value <= tr.state.doc.lines
          ? Decoration.set(Decoration.line({ class: 'binf-lektion-zeile' }).range(tr.state.doc.line(e.value).from))
          : Decoration.none;
      }
    }
    return marken;
  },
  provide: f => EditorView.decorations.from(f)
});

/** Hebt eine Zeile hervor, null nimmt die Marke weg. */
export function zeileZeigen(zelle: Cell, zeile: number | null): void {
  const sicht = (zelle.editor as CodeMirrorEditor | null)?.editor;
  if (!sicht || (!zeile && !sicht.state.field(feld, false))) {
    return;
  }
  sicht.dispatch({ effects: sicht.state.field(feld, false) ? setzen.of(zeile) : StateEffect.appendConfig.of(feld) });
  if (zeile && sicht.state.field(feld, false)) {
    sicht.dispatch({ effects: setzen.of(zeile) });
  }
}

/** Die Zeile unter dem Mauszeiger, von 1 an */
export function zeileAn(zelle: Cell, x: number, y: number): number | null {
  const sicht = (zelle.editor as CodeMirrorEditor | null)?.editor;
  const stelle = sicht?.posAtCoords({ x, y });
  return stelle == null ? null : sicht!.state.doc.lineAt(stelle).number;
}
