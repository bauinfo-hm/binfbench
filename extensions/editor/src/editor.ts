/** Zusätze im Editor: Erklärung beim Zeigen, Parameterhilfe, Fehlerhinweise, Haltepunkte und die aktuelle Zeile. */
import { setDiagnostics } from '@codemirror/lint';
import { Extension, Prec, RangeSet, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration, EditorView, gutter, GutterMarker, hoverTooltip, keymap, showTooltip, Tooltip, ViewPlugin, ViewUpdate
} from '@codemirror/view';
import type { CodeEditor } from '@jupyterlab/codeeditor';
import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';

import type { IHinweis, IOrt, Sprachdienst } from './dienst';
import type { Dokumente } from './dokumente';
import { darstellen, hinweisText, kuerzen } from './texte';

type Modell = CodeEditor.IModel;

const RUHE = 800; // Erst nach einer kurzen Tipppause Fehler anzeigen, sonst stört halbfertiger Code.

// ---- Haltepunkte und aktuelle Zeile --------------------------------------------

const punkteVon = new WeakMap<Modell, number[]>();
const ansichten = new WeakMap<Modell, EditorView>();

export const haltepunkte = (modell: Modell): number[] => punkteVon.get(modell) ?? [];
export const ansicht = (modell: Modell) => ansichten.get(modell);

const umschalten = StateEffect.define<number>();
const zeigeZeile = StateEffect.define<{ zeile: number; fehler: boolean } | null>();
/** Meldet geänderte Haltepunkte, damit sie auch während des Debuggens gelten. */
export const beiHaltepunkt: (() => void)[] = [];

class Punkt extends GutterMarker {
  toDOM() {
    const e = document.createElement('span');
    e.className = 'binf-punkt';
    return e;
  }
}
const punkt = new Punkt();

const punkteFeld = (modell: Modell) =>
  StateField.define<RangeSet<GutterMarker>>({
    create: state =>
      RangeSet.of(
        haltepunkte(modell).filter(z => z <= state.doc.lines).map(z => punkt.range(state.doc.line(z).from)),
        true
      ),
    update(menge, tr) {
      menge = menge.map(tr.changes);
      for (const e of tr.effects) {
        if (e.is(umschalten)) {
          let da = false;
          menge.between(e.value, e.value, () => void (da = true));
          menge = menge.update(da ? { filter: von => von !== e.value } : { add: [punkt.range(e.value)] });
        }
      }
      const zeilen = new Set<number>();
      menge.between(0, tr.newDoc.length, von => void zeilen.add(tr.newDoc.lineAt(von).number));
      punkteVon.set(modell, [...zeilen]);
      return menge;
    }
  });

const aktuelleZeile = StateField.define({
  create: () => Decoration.none,
  update(menge, tr) {
    menge = menge.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(zeigeZeile)) {
        menge =
          e.value && e.value.zeile <= tr.newDoc.lines
            ? Decoration.set(
                Decoration.line({ class: e.value.fehler ? 'binf-zeile-fehler' : 'binf-zeile' })
                  .range(tr.newDoc.line(e.value.zeile).from)
              )
            : Decoration.none;
      }
    }
    return menge;
  },
  provide: f => EditorView.decorations.from(f)
});

export function markiereZeile(modell: Modell, zeile: number | null, fehler = false): void {
  ansichten.get(modell)?.dispatch({ effects: zeigeZeile.of(zeile ? { zeile, fehler } : null) });
}

function haltepunktLeiste(modell: Modell): Extension {
  const feld = punkteFeld(modell);
  return [
    feld,
    aktuelleZeile,
    Prec.highest(
      gutter({
        class: 'binf-punkte',
        renderEmptyElements: true,
        markers: view => view.state.field(feld),
        initialSpacer: () => punkt,
        domEventHandlers: {
          mousedown: (view, zeile, ereignis) => {
            if ((ereignis as MouseEvent).button !== 0) {
              return false;
            }
            view.dispatch({ effects: umschalten.of(zeile.from) });
            beiHaltepunkt.forEach(f => f());
            return true;
          }
        }
      })
    )
  ];
}

// ---- Sprachdienst im Editor -----------------------------------------------------

const zeigeHilfe = StateEffect.define<Tooltip | null>();
const hilfe = StateField.define<Tooltip | null>({
  create: () => null,
  update(wert, tr) {
    for (const e of tr.effects) {
      if (e.is(zeigeHilfe)) {
        return e.value;
      }
    }
    return wert && tr.docChanged ? { ...wert, pos: tr.changes.mapPos(wert.pos) } : wert;
  },
  provide: f => showTooltip.from(f)
});

function signatur(rendermime: IRenderMimeRegistry, antwort: any): HTMLElement {
  const s = antwort.signatures[antwort.activeSignature ?? 0];
  const dom = document.createElement('div');
  dom.className = 'binf-signatur';
  const zeile = document.createElement('code');
  const parameter = s.parameters?.[s.activeParameter ?? antwort.activeParameter ?? -1];
  // Lange Signaturen: nur die Umgebung des aktuellen Parameters zeigen
  const [von, bis] = parameter?.label ?? [0, 0];
  const links = von > 90 ? s.label.lastIndexOf(',', von - 40) + 1 : 0;
  const rechts = s.label.length - bis > 110 ? s.label.indexOf(',', bis + 60) : -1;
  zeile.append(links ? '( …' : '', s.label.slice(links, von));
  const fett = document.createElement('b');
  fett.textContent = s.label.slice(von, bis);
  zeile.append(fett, rechts > 0 ? s.label.slice(bis, rechts) + ', …' : s.label.slice(bis));
  dom.append(zeile);
  const kurz = (s.documentation?.value ?? '').split(/\n\s*\n/)[0];
  if (kurz) {
    dom.append(darstellen(rendermime, kurz));
  }
  return dom;
}

export class EditorHilfen {
  private hinweise = new Map<string, IHinweis[]>();

  constructor(private dokumente: Dokumente, private dienst: Sprachdienst, private rendermime: IRenderMimeRegistry) {
    dienst.beiNeuenPaketen = () => {
      for (const [uri, liste] of this.hinweise) {
        this.hinweise.set(uri, liste.filter(h => h.code !== 'reportAttributeAccessIssue'));
      }
    };
    dienst.beiHinweisen = (uri, liste) => {
      this.hinweise.set(uri, liste);
      const modell = this.dokumente.finden(uri)?.modell;
      const plugin = modell && this.begleiter.get(modell);
      if (plugin) {
        ansichten.get(modell)?.plugin(plugin)?.hinweiseBald();
      }
    };
  }

  private begleiter = new WeakMap<Modell, ViewPlugin<any>>();
  springen: (modell: Modell, stelle: number) => Promise<unknown> = async () => undefined;

  erweiterung(modell: Modell): Extension {
    const { dokumente, dienst, rendermime, hinweise } = this;
    const bekannt = () => !!dokumente.uri(modell);

    class Begleiter {
      private hilfeUhr = 0;
      private hinweisUhr = 0;
      private frage = 0;

      constructor(private view: EditorView) {
        ansichten.set(modell, view);
        this.hinweiseBald();
      }

      update(u: ViewUpdate): void {
        if (u.docChanged) {
          this.hinweiseBald();
        }
        const offen = !!u.state.field(hilfe, false);
        let klammer = false;
        if (u.docChanged && u.transactions.some(t => t.isUserEvent('input'))) {
          u.changes.iterChanges((_a, _b, _c, _d, neu) => void (klammer ||= /[(,]/.test(neu.toString())));
        }
        if (klammer || (offen && (u.docChanged || u.selectionSet))) {
          clearTimeout(this.hilfeUhr);
          this.hilfeUhr = window.setTimeout(() => void this.hilfeHolen(), 60);
        }
        if (offen && u.focusChanged && !u.view.hasFocus) {
          window.setTimeout(() => this.view.dispatch({ effects: zeigeHilfe.of(null) }));
        }
      }

      async hilfeHolen(): Promise<void> {
        const nummer = ++this.frage;
        const stelle = this.view.state.selection.main.head;
        const antwort = await dokumente.fragen(modell, 'signatureHelp', stelle);
        if (nummer !== this.frage) {
          return;
        }
        const tooltip: Tooltip | null = antwort?.signatures?.length
          ? { pos: stelle, above: true, create: () => ({ dom: signatur(rendermime, antwort) }) }
          : null;
        if (tooltip || this.view.state.field(hilfe)) {
          this.view.dispatch({ effects: zeigeHilfe.of(tooltip) });
        }
      }

      hinweiseBald(): void {
        clearTimeout(this.hinweisUhr);
        this.hinweisUhr = window.setTimeout(() => this.hinweiseZeigen(), RUHE);
      }

      private hinweiseZeigen(): void {
        if (dienst.laedt) {
          this.hinweiseBald();
          return;
        }
        const { doc } = this.view.state;
        const ort = ({ line, character }: IOrt) =>
          line < doc.lines ? Math.min(doc.line(line + 1).from + character, doc.line(line + 1).to) : doc.length;
        const liste = (hinweise.get(dokumente.uri(modell) ?? '') ?? [])
          .filter(h => (h.severity ?? 1) <= 2)
          .map(h => ({
            from: ort(h.range.start),
            to: ort(h.range.end),
            severity: h.severity === 2 ? ('warning' as const) : ('error' as const),
            message: hinweisText(h)
          }));
        this.view.dispatch(setDiagnostics(this.view.state, liste));
      }

      destroy(): void {
        clearTimeout(this.hilfeUhr);
        clearTimeout(this.hinweisUhr);
      }
    }
    const plugin = ViewPlugin.fromClass(Begleiter);
    this.begleiter.set(modell, plugin);

    return [
      plugin,
      hilfe,
      EditorView.contentAttributes.of({ 'aria-label': 'Python-Code' }),
      Prec.high(
        keymap.of([
          {
            key: 'Escape',
            run: view => {
              if (!view.state.field(hilfe)) {
                return false;
              }
              view.dispatch({ effects: zeigeHilfe.of(null) });
              return true;
            }
          }
        ])
      ),
      hoverTooltip(async (view, pos) => {
        if (!bekannt() || !view.state.wordAt(pos)) {
          return null;
        }
        const antwort = await dokumente.fragen(modell, 'hover', pos);
        const inhalt = antwort?.contents?.value;
        const wort = view.state.wordAt(pos);
        return inhalt && wort
          ? { pos: wort.from, end: wort.to, above: true, create: () => ({ dom: darstellen(rendermime, kuerzen(inhalt)) }) }
          : null;
      }, { hoverTime: 450 }),
      // Strg+Klick springt zur Stelle, an der ein Name entsteht. Mehrere Cursor setzt Alt+Klick.
      EditorView.clickAddsSelectionRange.of(e => e.altKey),
      EditorView.contentAttributes.of({ 'aria-label': 'Python-Code' }),
      Prec.high(
        EditorView.domEventHandlers({
          mousedown: (e, view) => {
            const pos = (e.ctrlKey || e.metaKey) && e.button === 0 ? view.posAtCoords({ x: e.clientX, y: e.clientY }) : null;
            if (pos === null || !bekannt() || !view.state.wordAt(pos)) {
              return false;
            }
            e.preventDefault();
            void this.springen(modell, pos);
            return true;
          }
        })
      ),
      (modell as any).type === 'code' ? haltepunktLeiste(modell) : []
    ];
  }
}
