import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ICommandPalette, IThemeManager } from '@jupyterlab/apputils';
import { Widget } from '@lumino/widgets';

import { symbol } from './symbole';

/** Dieselbe Ablage benutzt seite/design.js für Startseite, Ladebild und Linkgenerator. */
const ABLAGE = 'binfbench-design';
const HELL = 'JupyterLab Light';
const DUNKEL = 'JupyterLab Dark';

/**
 * Hell und dunkel mit einem Klick, in beiden Ansichten. Wer nie umschaltet, bekommt das Design seines Geräts.
 * Umgeschaltet wird das Design von JupyterLab. Die Farben dazu stehen oben in style/index.css.
 */
export const design: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:design',
  description: 'Umschalter für das helle und das dunkle Design',
  autoStart: true,
  requires: [IThemeManager],
  optional: [ICommandPalette],
  activate: (app: JupyterFrontEnd, designs: IThemeManager, palette: ICommandPalette | null) => {
    const geraet = matchMedia('(prefers-color-scheme: dark)');
    const gewaehlt = () => localStorage.getItem(ABLAGE);
    const istDunkel = () => !!designs.theme && !designs.isLight(designs.theme);

    const widget = new Widget();
    widget.id = 'binf-design';
    const knopf = document.createElement('button');
    knopf.type = 'button';
    const wort = document.createElement('span');
    widget.node.append(knopf);
    app.shell.add(widget, 'top', { rank: 1000.5 });

    const zeigen = () => {
      const dunkel = istDunkel();
      wort.textContent = dunkel ? 'Hell' : 'Dunkel';
      knopf.replaceChildren(symbol(dunkel ? 'sonne' : 'mond'), wort);
      knopf.title = dunkel ? 'Zum hellen Design wechseln' : 'Zum dunklen Design wechseln';
      knopf.setAttribute('aria-label', `Design: ${wort.textContent}`); // enthält das sichtbare Wort
      document.documentElement.dataset.design = dunkel ? 'dunkel' : 'hell';
    };

    /** Bleibt bei einem Design, das jemand in den Einstellungen gewählt hat, wenn die Helligkeit schon stimmt. */
    const setzen = async (dunkel: boolean) => {
      if (istDunkel() !== dunkel) {
        await designs.setTheme(dunkel ? DUNKEL : HELL);
      }
    };
    let bereit = false;
    designs.themeChanged.connect(() => {
      zeigen();
      // Auch eine Wahl unter „Einstellungen“ gilt für die Startseite mit.
      if (bereit && istDunkel() !== (gewaehlt() ? gewaehlt() === 'dunkel' : geraet.matches)) {
        localStorage.setItem(ABLAGE, istDunkel() ? 'dunkel' : 'hell');
      }
    });
    const anfang = async () => {
      if (!designs.theme) {
        await new Promise<void>(weiter => {
          const da = () => {
            designs.themeChanged.disconnect(da);
            weiter();
          };
          designs.themeChanged.connect(da);
        });
      }
      const dunkel = gewaehlt() ? gewaehlt() === 'dunkel' : geraet.matches;
      if (istDunkel() !== dunkel) {
        // Das Ladebild verträgt keine zwei Wechsel kurz nacheinander. Bis es weg ist, bleibt die Seite leer.
        document.documentElement.dataset.design = dunkel ? 'dunkel' : 'hell';
        document.documentElement.classList.add('binf-design-wechsel');
        await new Promise(weiter => setTimeout(weiter, 300));
        await setzen(dunkel).finally(() => document.documentElement.classList.remove('binf-design-wechsel'));
      }
      bereit = true;
      zeigen();
    };
    const umschalten = async () => {
      const dunkel = !istDunkel();
      localStorage.setItem(ABLAGE, dunkel ? 'dunkel' : 'hell');
      await setzen(dunkel);
    };
    knopf.addEventListener('click', () => void umschalten());
    geraet.addEventListener('change', () => void (gewaehlt() || setzen(geraet.matches)));
    app.commands.addCommand('binfbench:design', {
      label: () => (istDunkel() ? 'Helles Design' : 'Dunkles Design'),
      describedBy: { args: { type: 'object', properties: {} } },
      execute: umschalten
    });
    palette?.addItem({ command: 'binfbench:design', category: 'BINF Bench' });
    zeigen();
    void app.started.then(anfang).catch(console.error);
  }
};
