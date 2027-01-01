import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ILabShell } from '@jupyterlab/application';
import { PageConfig } from '@jupyterlab/coreutils';
import { IDocumentManager } from '@jupyterlab/docmanager';
import { IDefaultFileBrowser } from '@jupyterlab/filebrowser';
import { BoxLayout, Widget } from '@lumino/widgets';

import { kannAnmelden } from './konto';
import { type Symbol, symbol } from './symbole';
import { tippen } from './tippen';

const KLEIN = '(max-width: 700px), (max-height: 500px) and (pointer: coarse)';
/** Bis zu dieser Breite passen Menü und Knöpfe nicht in eine Zeile. */
const SCHMAL = { einfach: 1135, experte: 1365 };
/** So viel mehr braucht der Knopf „Neue Version laden“. */
const VERSION = 420;
/** So viel mehr braucht in der Expertenansicht der Knopf für das OneDrive. */
const ONEDRIVE = 375;
/** So viel mehr braucht der Knopf „Feedback“. */
const FEEDBACK = 105;
/** So viel mehr braucht in der einfachen Ansicht der Knopf „Live“. */
const LIVE = 80;
/** Was der große Knopf unten startet, je nachdem, was vorn liegt */
const AUSFUEHREN = ['notebook:run-cell-and-select-next', 'binfbench-sql:ausfuehren'];

/**
 * Auf kleinen Bildschirmen gehört der ganze Platz dem Notebook. Seitenleisten öffnen sich über
 * eine Leiste am unteren Rand und schließen sich wieder, sobald eine Datei gewählt ist.
 */
export const handy: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:handy',
  description: 'Bedienung auf Handys',
  autoStart: true,
  requires: [ILabShell, IDocumentManager],
  optional: [IDefaultFileBrowser],
  activate: (app: JupyterFrontEnd, shell: ILabShell, docs: IDocumentManager, dateien: IDefaultFileBrowser | null) => {
    const { commands } = app;
    const klein = matchMedia(KLEIN);

    const istAktiv = (id: string) => commands.hasCommand(id) && commands.isEnabled(id);

    const schliessen = () => {
      shell.collapseLeft();
      shell.collapseRight();
    };
    const umschalten = (id: string, offen: () => boolean) => {
      const war = offen();
      schliessen();
      if (!war) {
        shell.activateById(id);
      }
    };
    const sichtbar = (id: string) => !!document.getElementById(id)?.offsetParent;

    const leiste = new Widget();
    leiste.id = 'binf-handy-leiste';
    BoxLayout.setStretch(leiste, 0);
    const knopf = (zeichen: Symbol, text: string, tun: () => unknown) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.append(symbol(zeichen), text);
      b.addEventListener('click', () => void tun());
      leiste.node.append(b);
      return b;
    };
    const ausfuehren = knopf('ausfuehren', 'Ausführen', () => {
      schliessen();
      return commands.execute(AUSFUEHREN.find(istAktiv) ?? AUSFUEHREN[0]);
    });
    knopf('dateien', 'Dateien', () => umschalten('filebrowser', () => sichtbar('filebrowser')));
    knopf('fragen', 'Fragen', () => umschalten('binf-ki-leiste', () => sichtbar('binf-ki-leiste')));
    knopf('variablen', 'Variablen', () => umschalten('binf-werkbank', () => sichtbar('binf-werkbank')));
    if (PageConfig.getOption('binfLive')) {
      knopf('live', 'Live', () => {
        schliessen();
        return commands.execute('binfbench-lektion:live-zeigen');
      });
    }
    leiste.hide();
    shell.add(leiste, 'bottom', { rank: 0 });

    tippen(app, shell, leiste.node, klein, () => {
      shell.fit();
      window.dispatchEvent(new Event('resize'));
    });

    const pruefen = () => {
      ausfuehren.disabled = !AUSFUEHREN.some(istAktiv);
      // Auf der Startseite gibt es nichts auszuführen.
      ausfuehren.hidden = !!shell.currentWidget?.node.querySelector('.binf-start:not(.lm-mod-hidden)');
    };
    commands.commandChanged.connect(pruefen);
    shell.currentChanged.connect(() => {
      pruefen();
      if (klein.matches) {
        schliessen();
      }
    });
    docs.activateRequested.connect(() => {
      if (klein.matches) {
        schliessen();
      }
    });

    let doppelklick: boolean | null = null;
    const kennzeichnen = () => {
      document.body.classList.toggle('binf-klein', klein.matches);
      const experte = document.body.dataset.ansicht === 'experte';
      const grenze = SCHMAL[experte ? 'experte' : 'einfach'] + (experte && kannAnmelden() ? ONEDRIVE : 0) + (PageConfig.getOption('binfFeedback') ? FEEDBACK : 0) + (!experte && PageConfig.getOption('binfLive') ? LIVE : 0);
      const version = document.body.classList.contains('binf-version-da') ? VERSION : 0;
      const schmal = innerWidth <= grenze + version;
      const neu = schmal !== document.body.classList.contains('binf-schmal');
      document.body.classList.toggle('binf-schmal', schmal);
      return neu;
    };
    kennzeichnen(); // sofort, denn die Ansichten richten sich beim Start danach
    // Die schmalen Randleisten machen Platz. Alles darin steht auch im Menü „Anzeigen“ der Expertenansicht.
    const randleisten = () => {
      const experte = document.body.dataset.ansicht === 'experte';
      for (const seite of ['left', 'right'] as const) {
        if (shell.isSideTabBarVisible(seite) !== (!klein.matches && experte)) {
          shell.toggleSideTabBarVisibility(seite);
        }
      }
    };
    const anpassen = () => {
      kennzeichnen();
      leiste.setHidden(!klein.matches);
      const experte = document.body.dataset.ansicht === 'experte';
      leiste.parent?.setHidden(!klein.matches && !experte);
      randleisten();
      if (dateien) {
        // Zweimal schnell tippen ist auf dem Handy mühsam, dort öffnet ein Tipp die Datei.
        if (klein.matches && doppelklick === null) {
          doppelklick = !dateien.singleClickNavigation;
          dateien.singleClickNavigation = true;
        } else if (!klein.matches && doppelklick !== null) {
          dateien.singleClickNavigation = !doppelklick;
          doppelklick = null;
        }
      }
      if (klein.matches) {
        schliessen();
      }
      pruefen();
      // Lumino misst Kopf- und Fußzeile nur auf Zuruf neu.
      shell.fit();
      window.dispatchEvent(new Event('resize'));
    };
    // JupyterLab klappt die Dateiliste nach dem Start von selbst auf. Bis zum ersten Tipp bleibt sie hier zu.
    let beruehrt = false;
    document.addEventListener('pointerdown', () => (beruehrt = true), { capture: true, once: true });
    shell.layoutModified.connect(() => {
      if (!beruehrt && klein.matches) {
        randleisten(); // JupyterLab zeigt sie beim Wiederherstellen manchmal wieder an.
      }
      if (!beruehrt && klein.matches && !(shell.leftCollapsed && shell.rightCollapsed)) {
        schliessen();
      }
    });

    void shell.restored.then(() => {
      anpassen();
      klein.addEventListener('change', anpassen);
      window.addEventListener('resize', () => kennzeichnen() && shell.fit());
      window.addEventListener('binf-version', () => {
        kennzeichnen();
        shell.fit();
      });
      // Die Expertenansicht braucht auf schmalen Bildschirmen eine zweite Zeile für das Menü.
      new MutationObserver(() => {
        kennzeichnen();
        shell.fit();
      }).observe(document.body, { attributeFilter: ['data-ansicht'] });
    });

    // Wer auf dem Handy Code markiert, will kopieren und einfügen. Das bietet das Gerät selbst an, das lange
    // Menü von JupyterLab läge darüber. Es öffnet sich weiter über den Bereich neben und unter dem Code.
    window.addEventListener('contextmenu', e => {
      if (klein.matches && (e.target as Element).closest?.('.cm-content')) {
        e.stopImmediatePropagation();
      }
    }, true);

    // Auf iPhone und iPad gibt es kein Kontextmenü. Langes Drücken auf eine Datei öffnet es wie auf Android.
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
      let halten = 0;
      const abbrechen = () => clearTimeout(halten);
      document.addEventListener('touchstart', e => {
        abbrechen();
        const datei = (e.target as Element).closest?.('.jp-DirListing-item');
        const { clientX, clientY } = e.touches[0];
        if (datei && e.touches.length === 1) {
          halten = window.setTimeout(() => {
            document.addEventListener('touchend', ende => ende.preventDefault(), { once: true, capture: true, passive: false }); // sonst öffnet der Finger beim Loslassen die Datei
            datei.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY, button: 2 }));
          }, 500);
        }
      }, { passive: true });
      for (const art of ['touchmove', 'touchend', 'touchcancel']) {
        document.addEventListener(art, abbrechen, { passive: true });
      }
    }

    // Das iPhone vergrößert die Seite sonst bei jedem Tipp in eine Zelle. Von Hand zoomen geht weiterhin.
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
      const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
      if (meta) {
        meta.content += ', maximum-scale=1';
      }
    }
  }
};
