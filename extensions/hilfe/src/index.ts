import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { ICommandPalette, Notification } from '@jupyterlab/apputils';
import { INotebookTracker } from '@jupyterlab/notebook';

import { erkennen } from './erkennen';
import { feedback } from './feedback';
import { kursdatenLaden } from './kursdaten';
import { Leiste, symbol } from './leiste';
import { anMeldungen, wache } from './melder';
import { PRUEFUNGEN } from './pruefungen';
import { beiWechsel, istAn, schalten } from './schalter';
import { THEMEN } from './themen';
import { fehlerErklaeren } from './zellen';

/**
 * Befehl für alle Teile der BINF Bench. Ohne Angaben öffnet er die Auswahl.
 * Teile ohne Zugriff auf Befehle schicken stattdessen das Ereignis „binfbench:fehlersuche“ mit denselben Angaben an window.
 */
const BEFEHL = 'binfbench:fehlersuche';
const SCHALTER = 'binfbench:fehlersuche-schalter';

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench-hilfe:plugin',
  description: 'Geführte Fehlersuche und Hilfe zu Fehlermeldungen',
  autoStart: true,
  requires: [INotebookTracker],
  optional: [ICommandPalette],
  activate: (app: JupyterFrontEnd, notebooks: INotebookTracker, palette: ICommandPalette | null) => {
    const { commands, shell } = app;
    const leiste = new Leiste(app, notebooks);
    const zeigen = () => {
      if (istAn()) {
        shell.add(leiste, 'right', { rank: 110 });
      } else {
        if (leiste.isVisible) {
          (shell as unknown as { collapseRight?(): void }).collapseRight?.();
        }
        leiste.parent = null;
        leiste.auswahl();
      }
      document.body.dataset.fehlersuche = istAn() ? 'an' : 'aus';
      commands.notifyCommandChanged(BEFEHL);
      commands.notifyCommandChanged(SCHALTER);
    };

    const hilfe = (thema: string | null, meldung = '') => {
      if (!istAn()) {
        Notification.info('Die Fehlersuche ist ausgeschaltet.', { autoClose: 8000, actions: [{ label: 'Einschalten', callback: () => { schalten(true); hilfe(thema, meldung); } }] });
        return;
      }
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
      isVisible: istAn,
      describedBy: { args: { type: 'object', properties: { thema: { type: 'string' }, meldung: { type: 'string' } } } },
      execute: args => hilfe((args.thema as string) ?? null, (args.meldung as string) ?? '')
    });
    commands.addCommand(SCHALTER, {
      label: () => (istAn() ? 'Fehlersuche ausschalten' : 'Fehlersuche einschalten'),
      caption: 'Zeigt oder verbirgt den Knopf „Hilfe“, die Hinweise bei Problemen und die Erklärungen unter Fehlern',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: () => {
        schalten(!istAn());
        if (istAn()) {
          Notification.success('Die Fehlersuche ist wieder an.', { autoClose: 4000 });
        } else {
          const wo = document.body.dataset.ansicht === 'einfach' ? 'Mehr' : 'Hilfe';
          Notification.info(`Die Fehlersuche ist aus, auch die Erklärungen unter Fehlern. Im Menü „${wo}“ schaltest du sie wieder ein.`, {
            autoClose: 8000, actions: [{ label: 'Rückgängig', callback: () => schalten(true) }]
          });
        }
      }
    });
    feedback(app, notebooks, palette);
    palette?.addItem({ command: BEFEHL, category: 'BINF Bench' });
    palette?.addItem({ command: SCHALTER, category: 'BINF Bench' });
    zeigen();
    beiWechsel(zeigen);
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
