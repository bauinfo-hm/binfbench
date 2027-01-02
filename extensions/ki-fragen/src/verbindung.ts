import { Dialog, showDialog } from '@jupyterlab/apputils';
import { Widget } from '@lumino/widgets';
import { ANBIETER, IZugang, lesen, merken, modellFinden, trennen } from './anbieter';

export { IZugang, lesen, trennen };

class Formular extends Widget implements Dialog.IBodyWidget<IZugang> {
  constructor(alt: Partial<IZugang>, fehler: string) {
    super();
    this.addClass('binf-ki');
    this.node.innerHTML = `
      <p>Damit die KI hier antworten kann, braucht sie einmal deinen persönlichen Schlüssel (API-Key).</p>
      <p class="binf-ki-fehler" role="alert"></p>
      <label class="binf-ki-feld">Anbieter<select name="anbieter"></select></label>
      <p><span data-hinweis></span> <a target="_blank" rel="noopener">Schlüssel holen</a></p>
      <label class="binf-ki-feld" data-nur="andere">Adresse
        <input name="url" type="url" placeholder="https://…/v1"></label>
      <label class="binf-ki-feld">Schlüssel
        <input name="schluessel" type="password" autocomplete="off" spellcheck="false"></label>
      <label class="binf-ki-feld" data-nur="andere">Modell (leer lassen für automatische Auswahl)
        <input name="modell" type="text"></label>
      <p>Der Schlüssel bleibt in diesem Browser gespeichert, bis du ihn mit „Trennen“ löschst. Verbinde dich deshalb nicht an fremden Rechnern.
         Der Anbieter bekommt deine Nachrichten und den Inhalt des offenen Notebooks. Schreib keine persönlichen Daten hinein.</p>`;
    const wahl = this.feld('anbieter') as unknown as HTMLSelectElement;
    for (const [id, a] of Object.entries(ANBIETER)) {
      wahl.add(new Option(a.name, id));
    }
    wahl.value = alt.anbieter ?? 'gwdg';
    this.feld('url').value = alt.url ?? '';
    this.feld('schluessel').value = alt.schluessel ?? '';
    this.feld('modell').value = alt.modell ?? '';
    this.node.querySelector('[role=alert]')!.textContent = fehler;
    wahl.addEventListener('change', () => this.zeigen());
    this.zeigen();
  }

  getValue(): IZugang {
    const anbieter = this.feld('anbieter').value;
    const eigen = anbieter === 'andere';
    return {
      anbieter,
      url: (eigen ? this.feld('url').value.trim() : ANBIETER[anbieter].url).replace(/\/+$/, ''),
      schluessel: this.feld('schluessel').value.trim(),
      modell: eigen ? this.feld('modell').value.trim() : ''
    };
  }

  private feld(name: string): HTMLInputElement {
    return this.node.querySelector<HTMLInputElement>(`[name=${name}]`)!;
  }

  private zeigen(): void {
    const id = this.feld('anbieter').value;
    const { hinweis, schluessel } = ANBIETER[id];
    this.node.querySelector('[data-hinweis]')!.textContent = hinweis;
    const link = this.node.querySelector('a')!;
    link.href = schluessel;
    link.hidden = !schluessel;
    for (const feld of this.node.querySelectorAll<HTMLElement>('[data-nur]')) {
      feld.hidden = feld.dataset.nur !== id;
    }
  }
}

/** Liefert 'kopieren', wenn jemand lieber ohne Schlüssel fragt. */
export async function herstellen(): Promise<'verbunden' | 'kopieren' | 'abgebrochen'> {
  let eingabe: Partial<IZugang> = {};
  let fehler = '';
  for (;;) {
    const { button, value } = await showDialog({
      title: 'KI verbinden',
      body: new Formular(eingabe, fehler),
      focusNodeSelector: '[name=schluessel]',
      buttons: [
        Dialog.cancelButton({ label: 'Abbrechen' }),
        Dialog.createButton({ accept: false, label: 'Ohne Schlüssel fragen', actions: ['kopieren'] }),
        Dialog.okButton({ label: 'Verbinden' })
      ]
    });
    if (button.actions.includes('kopieren')) {
      return 'kopieren';
    }
    if (!button.accept || !value) {
      return 'abgebrochen';
    }
    eingabe = value;
    try {
      if (!value.schluessel || !value.url) {
        throw new Error('Bitte fülle alle Felder aus.');
      }
      const modell = await modellFinden(value);
      merken({ ...value, modell });
      return 'verbunden';
    } catch (e) {
      fehler = (e as Error).message;
    }
  }
}
