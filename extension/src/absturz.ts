import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { Dialog, showDialog } from '@jupyterlab/apputils';
import { ILogger, ILoggerRegistry } from '@jupyterlab/logconsole';
import { INotebookTracker } from '@jupyterlab/notebook';

/** Bietet nach einem Absturz von Python den Neustart an. Sonst bliebe das Notebook auf „Beschäftigt“. */
export const absturz: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:absturz',
  description: 'Hinweis und Neustart, wenn Python abstürzt',
  autoStart: true,
  requires: [ILoggerRegistry, INotebookTracker],
  activate: (_: JupyterFrontEnd, register: ILoggerRegistry, notebooks: INotebookTracker) => {
    const bekannt = new Set<ILogger>();
    const offen = new Set<string>();
    const beobachten = () => {
      for (const protokoll of register.getLoggers()) {
        if (bekannt.has(protokoll)) {
          continue;
        }
        bekannt.add(protokoll);
        const pruefen = async () => {
          const letzte = protokoll.outputAreaModel;
          const text = JSON.stringify(letzte.get(letzte.length - 1)?.data ?? '');
          if (!text.includes('fatal error') || offen.has(protokoll.source)) {
            return;
          }
          offen.add(protokoll.source);
          const notebook = notebooks.find(n => n.context.path === protokoll.source) ?? notebooks.currentWidget;
          const antwort = await showDialog({
            title: 'Python ist abgestürzt',
            body: 'Dein Notebook ist gespeichert, aber alle Variablen sind weg. Starte Python neu und führe die Zellen von oben aus. Passiert es an derselben Stelle wieder, liegt es an dieser Zelle.',
            buttons: [Dialog.cancelButton({ label: 'Später' }), Dialog.okButton({ label: 'Python neu starten' })]
          });
          await notebook?.context.save();
          if (antwort.button.accept) {
            await notebook?.sessionContext.restartKernel();
          }
          offen.delete(protokoll.source);
        };
        protokoll.contentChanged.connect(() => void pruefen().catch(console.error));
      }
    };
    register.registryChanged.connect(beobachten);
    beobachten();
  }
};
