import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { PageConfig, URLExt } from '@jupyterlab/coreutils';
import { IMainMenu } from '@jupyterlab/mainmenu';

/** Impressum und Datenschutz müssen auch aus der Umgebung erreichbar sein: unter „Mehr“ und im Menü „Hilfe“. */
export const rechtliches: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:rechtliches',
  description: 'Links zu Impressum und Datenschutz',
  autoStart: true,
  optional: [IMainMenu],
  activate: ({ commands }: JupyterFrontEnd, menue: IMainMenu | null) => {
    const command = 'binfbench:impressum';
    commands.addCommand(command, {
      label: 'Impressum und Datenschutz',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: () => void window.open(URLExt.join(PageConfig.getBaseUrl(), 'impressum.html'), '_blank', 'noopener')
    });
    menue?.helpMenu.addGroup([{ command }], 100);
    // Aus extensions/hilfe. Der Schalter muss auch ohne „Mehr“ zu finden sein.
    menue?.helpMenu.addGroup([{ command: 'binfbench:fehlersuche' }, { command: 'binfbench:fehlersuche-schalter' }, { command: 'binfbench:feedback' }], 1);
  }
};
