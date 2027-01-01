/** Die Block-Ansicht einer Codezelle. Der Python-Text der Zelle bleibt immer das Original. */
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import type { CodeCell } from '@jupyterlab/cells';
import type { CodeMirrorEditor } from '@jupyterlab/codemirror';
import { NotebookActions, type NotebookPanel } from '@jupyterlab/notebook';
import { Widget, type PanelLayout } from '@lumino/widgets';
import * as Blockly from 'blockly/core';
import * as Deutsch from 'blockly/msg/de';

import { anmelden } from './bausteine.ts';
import { funktionen, LEISTE, variablen } from './leiste.ts';
import { lesen } from './lesen.ts';
import { namen } from './namen.ts';
import { schreiben, type IZeilen } from './schreiben.ts';
import { baum, fehlerstelle, type IBaustein } from './sprache.ts';

export type Modus = 'bloecke' | 'beides' | 'python';
export const MERKMAL = 'binf_bloecke';
interface IMerkmal {
  modus: Modus;
  /** Blöcke, die noch nicht am Programm hängen, samt Position */
  lose?: IBaustein[];
}

const LOSE = 'binf-lose';
const MODI: [Modus, string][] = [['bloecke', 'Nur Blöcke'], ['beides', 'Beides'], ['python', 'Nur Python']];

Blockly.setLocale(Deutsch as unknown as Record<string, string>);
anmelden();

// Blöcke dürfen auch dann einrasten, wenn man nicht genau trifft.
Blockly.config.snapRadius = 40;
Blockly.config.connectingSnapRadius = 60;

const DESIGN = Blockly.Theme.defineTheme('binf', {
  name: 'binf',
  base: Blockly.Themes.Zelos,
  startHats: true,
  fontStyle: { family: "'Untitled Sans', Arial, Helvetica, sans-serif", weight: '600', size: 11 }
});

// ---- Verbundene Zeilen im Python-Editor hervorheben ------------------------------------

const zeigeZeilen = StateEffect.define<{ von: number; bis: number } | null>();
const zeilenFeld = StateField.define({
  create: () => Decoration.none,
  update(menge, tr) {
    menge = tr.docChanged ? Decoration.none : menge;
    for (const e of tr.effects) {
      if (e.is(zeigeZeilen)) {
        const { von, bis } = e.value ?? { von: 1, bis: 0 };
        menge = Decoration.set(
          Array.from({ length: Math.max(0, Math.min(bis, tr.newDoc.lines) - von + 1) }, (_, i) =>
            Decoration.line({ class: 'binf-block-zeile' }).range(tr.newDoc.line(von + i).from)
          )
        );
      }
    }
    return menge;
  },
  provide: f => EditorView.decorations.from(f)
});

/** Die markierte Zeile: wo der Debugger hält (binf-zeile…) oder wo in der Live-Runde vorn gearbeitet wird (binf-vorn-zeile) */
function markierteZeile(view: EditorView, klasse: RegExp): number {
  let zeile = 0;
  for (const quelle of view.state.facet(EditorView.decorations)) {
    if (typeof quelle !== 'function') {
      quelle.between(0, view.state.doc.length, (von, _bis, d) => {
        if (klasse.test(d.spec.class ?? '')) {
          zeile = view.state.doc.lineAt(von).number;
        }
      });
    }
  }
  return zeile;
}

const el = <K extends keyof HTMLElementTagNameMap>(art: K, klasse = '', text = '') => {
  const e = document.createElement(art);
  e.className = klasse;
  e.textContent = text;
  return e;
};

/** Zellen, deren Editor die Erweiterung schon hat */
const verbunden = new WeakMap<EditorView, { ansicht: BlockAnsicht | null }>();

export class BlockAnsicht extends Widget {
  private flaeche = el('div', 'binf-bl-flaeche');
  private meldung = el('p', 'binf-bl-meldung');
  private arbeit!: Blockly.WorkspaceSvg;
  private start: Blockly.Block | undefined;
  private zeilen: IZeilen[] = [];
  private einheit = '    ';
  /** Stand der Zelle, den die Blöcke zeigen */
  private stand: string | null = null;
  private gesperrt = false;
  private uhr = 0;
  private modus: Modus = 'beides';
  private aktiv = false;
  private groesse: ResizeObserver;

  constructor(private zelle: CodeCell, private panel: NotebookPanel) {
    super();
    this.addClass('binf-bl');
    // Sonst löst Entf oder X in den Blöcken Befehle des Notebooks aus und löscht zum Beispiel die Zelle.
    this.node.dataset.lmSuppressShortcuts = 'true';
    this.meldung.setAttribute('role', 'status');
    this.node.append(this.kopf(), this.flaeche, this.meldung);
    this.node.addEventListener('keydown', e => {
      // Safari tippt dort weiter, wo zuletzt der Cursor stand, also mitten in den Code, obwohl ein Block den Fokus hat.
      const auswahl = getSelection();
      if (this.editor?.contentDOM.contains(auswahl?.anchorNode ?? null)) {
        auswahl!.removeAllRanges();
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        this.ausfuehren();
      }
    }, true);
    // Sonst zieht das Notebook bei jeder Taste den Fokus auf die Zelle.
    this.node.addEventListener('keydown', e => e.stopPropagation());
    this.node.addEventListener('pointerdown', () => {
      const { content } = this.panel;
      content.mode = 'command';
      content.activeCellIndex = content.widgets.indexOf(this.zelle);
    }, true);
    document.addEventListener('pointerdown', this.wechsel, true);
    this.groesse = new ResizeObserver(() => this.arbeit && Blockly.svgResize(this.arbeit));
    this.groesse.observe(this.flaeche);
  }

  /** Merkt sich, ob gerade in den Blöcken gearbeitet wird. Blockly legt seine Eingabefelder außerhalb der Zelle ab. */
  private wechsel = (e: Event): void => {
    const ziel = e.target as Element;
    this.aktiv = this.node.contains(ziel) || (this.aktiv && !!ziel.closest?.('.blocklyWidgetDiv, .blocklyDropDownDiv'));
    this.node.classList.toggle('binf-bl-aktiv', this.aktiv);
  };

  /** Späte Vorschläge holen den Cursor in den Editor zurück. Dann ginge die nächste Taste in den Code statt in den Block. */
  private behalteFokus = (e: FocusEvent): void => {
    if (this.aktiv && e.relatedTarget instanceof Element && e.relatedTarget.isConnected) {
      (e.relatedTarget as HTMLElement).focus();
    }
  };

  private kopf(): HTMLElement {
    const kopf = el('div', 'binf-bl-kopf');
    const wahl = el('div', 'binf-bl-wahl');
    wahl.setAttribute('role', 'group');
    wahl.setAttribute('aria-label', 'Ansicht');
    for (const [modus, text] of MODI) {
      const k = el('button', '', text);
      k.dataset.modus = modus;
      k.addEventListener('click', () => this.zeigen(modus));
      wahl.append(k);
    }
    const knopf = (text: string, zeichen: string, hilfe: string, tun: () => void) => {
      const k = el('button');
      // Die Form liegt in extension/src/symbole.ts.
      k.innerHTML = `<svg class="binf-symbol" viewBox="0 0 24 24" aria-hidden="true"><use href="#binf-symbol-${zeichen}"/></svg><span>${text}</span>`;
      k.title = hilfe;
      k.addEventListener('click', tun);
      return k;
    };
    kopf.append(
      wahl,
      knopf('Rückgängig', 'zurueck', 'Letzten Schritt in den Blöcken zurücknehmen (Strg+Z)', () => this.arbeit.undo(false)),
      knopf('Löschen', 'loeschen', 'Markierten Block löschen (Entf). Du kannst Blöcke auch zurück in die Leiste ziehen.', () => this.loeschen())
    );
    return kopf;
  }

  // ---- Einhängen --------------------------------------------------------------------------

  private get merkmal(): IMerkmal | undefined {
    return this.zelle.model.getMetadata(MERKMAL);
  }

  static finden(zelle: CodeCell): BlockAnsicht | undefined {
    return [...(zelle.inputArea?.layout ?? [])].find((w): w is BlockAnsicht => w instanceof BlockAnsicht);
  }

  zeigen(modus: Modus): void {
    if (modus === 'python') {
      this.schliessen();
      return;
    }
    this.modus = modus;
    if (!this.parent) {
      (this.zelle.inputArea!.layout as PanelLayout).insertWidget(1, this);
    }
    this.zelle.inputArea!.node.dataset.bloecke = modus;
    for (const k of this.node.querySelectorAll<HTMLElement>('[data-modus]')) {
      k.setAttribute('aria-pressed', String(k.dataset.modus === modus));
    }
    if (this.merkmal?.modus !== modus) {
      this.zelle.model.setMetadata(MERKMAL, { ...this.merkmal, modus });
    }
    this.anpassen();
    if (modus === 'beides') {
      this.editor?.requestMeasure();
    }
  }

  private schliessen(): void {
    this.uebernehmen();
    const lose = this.merkmal?.lose;
    if (lose?.length) {
      this.zelle.model.setMetadata(MERKMAL, { modus: 'python', lose });
    } else {
      this.zelle.model.deleteMetadata(MERKMAL);
    }
    delete this.zelle.inputArea!.node.dataset.bloecke;
    const editor = this.editor;
    this.dispose();
    editor?.requestMeasure();
    editor?.focus();
  }

  private get editor(): EditorView | undefined {
    return (this.zelle.editor as CodeMirrorEditor | null)?.editor;
  }

  protected onAfterAttach(): void {
    if (this.arbeit) {
      this.anpassen();
      return;
    }
    this.arbeit = Blockly.inject(this.flaeche, {
      toolbox: LEISTE as Blockly.utils.toolbox.ToolboxDefinition,
      renderer: 'zelos',
      theme: DESIGN,
      sounds: false,
      media: './',
      trashcan: false,
      // Sonst legt die Taste D oder Einfügen einen zweiten Start an, der sich nicht löschen lässt.
      maxInstances: { start: 1 },
      // Mit dem Mausrad soll man weiter durch das Notebook scrollen.
      move: { wheel: false, drag: true, scrollbars: true },
      zoom: { wheel: false, controls: false, pinch: true, startScale: matchMedia('(pointer: coarse)').matches ? 0.85 : 0.8, minScale: 0.4, maxScale: 1.5 }
    });
    const quellen = () =>
      this.panel.content.widgets.filter(z => z.model.type === 'code').map(z => z.model.sharedModel.getSource());
    this.arbeit.registerToolboxCategoryCallback('VARIABLEN', () => variablen(namen(quellen())) as any);
    this.arbeit.registerToolboxCategoryCallback('FUNKTIONEN', () => funktionen(namen(quellen())) as any);
    this.arbeit.addChangeListener(e => this.ereignis(e));
    this.verbinden();
    this.laden(this.merkmal?.lose ?? []);
    this.zelle.model.sharedModel.changed.connect(this.textGeaendert, this);
  }

  private verbinden(): void {
    const editor = this.editor;
    if (!editor) {
      return;
    }
    let eintrag = verbunden.get(editor);
    if (!eintrag) {
      const neu: { ansicht: BlockAnsicht | null } = { ansicht: null };
      (this.zelle.editor as CodeMirrorEditor).injectExtension([
        zeilenFeld,
        EditorView.updateListener.of(u => {
          if (u.selectionSet || u.focusChanged || u.transactions.some(t => t.effects.length)) {
            neu.ansicht?.zeileZeigen(u.view);
          }
        })
      ]);
      verbunden.set(editor, (eintrag = neu));
    }
    eintrag.ansicht = this;
    editor.contentDOM.addEventListener('focus', this.behalteFokus);
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    clearTimeout(this.uhr);
    document.removeEventListener('pointerdown', this.wechsel, true);
    this.editor?.contentDOM.removeEventListener('focus', this.behalteFokus);
    this.groesse.disconnect();
    this.zelle.model?.sharedModel.changed.disconnect(this.textGeaendert, this);
    const editor = this.editor;
    const eintrag = editor && verbunden.get(editor);
    if (eintrag) {
      eintrag.ansicht = null;
      editor.dispatch({ effects: zeigeZeilen.of(null) });
    }
    this.arbeit?.dispose();
    super.dispose();
  }

  // ---- Python zu Blöcken ---------------------------------------------------------------------

  private textGeaendert(): void {
    if (this.quelle === this.stand) {
      return;
    }
    clearTimeout(this.uhr);
    this.uhr = window.setTimeout(() => this.laden(), 300);
  }

  private get quelle(): string {
    return this.zelle.model.sharedModel.getSource();
  }

  private laden(lose = this.loseBloecke()): void {
    const quelle = this.quelle;
    const gelesen = lesen(quelle);
    this.gesperrt = 'fehlerZeile' in gelesen;
    this.flaeche.classList.toggle('binf-bl-pause', this.gesperrt);
    this.flaeche.inert = this.gesperrt;
    if ('fehlerZeile' in gelesen) {
      this.melden(
        `Im Python-Code ist noch ein Schreibfehler, ungefähr in Zeile ${gelesen.fehlerZeile}. Die Blöcke warten, bis er behoben ist.`, true
      );
      if (this.start) {
        return;
      }
    }
    this.stand = quelle;
    const programm = 'programm' in gelesen ? gelesen.programm : undefined;
    if ('einheit' in gelesen) {
      this.einheit = gelesen.einheit;
    }
    const { scrollX, scrollY } = this.arbeit;
    const erstesMal = !this.start;
    Blockly.Events.disable();
    try {
      this.arbeit.clear();
      this.start = undefined;
      const laden = (b: IBaustein) => Blockly.serialization.blocks.append(b as Blockly.serialization.blocks.State, this.arbeit);
      const start = (block?: IBaustein) => {
        this.start?.dispose(false);
        this.start = laden({ type: 'start', x: 20, y: 20, ...(block && { next: { block } }) } as IBaustein);
      };
      start(programm);
      // Sicherung: Ergeben die Blöcke nicht dasselbe Programm, bleibt der Code am Stück. So geht nie etwas verloren.
      if (programm && schreiben(this.kette(), this.einheit).quelle !== schreiben(programm, this.einheit).quelle) {
        console.error('Blöcke und Python-Code passen nicht zusammen', programm);
        start({ type: 'roh', fields: { CODE: quelle } });
      }
      lose.forEach(laden);
      this.loseMarkieren();
    } finally {
      Blockly.Events.enable();
    }
    this.arbeit.clearUndo();
    this.zeilen = schreiben(this.kette(), this.einheit).zeilen;
    this.anpassen();
    if (erstesMal) {
      this.arbeit.scroll(0, 0);
    } else {
      this.arbeit.scroll(scrollX, scrollY);
    }
    if (!this.gesperrt) {
      this.lage();
    }
    if (this.editor) {
      this.zeileZeigen(this.editor); // die Blöcke sind neu, die Markierung fehlt ihnen noch
    }
  }

  // ---- Blöcke zu Python ------------------------------------------------------------------------

  private ereignis(e: Blockly.Events.Abstract): void {
    if (e.type === Blockly.Events.SELECTED) {
      this.blockZeigen((e as Blockly.Events.Selected).newElementId ?? null);
    }
    if (e.type === Blockly.Events.BLOCK_DELETE) {
      // Ohne den gelöschten Block läge der Fokus auf der Zelle, und die nächste Taste wäre ein Befehl für das Notebook.
      setTimeout(() => {
        if (!this.isDisposed && !this.node.contains(document.activeElement)) {
          Blockly.getFocusManager().focusTree(this.arbeit);
        }
      });
    }
    if (e.isUiEvent || this.gesperrt || !this.start) {
      return;
    }
    clearTimeout(this.uhr);
    this.uhr = window.setTimeout(() => this.uebernehmen(), 30);
  }

  private speichern = (b: Blockly.Block, ort = false) =>
    Blockly.serialization.blocks.save(b, { addCoordinates: ort }) as unknown as IBaustein;

  private kette(): IBaustein | undefined {
    return this.speichern(this.start!).next?.block;
  }

  private loseBloecke(): IBaustein[] {
    return this.arbeit.getTopBlocks(true).filter(b => b !== this.start).map(b => this.speichern(b, true));
  }

  private uebernehmen(): void {
    clearTimeout(this.uhr);
    if (this.gesperrt || !this.start || this.isDisposed) {
      return;
    }
    if (this.quelle !== this.stand) {
      // Der Text wurde zuletzt geändert, also gilt er.
      this.laden();
      return;
    }
    if (this.arbeit.isDragging()) {
      this.uhr = window.setTimeout(() => this.uebernehmen(), 100);
      return;
    }
    this.loseMarkieren();
    const { quelle, zeilen } = schreiben(this.kette(), this.einheit);
    this.zeilen = zeilen;
    // Umbauen von Leerraum am Ende allein ist keine Änderung.
    if (quelle.trimEnd() !== this.stand.trimEnd()) {
      this.stand = quelle;
      ersetzen(this.zelle, quelle);
    }
    const lose = this.loseBloecke();
    if (JSON.stringify(lose) !== JSON.stringify(this.merkmal?.lose ?? [])) {
      this.zelle.model.setMetadata(MERKMAL, { modus: this.modus, ...(lose.length && { lose }) });
    }
    this.anpassen();
    this.lage();
    this.blockZeigen(Blockly.getSelected()?.id ?? null);
  }

  /** Blöcke, die nicht am Start hängen, laufen nicht mit und sehen auch so aus. */
  private loseMarkieren(): void {
    const an = Blockly.Events.isEnabled();
    if (an) {
      Blockly.Events.disable();
    }
    for (const b of this.arbeit.getAllBlocks(false)) {
      b.setDisabledReason(!b.getParent() && b !== this.start, LOSE);
    }
    if (an) {
      Blockly.Events.enable();
    }
  }

  // ---- Anzeige ------------------------------------------------------------------------------------

  private melden(text: string, warnung = false): void {
    this.meldung.textContent = text;
    this.meldung.classList.toggle('binf-bl-warnung', warnung);
  }

  private lage(): void {
    const imProgramm = this.start!.getDescendants(false);
    const luecken = imProgramm.flatMap(b => b.inputList).filter(
      e => e.type === Blockly.inputs.inputTypes.VALUE && !e.connection!.targetBlock()
    ).length;
    const fehler = fehlerstelle(baum(this.stand ?? ''));
    const lose = this.arbeit.getTopBlocks(false).length - 1;
    if (luecken) {
      this.melden(`Noch ${luecken === 1 ? 'eine Lücke' : `${luecken} Lücken`} zu füllen. Im Python-Code stehen dort drei Punkte.`, true);
    } else if (fehler >= 0 && 'fehlerZeile' in lesen(this.stand ?? '')) {
      this.melden(`Zeile ${this.stand!.slice(0, fehler).split('\n').length} ist noch kein gültiges Python.`, true);
    } else if (lose) {
      this.melden(`${lose === 1 ? 'Ein Block hängt' : `${lose} Blöcke hängen`} noch nicht am Programm und ${lose === 1 ? 'läuft' : 'laufen'} deshalb nicht mit.`);
    } else if (imProgramm.length === 1) {
      this.melden('Zieh Blöcke aus der Leiste unter „Start“. Der Python-Code schreibt sich dabei mit.');
    } else {
      this.melden('Klick auf einen Block, um seine Zeile im Python-Code zu sehen.');
    }
  }

  private anpassen(): void {
    if (!this.arbeit || !this.isAttached) {
      return;
    }
    const unten = this.arbeit.getBlocksBoundingBox().bottom * this.arbeit.scale + 60;
    const hoehe = Math.round(Math.max(this.flaeche.clientWidth < 480 ? 420 : 380, Math.min(unten, window.innerHeight * 0.7)));
    if (!this.arbeit.isDragging() && Math.abs(hoehe - this.flaeche.clientHeight) > 8) {
      this.flaeche.style.height = `${hoehe}px`;
    }
    Blockly.svgResize(this.arbeit);
  }

  /** Markiert im Python-Code die Zeilen des Blocks. */
  private blockZeigen(id: string | null): void {
    let block = id ? this.arbeit.getBlockById(id) : null;
    while (block?.outputConnection) {
      block = block.getParent();
    }
    const orte = block ? this.zeilen.filter(z => z.id === block!.id) : [];
    const editor = this.editor;
    if (!editor || this.quelle !== this.stand) {
      return;
    }
    const bereich = orte.length ? { von: orte[0].von, bis: orte[0].bis } : null;
    editor.dispatch({ effects: zeigeZeilen.of(bereich) });
  }

  /** Markiert den Block zur Zeile, in der der Debugger hält, der Cursor steht oder vorn gerade gearbeitet wird. */
  private zeileZeigen(view: EditorView): void {
    const cursor = view.hasFocus && !markierteZeile(view, /^binf-zeile/) ? view.state.doc.lineAt(view.state.selection.main.head).number : 0;
    const halt = cursor ? 0 : markierteZeile(view, /^binf-zeile/) || markierteZeile(view, /^binf-vorn-zeile/);
    const zeile = cursor || halt;
    const id = zeile && this.quelle === this.stand ? this.zeilen.find(z => z.von <= zeile && zeile <= z.bis)?.id : null;
    this.arbeit?.highlightBlock(id ?? null);
    const block = halt && id ? this.arbeit.getBlockById(id) : null;
    if (block) {
      const { top, bottom } = block.getBoundingRectangle();
      const sicht = this.arbeit.getMetricsManager().getViewMetrics(true);
      if (top < sicht.top || Math.min(bottom, top + 60) > sicht.top + sicht.height) {
        this.arbeit.centerOnBlock(block.id, true);
      }
    }
  }

  private loeschen(): void {
    const block = Blockly.getSelected();
    if (block instanceof Blockly.BlockSvg && block.workspace === this.arbeit && block.isDeletable()) {
      Blockly.Events.setGroup(true);
      block.dispose(true, true);
      Blockly.Events.setGroup(false);
    } else {
      this.melden('Klick zuerst auf den Block, den du löschen willst.');
    }
  }

  private ausfuehren(): void {
    Blockly.WidgetDiv.hideIfOwnerIsInWorkspace(this.arbeit);
    this.uebernehmen();
    const { content, sessionContext } = this.panel;
    content.activeCellIndex = content.widgets.indexOf(this.zelle);
    void NotebookActions.runCells(content, [this.zelle], sessionContext);
  }
}

/** Ändert nur den Teil, der sich unterscheidet. Cursor und Haltepunkte bleiben so an ihrem Platz. */
function ersetzen(zelle: CodeCell, neu: string): void {
  const text = zelle.model.sharedModel;
  const alt = text.getSource();
  let von = 0;
  while (von < alt.length && von < neu.length && alt[von] === neu[von]) {
    von++;
  }
  let hinten = 0;
  while (hinten < alt.length - von && hinten < neu.length - von && alt.at(-1 - hinten) === neu.at(-1 - hinten)) {
    hinten++;
  }
  text.updateSource(von, alt.length - hinten, neu.slice(von, neu.length - hinten));
}
