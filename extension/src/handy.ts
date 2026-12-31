import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ILabShell } from '@jupyterlab/application';
import { IDocumentManager } from '@jupyterlab/docmanager';
import { IDefaultFileBrowser } from '@jupyterlab/filebrowser';
import { BoxLayout, Widget } from '@lumino/widgets';

const KLEIN = '(max-width: 700px), (max-height: 500px) and (pointer: coarse)';
/** Ab hier passen Menü und Knöpfe nicht mehr in eine Zeile. */
const SCHMAL = '(max-width: 1060px)';

const RANDLEISTE = 'binfbench-randleiste-';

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
    const schmal = matchMedia(SCHMAL);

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
    const knopf = (zeichen: string, text: string, tun: () => unknown) => {
      const b = document.createElement('button');
      const bild = document.createElement('span');
      bild.textContent = zeichen;
      bild.setAttribute('aria-hidden', 'true');
      b.append(bild, text);
      b.addEventListener('click', () => void tun());
      leiste.node.append(b);
      return b;
    };
    const zelle = (id: string) => () => {
      schliessen();
      // Nach dem Wiederöffnen mehrerer Notebooks kann JupyterLab ein anderes für aktiv halten als das sichtbare.
      const vorn = [...shell.widgets('main')].find(w => w.isVisible);
      if (vorn && vorn !== shell.currentWidget) {
        shell.activateById(vorn.id);
      }
      return commands.execute(id);
    };
    const nurNotebook = [
      knopf('▶', 'Ausführen', zelle('notebook:run-cell-and-select-next')),
      knopf('+', 'Zelle', zelle('notebook:insert-cell-below'))
    ];
    knopf('▤', 'Dateien', () => umschalten('filebrowser', () => sichtbar('filebrowser')));
    knopf('?', 'KI-Hilfe', () => umschalten('binf-ki-leiste', () => sichtbar('binf-ki-leiste')));
    knopf('x=', 'Variablen', () => umschalten('binf-werkbank', () => sichtbar('binf-werkbank')));
    leiste.hide();
    shell.add(leiste, 'bottom', { rank: 0 });

    const pruefen = () => {
      const an = commands.isEnabled('notebook:run-cell-and-select-next');
      nurNotebook.forEach(b => (b.disabled = !an));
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
      document.body.classList.toggle('binf-schmal', schmal.matches);
    };
    kennzeichnen(); // sofort, denn die Ansichten richten sich beim Start danach
    const anpassen = () => {
      kennzeichnen();
      leiste.setHidden(!klein.matches);
      // Die schmalen Randleisten machen Platz. Alles darin steht auch im Menü „Anzeigen“.
      for (const seite of ['left', 'right'] as const) {
        const da = shell.isSideTabBarVisible(seite);
        // JupyterLab merkt sich ausgeblendete Randleisten, deshalb wird vermerkt, wer sie ausgeblendet hat.
        if (klein.matches ? da : !da && localStorage.getItem(RANDLEISTE + seite)) {
          shell.toggleSideTabBarVisibility(seite);
          klein.matches ? localStorage.setItem(RANDLEISTE + seite, '1') : localStorage.removeItem(RANDLEISTE + seite);
        }
      }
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
      if (!beruehrt && klein.matches && !(shell.leftCollapsed && shell.rightCollapsed)) {
        schliessen();
      }
    });

    void shell.restored.then(() => {
      anpassen();
      klein.addEventListener('change', anpassen);
      schmal.addEventListener('change', anpassen);
    });

    // Das iPhone vergrößert die Seite sonst bei jedem Tipp in eine Zelle. Von Hand zoomen geht weiterhin.
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
      const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
      if (meta) {
        meta.content += ', maximum-scale=1';
      }
    }
  }
};
