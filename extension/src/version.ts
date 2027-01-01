import type { JupyterFrontEnd } from '@jupyterlab/application';
import { Dialog, Notification, showDialog, showErrorMessage } from '@jupyterlab/apputils';
import { PageConfig, URLExt } from '@jupyterlab/coreutils';
import type { IDocumentManager } from '@jupyterlab/docmanager';
import type { NotebookPanel } from '@jupyterlab/notebook';
import { Widget } from '@lumino/widgets';

const GELADEN = 'binfbench-neue-version';
const ALLE = 10 * 60_000;
const OBEN = 'binfbench:onedrive-sichern';

const adresse = (pfad: string) => URLExt.join(PageConfig.getBaseUrl(), pfad);
const hoechstens = (ms: number, was: Promise<unknown>) =>
  Promise.race([was.catch(console.warn), new Promise(fertig => setTimeout(fertig, ms))]);

/** Holt Dateien neu, die der Browser sonst noch bis zu zehn Minuten für aktuell hält. */
async function auffrischen(url: string): Promise<void> {
  const alt = await fetch(url, { cache: 'only-if-cached', mode: 'same-origin' }).catch(() => null);
  await alt?.body?.cancel();
  if (alt?.ok) {
    await (await fetch(url, { cache: 'no-cache' })).arrayBuffer();
  }
}

/**
 * Zeigt oben rechts einen Knopf, sobald eine neue Fassung der Umgebung online ist.
 * Neu geladen wird nur nach einem Klick und nur, wenn `speichern` gelungen ist.
 */
export function versionshinweis(app: JupyterFrontEnd, docs: IDocumentManager, merken: () => Promise<unknown>, speichern: () => Promise<void>): void {
  const eigene = PageConfig.getOption('binfVersion');
  if (!eigene) {
    return;
  }
  let neue: { version: string; dateien: string[] } | null = null;

  const widget = new Widget();
  widget.id = 'binf-version';
  const knopf = document.createElement('button');
  knopf.type = 'button';
  knopf.innerHTML = 'Neue Version<span>&nbsp;laden</span>';
  knopf.title = 'Eine neue Version der BINF Bench ist da. Ein Klick speichert deine Arbeit und lädt sie.';
  widget.node.setAttribute('role', 'status');
  widget.node.append(knopf);
  widget.hide();
  app.shell.add(widget, 'top', { rank: 999 });

  let zuletzt = 0;
  const pruefen = async () => {
    if (neue || document.hidden || Date.now() - zuletzt < ALLE) {
      return;
    }
    zuletzt = Date.now();
    const antwort = await fetch(adresse('version.json'), { cache: 'no-store' });
    const stand = antwort.ok ? await antwort.json() : null;
    if (stand?.version && stand.version !== eigene) {
      neue = stand;
      widget.show();
      document.body.classList.add('binf-version-da');
      window.dispatchEvent(new Event('binf-version')); // handy.ts macht in der Kopfzeile Platz
    }
  };
  const still = () => void pruefen().catch(() => undefined); // offline: beim nächsten Mal
  setInterval(still, 60_000);
  document.addEventListener('visibilitychange', still);

  const laden = async () => {
    const python = [...app.shell.widgets('main')]
      .map(w => (docs.contextForWidget(w) as NotebookPanel['context'] | undefined)?.sessionContext?.session?.kernel?.status)
      .filter(Boolean);
    const text = new Widget();
    for (const absatz of [
      'Deine offenen Dokumente werden gespeichert und sind nach dem Laden wieder da.',
      ...(python.length ? ['Python startet dabei neu. Die Variablen sind dann leer, führe deine Zellen danach noch einmal aus.'] : []),
      ...(python.includes('busy') ? ['Gerade rechnet noch eine Zelle. Sie würde abgebrochen.'] : [])
    ]) {
      const p = document.createElement('p');
      p.textContent = absatz;
      text.node.append(p);
    }
    const wahl = await showDialog({
      title: 'Neue Version laden?',
      body: text,
      buttons: [Dialog.cancelButton({ label: 'Später' }), Dialog.okButton({ label: 'Speichern und laden' })]
    });
    if (!wahl.button.accept) {
      return;
    }
    knopf.disabled = true;
    knopf.textContent = 'Wird gesichert …';
    try {
      await speichern();
    } catch (fehler) {
      knopf.disabled = false;
      knopf.textContent = 'Neue Version laden';
      console.error(fehler);
      void showErrorMessage('Noch nicht neu geladen', `Deine Arbeit ließ sich nicht speichern, deshalb bleibt alles offen. ${(fehler as Error).message}`);
      return;
    }
    // Welche Tabs offen sind, schreibt JupyterLab sonst erst mit Verzögerung weg.
    await hoechstens(5000, merken());
    if (app.commands.hasCommand(OBEN)) {
      await hoechstens(15_000, app.commands.execute(OBEN)); // im Browser ist schon alles gespeichert
    }
    knopf.textContent = 'Wird geladen …';

    // Ein Moodle-Link würde sonst wieder sein Notebook öffnen statt das, was gerade vorn liegt.
    const ziel = new URL(location.href);
    if (/\/(lab|workshop)\//.test(ziel.pathname)) {
      const vorn = app.shell.currentWidget && docs.contextForWidget(app.shell.currentWidget)?.path;
      ['kurs', 'repo', 'datei', 'path', 'workshop'].forEach(n => ziel.searchParams.delete(n));
      if (vorn) {
        ziel.searchParams.set('path', vorn);
      }
    }
    ziel.hash = '';
    await hoechstens(30_000, Promise.all([
      fetch(ziel, { cache: 'reload' }).then(a => a.arrayBuffer()),
      ...neue!.dateien.map(d => auffrischen(adresse(d)))
    ]));
    sessionStorage.setItem(GELADEN, neue!.version);
    location.replace(ziel);
  };
  knopf.addEventListener('click', () => void laden());

  void app.restored.then(() => {
    still();
    const erwartet = sessionStorage.getItem(GELADEN);
    sessionStorage.removeItem(GELADEN);
    if (erwartet === eigene) {
      Notification.success('Die neue Version ist geladen.', { autoClose: 5000 });
    }
  });
}
