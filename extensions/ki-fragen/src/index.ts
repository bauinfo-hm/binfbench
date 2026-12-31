import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { Dialog, ICommandPalette, Notification, showDialog } from '@jupyterlab/apputils';
import { INotebookTracker, type Notebook } from '@jupyterlab/notebook';
import { Widget } from '@lumino/widgets';

import { gemeinteZelle, IZelle, Modus, prompt } from './text';

const BEFEHL = 'binfbench-ki:fragen';
const MERKER = 'binfbench-ki';

/** Beide öffnen sich im eigenen Hochschulkonto. Hier wird nichts gesendet, nur ein Tab geöffnet. */
const DIENSTE = {
  gemini: { name: 'Gemini', konto: 'Google-Konto der HM', url: 'https://gemini.google.com/app' },
  copilot: { name: 'Copilot', konto: 'Microsoft-Konto der HM', url: 'https://m365.cloud.microsoft/chat' }
};
type Dienst = keyof typeof DIENSTE;

function lesen(notebook: Notebook): IZelle[] {
  return notebook.widgets.map(({ model }) => {
    const zelle = model.toJSON();
    const text = (wert: unknown) => (Array.isArray(wert) ? wert.join('') : String(wert ?? ''));
    let ausgabe = '';
    let fehler = '';
    for (const o of (zelle.outputs ?? []) as any[]) {
      if (o.output_type === 'error') {
        fehler = o.traceback?.length ? o.traceback.join('\n') : `${o.ename}: ${o.evalue}`;
      } else {
        ausgabe += text(o.text ?? o.data?.['text/plain']) + '\n';
      }
    }
    return { art: model.type === 'code' ? 'code' : 'text', inhalt: text(zelle.source), ausgabe, fehler };
  });
}

interface IAnfrage {
  text: string;
  modus: Modus;
  dienst: Dienst;
}

/** Eingebettet in Moodle kann der Browser die Zwischenablage sperren, dann hilft der alte Weg. */
async function kopieren(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const feld = document.createElement('textarea');
    feld.value = text;
    document.body.append(feld);
    feld.select();
    const geklappt = document.execCommand('copy');
    feld.remove();
    return geklappt;
  }
}

class Formular extends Widget implements Dialog.IBodyWidget<IAnfrage> {
  constructor(private zellen: IZelle[], ziel: number) {
    super();
    this.addClass('binf-ki');
    let gemerkt: { modus?: Modus; dienst?: Dienst } = {};
    try {
      gemerkt = JSON.parse(localStorage.getItem(MERKER) ?? '{}');
    } catch {
      // Dann gelten die Vorgaben.
    }
    this.node.innerHTML = `
      <fieldset>
        <legend>Wobei soll dir die KI helfen?</legend>
        <label><input type="radio" name="modus" value="lernen" checked>
          <span><b>Verstehen</b>Die KI erklärt und gibt Hinweise, die Lösung findest du selbst.</span></label>
        <label><input type="radio" name="modus" value="bauen">
          <span><b>Gemeinsam bauen</b>Du beschreibst, was entstehen soll. Die KI schreibt Code und erklärt ihn.</span></label>
      </fieldset>
      <label class="binf-ki-feld">Um welche Zelle geht es?<select name="zelle"></select></label>
      <label class="binf-ki-feld">Deine Frage
        <textarea name="frage" rows="3" placeholder="Zum Beispiel: Warum kommt hier 0 heraus?"></textarea></label>
      <label class="binf-ki-feld">Womit?<select name="dienst"></select></label>
      <details><summary>Diesen Text bekommt die KI</summary><textarea name="text" rows="12" readonly></textarea></details>
      <p>Schreib keine Namen, Matrikelnummern oder andere persönliche Daten in Frage und Code.</p>`;

    const auswahl = this.feld<HTMLSelectElement>('zelle');
    let nummer = 0;
    zellen.forEach((z, i) => {
      if (z.art === 'code') {
        nummer++;
        if (z.inhalt.trim()) {
          const zeile = z.inhalt.trim().split('\n')[0].slice(0, 60);
          auswahl.add(new Option(`Codezelle ${nummer}${z.fehler ? ' (Fehler)' : ''}: ${zeile}`, String(i)));
        }
      }
    });
    if (!auswahl.length) {
      auswahl.add(new Option('Noch kein Code im Notebook', '-1'));
    }
    auswahl.value = String(ziel);

    const dienste = this.feld<HTMLSelectElement>('dienst');
    for (const [id, d] of Object.entries(DIENSTE)) {
      dienste.add(new Option(`${d.name} (${d.konto})`, id));
    }
    if (gemerkt.dienst && gemerkt.dienst in DIENSTE) {
      dienste.value = gemerkt.dienst;
    }
    if (gemerkt.modus === 'bauen') {
      this.node.querySelector<HTMLInputElement>('[value=bauen]')!.checked = true;
    }
    this.node.addEventListener('input', () => this.zeigen());
    this.zeigen();
  }

  get modus(): Modus {
    return this.node.querySelector<HTMLInputElement>('[name=modus]:checked')!.value as Modus;
  }

  get dienst(): Dienst {
    return this.feld<HTMLSelectElement>('dienst').value as Dienst;
  }

  get text(): string {
    return prompt(this.zellen, Number(this.feld('zelle').value), this.modus, this.feld('frage').value);
  }

  /** Der Dialog liest das Ergebnis hier aus, bevor er sich schließt. */
  getValue(): IAnfrage {
    return { text: this.text, modus: this.modus, dienst: this.dienst };
  }

  private feld<T extends HTMLElement & { value: string } = HTMLTextAreaElement>(name: string): T {
    return this.node.querySelector<T>(`[name=${name}]`)!;
  }

  private zeigen(): void {
    this.feld('text').value = this.text;
  }
}

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench-ki:plugin',
  description: 'Knopf „KI fragen“ in der Notebook-Leiste',
  autoStart: true,
  requires: [INotebookTracker],
  optional: [ICommandPalette],
  activate: (app: JupyterFrontEnd, notebooks: INotebookTracker, palette: ICommandPalette | null) => {
    app.commands.addCommand(BEFEHL, {
      label: 'KI fragen',
      caption: 'Aufgabe, Code und Fehlermeldung kopieren und die KI deines Hochschulkontos öffnen',
      describedBy: { args: { type: 'object', properties: {} } },
      isEnabled: () => notebooks.currentWidget !== null,
      execute: async () => {
        const notebook = notebooks.currentWidget?.content;
        if (!notebook) {
          return;
        }
        const zellen = lesen(notebook);
        const formular = new Formular(zellen, gemeinteZelle(zellen, notebook.activeCellIndex));
        const { button, value } = await showDialog({
          title: 'KI fragen',
          body: formular,
          focusNodeSelector: '[name=frage]',
          buttons: [
            Dialog.cancelButton({ label: 'Abbrechen' }),
            Dialog.okButton({ label: 'Kopieren und KI öffnen' })
          ]
        });
        if (!button.accept || !value) {
          return;
        }
        localStorage.setItem(MERKER, JSON.stringify({ modus: value.modus, dienst: value.dienst }));
        const { name, url } = DIENSTE[value.dienst];
        // Erst kopieren: Sobald der neue Tab vorne ist, sperrt der Browser die Zwischenablage.
        const kopiert = await kopieren(value.text);
        const tab = window.open(url, '_blank');
        if (tab) {
          tab.opener = null;
        }
        Notification.emit(
          kopiert
            ? `Der Text ist kopiert. Füge ihn in ${name} mit Strg+V ein (Mac: Cmd+V).`
            : 'Kopieren hat nicht geklappt. Öffne „KI fragen“ noch einmal und kopiere den Text unten im Fenster von Hand.',
          kopiert ? 'info' : 'warning',
          {
            autoClose: tab && kopiert ? 12_000 : false,
            actions: tab ? [] : [{ label: `${name} öffnen`, callback: () => void window.open(url, '_blank', 'noopener') }]
          }
        );
      }
    });
    palette?.addItem({ command: BEFEHL, category: 'BINF Bench' });
  }
};

export default plugin;
