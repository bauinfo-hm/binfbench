import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ICommandPalette, Notification } from '@jupyterlab/apputils';
import { INotebookTracker } from '@jupyterlab/notebook';

import { erkennen } from './erkennen';
import { kursdatenLaden } from './kursdaten';
import { Leiste, symbol } from './leiste';
import { anMeldungen, wache } from './melder';
import { PRUEFUNGEN } from './pruefungen';
import { THEMEN } from './themen';
import { fehlerErklaeren } from './zellen';

/**
 * Befehl für alle Teile der BINF Bench. Ohne Angaben öffnet er die Auswahl.
 * Teile ohne Zugriff auf Befehle schicken stattdessen das Ereignis „binfbench:fehlersuche“ mit denselben Angaben an window.
 */
const BEFEHL = 'binfbench:fehlersuche';

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench-hilfe:plugin',
  description: 'Geführte Fehlersuche und Hilfe zu Fehlermeldungen',
  autoStart: true,
  requires: [INotebookTracker],
  optional: [ICommandPalette],
  activate: (app: JupyterFrontEnd, notebooks: INotebookTracker, palette: ICommandPalette | null) => {
    const { commands, shell } = app;
    const leiste = new Leiste(app, notebooks);
    shell.add(leiste, 'right', { rank: 110 });

    const hilfe = (thema: string | null, meldung = '') => {
      const id = thema ?? (meldung ? erkennen(meldung) : null);
      if (id && THEMEN[id]) {
        void leiste.thema(id, meldung);
      } else {
        leiste.auswahl(meldung);
      }
      shell.activateById(leiste.id);
    };
    commands.addCommand(BEFEHL, {
      label: 'Hilfe bei Problemen',
      caption: 'Sucht mit dir zusammen, woran es liegt',
      icon: symbol,
      describedBy: { args: { type: 'object', properties: { thema: { type: 'string' }, meldung: { type: 'string' } } } },
      execute: args => hilfe((args.thema as string) ?? null, (args.meldung as string) ?? '')
    });
    palette?.addItem({ command: BEFEHL, category: 'BINF Bench' });
    window.addEventListener(BEFEHL, e => {
      const { thema = null, meldung = '' } = (e as CustomEvent).detail ?? {};
      hilfe(thema, meldung);
    });

    commands.addCommand('binfbench-hilfe:neu-laden', {
      label: 'Speichern und neu laden',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: async () => {
        // Ohne Verbindung käme die Seite nicht wieder.
        if ((await PRUEFUNGEN.netz.laufen()).stand !== 'gut') {
          Notification.warning('Die Internetverbindung fehlt noch. Lade erst neu, wenn sie wieder da ist.', { autoClose: 8000 });
          return;
        }
        await commands.execute('docmanager:save-all');
        location.reload();
      }
    });

    void kursdatenLaden().catch(console.warn);
    anMeldungen(hilfe);
    wache(app, notebooks, hilfe);
    fehlerErklaeren(app, notebooks, hilfe);
  }
};

export default plugin;
