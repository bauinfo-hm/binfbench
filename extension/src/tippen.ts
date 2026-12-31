import type { ILabShell, JupyterFrontEnd } from '@jupyterlab/application';
import { EditorView } from '@codemirror/view';
import type { DockPanel, Widget } from '@lumino/widgets';
import type { MainAreaWidget } from '@jupyterlab/apputils';

import { symbol } from './symbole';

/** Zeichen, für die man auf einer Handytastatur sonst zwei- oder dreimal umschalten muss */
const ZEICHEN = ['(', ')', '=', ':', '"', '[', ']', '_', '.', ',', '#', '{', '}', "'", '+', '-', '*', '/', '<', '>'];
/** Fügt ein Zeichen ein, als wäre es getippt. So schließen sich auch hier Klammern und Anführungszeichen von selbst. */
function einfuegen(zeichen: string): void {
  const ansicht = EditorView.findFromDOM(document.activeElement as HTMLElement);
  if (!ansicht) {
    return;
  }
  const { from, to } = ansicht.state.selection.main;
  const schreiben = () => ansicht.state.update(ansicht.state.replaceSelection(zeichen), { userEvent: 'input.type', scrollIntoView: true });
  if (!ansicht.state.facet(EditorView.inputHandler).some(f => f(ansicht, from, to, zeichen, schreiben))) {
    ansicht.dispatch(schreiben());
  }
}

/**
 * Solange die Bildschirmtastatur offen ist, bleibt auf dem Handy nur wenig Platz. Kopfzeile, Reiter und
 * Knöpfe weichen dann dem Code. Über der Tastatur stehen „Ausführen“ und die Zeichen, die man in Python braucht.
 */
export function tippen({ commands }: JupyterFrontEnd, shell: ILabShell, leiste: HTMLElement, klein: MediaQueryList, anpassen: () => void): void {
  const zeile = document.createElement('div');
  zeile.id = 'binf-tasten';
  zeile.setAttribute('role', 'toolbar');
  zeile.setAttribute('aria-label', 'Sonderzeichen');
  const taste = (inhalt: Node | string, name: string, tun: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.append(inhalt);
    b.setAttribute('aria-label', name);
    b.addEventListener('click', tun);
    return b;
  };
  const tab: KeyboardEventInit = { key: 'Tab', keyCode: 9, bubbles: true, cancelable: true }; // JupyterLab erkennt Tasten am Code
  zeile.append(
    taste(symbol('einruecken'), 'Einrücken oder vervollständigen', () => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', tab))),
    taste(symbol('zurueck'), 'Rückgängig', () => {
      // Notebooks und Dateien merken sich Änderungen über JupyterLab, SQL-Dateien im Editor selbst.
      if (commands.isEnabled('editmenu:undo')) {
        void commands.execute('editmenu:undo');
      } else {
        document.activeElement?.dispatchEvent(new InputEvent('beforeinput', { inputType: 'historyUndo', bubbles: true, cancelable: true }));
      }
    })
  );
  for (const zeichen of ZEICHEN) {
    zeile.append(taste(zeichen, zeichen, () => einfuegen(zeichen)));
  }
  const fertig = taste('Fertig', 'Tastatur schließen', () => (document.activeElement as HTMLElement | null)?.blur());
  fertig.id = 'binf-tippen-fertig';
  leiste.append(zeile, fertig);
  // Der Tipp auf eine Taste darf der Zelle den Fokus nicht nehmen, sonst klappt die Tastatur zu.
  for (const teil of [zeile, fertig]) {
    teil.addEventListener('mousedown', e => e.preventDefault());
  }

  let an = false;
  const gewichen: Widget[] = []; // was beim Tippen verschwindet und danach wiederkommt
  const setzen = (neu: boolean) => {
    if (neu === an) {
      return;
    }
    an = neu;
    document.body.classList.toggle('binf-tippt', an);
    [...shell.widgets('top')][0]?.parent?.setHidden(an);
    if (an) {
      for (const w of shell.widgets('main')) {
        const { contentHeader, toolbar } = w as MainAreaWidget;
        for (const teil of [contentHeader, toolbar, ...((w.parent as DockPanel | null)?.tabBars?.() ?? [])]) {
          if (teil && !teil.isHidden) {
            teil.hide();
            gewichen.push(teil);
          }
        }
      }
    } else {
      gewichen.splice(0).forEach(teil => teil.isDisposed || teil.show());
    }
    anpassen();
    setTimeout(() => {
      // Die Zelle ist mit dem Platz gewandert. Die Schreibmarke soll sichtbar bleiben.
      const marke = document.activeElement?.closest('.cm-editor')?.querySelector('.cm-activeLine');
      if (an) {
        marke?.scrollIntoView({ block: 'nearest' });
      }
    }, 300);
  };

  const schreibt = () => klein.matches && matchMedia('(pointer: coarse)').matches &&
    !!document.activeElement?.closest('#jp-main-dock-panel .cm-content[contenteditable="true"]');
  let warten = 0;
  const pruefen = () => {
    clearTimeout(warten);
    // Beim Wechsel zwischen zwei Zellen ist kurz nichts im Fokus.
    warten = window.setTimeout(() => setzen(schreibt()), 120);
  };
  document.addEventListener('focusin', pruefen);
  document.addEventListener('focusout', pruefen);
  klein.addEventListener('change', pruefen);

  // Safari legt die Tastatur über die Seite, statt sie zu verkleinern. Die Leiste läge sonst dahinter.
  const sicht = window.visualViewport;
  const haupt = shell.node;
  sicht?.addEventListener('resize', () => {
    const verdeckt = klein.matches && sicht.scale < 1.05 ? innerHeight - sicht.height : 0;
    const hoehe = verdeckt > 100 ? `${sicht.height}px` : '';
    if (haupt.style.maxHeight !== hoehe) {
      haupt.style.maxHeight = hoehe;
      if (hoehe) {
        window.scrollTo(0, 0);
      }
      anpassen();
    }
  });
}
