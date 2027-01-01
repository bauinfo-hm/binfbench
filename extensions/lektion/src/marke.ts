import type { Cell } from '@jupyterlab/cells';
import type { CodeMirrorEditor } from '@jupyterlab/codemirror';
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';

/** Eine Markierung, von der es in jeder Zelle höchstens eine gibt */
function marke(klasse: string): (zelle: Cell, zeile: number | null) => void {
  const setzen = StateEffect.define<number | null>();
  const feld = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(marken, tr) {
      marken = marken.map(tr.changes);
      for (const e of tr.effects) {
        if (e.is(setzen)) {
          marken = e.value && e.value <= tr.state.doc.lines
            ? Decoration.set(Decoration.line({ class: klasse }).range(tr.state.doc.line(e.value).from))
            : Decoration.none;
        }
      }
      return marken;
    },
    provide: f => EditorView.decorations.from(f)
  });
  return (zelle, zeile) => {
    const sicht = (zelle.editor as CodeMirrorEditor | null)?.editor;
    if (!sicht || (!zeile && !sicht.state.field(feld, false))) {
      return;
    }
    sicht.dispatch({ effects: sicht.state.field(feld, false) ? setzen.of(zeile) : StateEffect.appendConfig.of(feld) });
    if (zeile && sicht.state.field(feld, false)) {
      sicht.dispatch({ effects: setzen.of(zeile) });
    }
  };
}
/** Hebt eine Zeile hervor, null nimmt die Marke weg. */
export const zeileZeigen = marke('binf-lektion-zeile');
/** Die Zeile, in der die Lehrperson gerade arbeitet */
export const vornMarkieren = marke('binf-vorn-zeile');
/** Rollt nur so weit, dass die Zeile zu sehen ist. Der eigene Cursor bleibt, wo er ist. */
export function zeileInsBild(zelle: Cell, zeile: number): void {
  const sicht = (zelle.editor as CodeMirrorEditor | null)?.editor;
  if (sicht && zeile <= sicht.state.doc.lines) {
    const { node } = sicht.domAtPos(sicht.state.doc.line(zeile).from);
    (node instanceof Element ? node : node.parentElement)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

/** Rollt eine Zeile ins Bild, mit etwas Code darum. Bei langem Code gibt es ferne Zeilen sonst gar nicht im Dokument. */
export function zeileHolen(zelle: Cell, zeile: number): void {
  const sicht = (zelle.editor as CodeMirrorEditor | null)?.editor;
  if (sicht && zeile <= sicht.state.doc.lines) {
    sicht.dispatch({ effects: EditorView.scrollIntoView(sicht.state.doc.line(zeile).from, { y: 'nearest', yMargin: 2.5 * sicht.defaultLineHeight }) });
  }
}

/** Die Zeile unter dem Mauszeiger, von 1 an */
export function zeileAn(zelle: Cell, x: number, y: number): number | null {
  const sicht = (zelle.editor as CodeMirrorEditor | null)?.editor;
  const stelle = sicht?.posAtCoords({ x, y });
  return stelle == null ? null : sicht!.state.doc.lineAt(stelle).number;
}
