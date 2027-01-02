/** Der Text der IFC-Datei als Editor: Farben, markierte Zeilen, Verweise zum Anklicken */
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { bracketMatching, HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { EditorState, type Range, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, hoverTooltip, keymap, lineNumbers } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

import { el } from '../oberflaeche.ts';
import type { Datei } from './step.ts';
import { wortZu } from './woerter.ts';

const step = StreamLanguage.define<{ notiz: boolean }>({
  startState: () => ({ notiz: false }),
  token(s, z) {
    if (z.notiz || s.match('/*')) {
      z.notiz = !s.match(/^.*?\*\//) && (s.skipToEnd(), true);
      return 'comment';
    }
    return s.match(/^'(?:[^']|'')*'?/) ? 'string' : s.match(/^#\d+/) ? 'variableName' : s.match(/^\.[A-Z_0-9]+\./) ? 'atom' : s.match(/^-?\d[\d.]*(E[+-]?\d+)?/i) ? 'number' : s.match(/^[A-Z][A-Z0-9_-]+/) ? 'keyword' : (s.next(), null);
  }
});
const farben = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--code-wort)', fontWeight: '600' }, { tag: t.string, color: 'var(--code-text)' }, { tag: t.comment, color: 'var(--code-notiz)' }, { tag: [t.number, t.atom], color: 'var(--code-zahl)' }, { tag: t.variableName, color: 'var(--code-ruf)' }
]);

interface IMarken { jetzt: number | null; zeilen: number[]; datei: Datei }
const setzen = StateEffect.define<IMarken>();
const marken = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(alt, tr) {
    const m = tr.effects.find(x => x.is(setzen))?.value as IMarken | undefined;
    if (!m) {
      return alt.map(tr.changes);
    }
    const r: Range<Decoration>[] = [], { doc } = tr.state, ganz = (von: number, bis: number, klasse: string) => {
      for (let n = doc.lineAt(von).number, e = doc.lineAt(Math.min(bis, doc.length)).number; n <= e; n++) {
        r.push(Decoration.line({ class: klasse }).range(doc.line(n).from));
      }
    };
    for (const id of m.zeilen) {
      const z = m.datei.zeilen.get(id);
      z && ganz(z.von, z.bis, 'gemeint');
    }
    const jetzt = m.jetzt !== null && m.datei.zeilen.get(m.jetzt);
    if (jetzt) {
      ganz(jetzt.von, jetzt.bis, 'dran');
      for (const von of (m.datei.von.get(jetzt.id) ?? []).slice(0, 500)) {
        m.datei.zeilen.get(von)!.verweise.filter(v => v.ziel === jetzt.id).forEach(v => r.push(Decoration.mark({ class: 'zeigt-her' }).range(v.von, v.bis)));
      }
    }
    for (const [liste, klasse] of [[m.datei.fehler, 'falsch'], [m.datei.hinweise, 'unschoen']] as const) {
      liste.slice(0, 50).forEach(f => f.bis > f.von && f.bis <= doc.length && r.push(Decoration.mark({ class: klasse, attributes: { title: f.text } }).range(f.von, f.bis)));
    }
    return Decoration.set(r, true);
  },
  provide: f => EditorView.decorations.from(f)
});

export interface ITextbild {
  node: HTMLElement;
  text: string;
  /** hin: auch dorthin rollen */
  markieren(m: IMarken, hin: number | null): void;
  hinrollen(p: number): void;
  /** Ersetzt den Text so, dass Rückgängig ihn wiederholt */
  ersetzen(text: string): void;
  neuerText(text: string): void;
  weg(): void;
}
export function textbild(rufe: { geaendert(text: string): void; stelle(p: number): void; folgen(id: number): void; datei(): Datei | null }): ITextbild {
  const verweis = (v: EditorView, p: number) => rufe.datei()?.bei(p)?.verweise.find(x => x.von <= p && p <= x.bis && x.bis <= v.state.doc.length);
  const zusaetze = [
    lineNumbers(), history(), step, bracketMatching(), syntaxHighlighting(farben), marken, EditorView.lineWrapping, keymap.of([{ key: 'Escape', run: x => (x.contentDOM.blur(), true) }, ...historyKeymap, ...defaultKeymap]),
    EditorView.contentAttributes.of({ 'aria-label': 'Text der IFC-Datei', spellcheck: 'false', autocapitalize: 'off' }),
    hoverTooltip((v, p) => {
      const x = verweis(v, p), z = x && rufe.datei()!.zeilen.get(x.ziel);
      return z ? { pos: x.von, end: x.bis, above: true, create: () => ({ dom: el('div', 'zielzeile', el('strong', '', wortZu(z.klasse) || z.klasse), el('code', '', v.state.sliceDoc(z.von, Math.min(z.bis, z.von + 240))), el('small', '', 'Strg oder ⌘ und Klick springt dorthin')) }) } : null;
    }, { hoverTime: 250 }),
    EditorView.domEventHandlers({
      mousedown(e, v) {
        const p = e.ctrlKey || e.metaKey ? v.posAtCoords({ x: e.clientX, y: e.clientY }) : null, x = p === null ? undefined : verweis(v, p);
        if (x) {
          e.preventDefault();
          rufe.folgen(x.ziel);
        }
        return !!x;
      }
    }),
    EditorView.updateListener.of(x => {
      x.docChanged && rufe.geaendert(x.state.doc.toString());
      // Nur wenn jemand selbst klickt oder tippt. Was die Seite auswählt, steht schon fest.
      x.selectionSet && x.transactions.some(y => y.isUserEvent('select') || y.isUserEvent('input') || y.isUserEvent('delete')) && rufe.stelle(x.state.selection.main.head);
    })
  ];
  const anfang = (doc: string) => EditorState.create({ doc, extensions: zusaetze });
  const v = new EditorView({ state: anfang('') });
  /** Rollt nur den Text. Der eingebaute Weg von CodeMirror schiebt am Handy die ganze Seite mit. Die Höhen sind erst geschätzt, deshalb zweimal. */
  const rollen = (p: number, noch = 2) => requestAnimationFrame(() => {
    if (p <= v.state.doc.length) {
      const b = v.lineBlockAt(p);
      v.scrollDOM.scrollTop = b.top + b.height / 2 - v.scrollDOM.clientHeight / 2;
      noch > 0 && rollen(p, noch - 1);
    }
  });
  /** Am Handy steht der Text anfangs unter dem Bildschirmrand und wird dort nicht ausgemessen. Kommt er ins Bild, stimmt die Stelle wieder. */
  let ziel: number | null = null;
  for (const e of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    v.dom.addEventListener(e, () => (ziel = null), { passive: true, capture: true });
  }
  new IntersectionObserver(x => x.at(-1)!.isIntersecting && ziel !== null && rollen(ziel, 4)).observe(v.dom);
  return {
    node: v.dom,
    get text() {
      return v.state.doc.toString();
    },
    markieren(m, hin) {
      const z = hin === null ? undefined : m.datei.zeilen.get(hin);
      v.dispatch({ effects: setzen.of(m) });
      if (z) {
        rollen((ziel = z.von));
      }
    },
    hinrollen(p) {
      v.dispatch({ selection: { anchor: Math.min(p, v.state.doc.length) } });
      rollen(p);
      v.contentDOM.focus({ preventScroll: true });
    },
    ersetzen(text) {
      const alt = v.state.doc.toString();
      let a = 0, b = 0;
      while (a < alt.length && a < text.length && alt[a] === text[a]) {
        a++;
      }
      while (b < alt.length - a && b < text.length - a && alt[alt.length - 1 - b] === text[text.length - 1 - b]) {
        b++;
      }
      v.dispatch({ changes: { from: a, to: alt.length - b, insert: text.slice(a, text.length - b) } });
    },
    neuerText: text => v.setState(anfang(text)),
    weg: () => v.destroy()
  };
}
