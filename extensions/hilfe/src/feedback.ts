import type { JupyterFrontEnd } from '@jupyterlab/application';
import { PageConfig, URLExt } from '@jupyterlab/coreutils';
import type { ICommandPalette } from '@jupyterlab/apputils';
import type { INotebookTracker } from '@jupyterlab/notebook';

import { el, knopf } from './bau';
import { geraet } from './bericht';
import { aufnehmen, Bild } from './bild';

const BEFEHL = 'binfbench:feedback';
const ARTEN = ['Problem', 'Idee', 'Lob'];
const HOECHSTENS = 4000;

/** Was jemand geschrieben, aber noch nicht abgeschickt hat. Bleibt, bis die Seite neu lädt. */
const entwurf = { art: ARTEN[0], text: '', name: '' };

/**
 * „Feedback“: ein Fenster, ein Satz, abschicken. Die Adresse in jupyter-lite.json (binfFeedback) nimmt es
 * entgegen und legt daraus ein Issue an, siehe README.md, „Feedback“. Ohne Adresse gibt es den Befehl nicht.
 */
export function feedback(app: JupyterFrontEnd, notebooks: INotebookTracker, palette: ICommandPalette | null): void {
  const ziel = PageConfig.getOption('binfFeedback');
  if (!ziel) {
    return;
  }
  app.commands.addCommand(BEFEHL, {
    label: 'Feedback geben …',
    caption: 'Sag uns, was nicht klappt oder was du dir wünschst',
    describedBy: { args: { type: 'object', properties: {} } },
    execute: () => void (document.getElementById('binf-feedback') ?? oeffnen(app, notebooks, ziel))
  });
  palette?.addItem({ command: BEFEHL, category: 'BINF Bench' });
}

function feld(titel: string, eingabe: HTMLElement, id: string): HTMLElement {
  eingabe.id = id;
  const label = el('label', '', titel);
  label.htmlFor = id;
  return el('div', 'binf-fb-feld', '', label, eingabe);
}

function oeffnen(app: JupyterFrontEnd, notebooks: INotebookTracker, ziel: string): void {
  const offen = app.shell.currentWidget;
  const zelle = offen && offen === notebooks.currentWidget ? notebooks.currentWidget.content.activeCellIndex + 1 : 0;
  const angaben: Record<string, string> = {
    Geöffnet: offen ? `${offen.title.label}${zelle ? `, Zelle ${zelle}` : ''}` : 'nichts',
    Ansicht: `${document.body.dataset.ansicht === 'experte' ? 'Expertenansicht' : 'einfache Ansicht'}, ${document.documentElement.dataset.design ?? 'hell'}`,
    Gerät: `${geraet(navigator.userAgent)}, ${innerWidth} × ${innerHeight}`,
    Version: PageConfig.getOption('binfVersion') || 'unbekannt'
  };
  const nummer = crypto.randomUUID(); // Ein zweiter Versuch legt das Bild nicht noch einmal ab.

  const fenster = el('dialog');
  fenster.id = 'binf-feedback';
  fenster.setAttribute('aria-labelledby', 'binf-fb-titel');
  const titel = el('h2', '', 'Feedback geben');
  titel.id = 'binf-fb-titel';
  const zu = knopf('×', () => fenster.close(), 'binf-fb-zu');
  zu.setAttribute('aria-label', 'Schließen');

  const arten = el('fieldset', 'binf-fb-arten', '', el('legend', 'binf-hilfe-stumm', 'Worum geht es?'));
  for (const art of ARTEN) {
    const wahl = el('input');
    wahl.type = 'radio';
    wahl.name = 'binf-fb-art';
    wahl.checked = art === entwurf.art;
    wahl.addEventListener('change', () => (entwurf.art = art));
    arten.append(el('label', '', '', wahl, art));
  }

  const text = el('textarea');
  text.rows = 4;
  text.maxLength = HOECHSTENS;
  text.value = entwurf.text;
  text.placeholder = 'Ein Satz genügt.';
  text.addEventListener('input', () => {
    entwurf.text = text.value;
    melden('');
  });

  const mitBild = el('input');
  mitBild.type = 'checkbox';
  mitBild.checked = true;
  const bildplatz = el('div', '', '', el('p', 'binf-fb-leise', 'Das Bild entsteht …'));
  mitBild.addEventListener('change', () => (bildplatz.hidden = !mitBild.checked));

  const name = el('input');
  name.type = 'text';
  name.maxLength = 100;
  name.autocomplete = 'name';
  name.value = entwurf.name;
  name.addEventListener('input', () => (entwurf.name = name.value));

  const datenschutz = el('a', '', 'Datenschutz');
  datenschutz.href = URLExt.join(PageConfig.getBaseUrl(), 'datenschutz.html#feedback');
  datenschutz.target = '_blank';
  datenschutz.rel = 'noopener';
  const details = el('details', '', '',
    el('summary', '', 'Was wird mitgeschickt?'),
    el('ul', '', '', ...Object.entries(angaben).map(([was, wert]) => el('li', '', `${was}: ${wert}`))),
    el('p', '', 'Dazu dein Text, das Bild und dein Name, wenn du ihn angibst. Lesen können das nur die Verantwortlichen der BINF Bench. ', datenschutz)
  );

  const meldung = el('p', 'binf-fb-meldung');
  meldung.setAttribute('role', 'alert');
  const melden = (was: string) => (meldung.textContent = was);
  const senden = el('button', 'binf-fb-haupt', 'Abschicken');
  senden.type = 'submit';

  const formular = el('form', '', '',
    arten,
    feld('Was möchtest du uns sagen?', text, 'binf-fb-text'),
    el('div', 'binf-fb-feld', '', el('label', 'binf-fb-haken', '', mitBild, 'Screenshot mitschicken'), bildplatz),
    feld('Dein Name (freiwillig)', name, 'binf-fb-name'),
    details,
    el('div', 'binf-fb-unten', '', meldung, el('div', 'binf-fb-fuss', '', knopf('Abbrechen', () => fenster.close()), senden))
  );
  formular.noValidate = true;
  fenster.append(el('header', '', '', titel, zu), formular);

  const bild = aufnehmen(fenster).then(
    vorlage => {
      const b = new Bild(vorlage);
      bildplatz.replaceChildren(b.node);
      return b;
    },
    fehler => {
      console.warn('Screenshot', fehler);
      mitBild.checked = false;
      mitBild.disabled = true;
      bildplatz.replaceChildren(el('p', 'binf-fb-leise', 'Hier ließ sich kein Bild aufnehmen. Beschreib kurz, wo du gerade bist.'));
      return null;
    }
  );

  formular.addEventListener('submit', async e => {
    e.preventDefault();
    if (senden.disabled) {
      return;
    }
    if (!text.value.trim()) {
      melden('Schreib noch kurz, worum es geht.');
      text.focus();
      return;
    }
    senden.disabled = true;
    senden.textContent = 'Wird geschickt …';
    melden('');
    try {
      const jpeg = mitBild.checked ? await (await bild)?.jpeg() : undefined;
      await schicken(ziel, { nummer, art: entwurf.art, text: text.value.trim(), name: name.value.trim(), angaben, bild: jpeg });
      entwurf.text = '';
      const fertig = knopf('Schließen', () => fenster.close(), 'binf-fb-haupt');
      const dank = el('p', '', 'Dein Feedback ist angekommen. Wir sehen es uns an.');
      dank.setAttribute('role', 'status');
      titel.textContent = 'Danke!';
      formular.replaceWith(el('div', 'binf-fb-dank', '', dank, el('div', 'binf-fb-fuss', '', fertig)));
      fertig.focus();
    } catch (fehler) {
      console.warn('Feedback', fehler);
      melden((fehler as Error).message);
      senden.disabled = false;
      senden.textContent = 'Noch einmal versuchen';
    }
  });

  fenster.addEventListener('close', () => fenster.remove());
  document.body.append(fenster);
  fenster.showModal();
  text.focus();
}

async function schicken(ziel: string, inhalt: unknown): Promise<void> {
  let antwort: Response;
  try {
    antwort = await fetch(ziel, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(inhalt),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(30_000)
    });
  } catch {
    throw new Error('Das kam nicht an. Prüf deine Internetverbindung und versuch es noch einmal, dein Text bleibt hier stehen.');
  }
  if (!antwort.ok) {
    throw new Error(
      antwort.status === 429
        ? 'Heute kam schon sehr viel Feedback an. Versuch es morgen noch einmal.'
        : 'Das hat auf unserer Seite nicht geklappt. Dein Text bleibt hier stehen, versuch es später noch einmal.'
    );
  }
}
