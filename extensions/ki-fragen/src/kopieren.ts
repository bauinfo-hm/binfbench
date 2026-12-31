import { Dialog, Notification, showDialog } from '@jupyterlab/apputils';
import { Widget } from '@lumino/widgets';

import type { IArbeit } from './arbeit';
import type { Modus } from './funktionen';

/** Beide öffnen sich im eigenen Hochschulkonto. Hier wird nichts gesendet, nur ein Tab geöffnet. */
const DIENSTE = [
  { name: 'Gemini', url: 'https://gemini.google.com/app' },
  { name: 'Copilot', url: 'https://m365.cloud.microsoft/chat' }
];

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

/** Der Weg ohne Schlüssel: Text kopieren und die KI des Hochschulkontos in einem neuen Tab öffnen. */
export async function kopierenUndOeffnen(arbeit: IArbeit, modus: Modus, frage: string): Promise<void> {
  const text = arbeit.zumKopieren(modus, frage);
  const body = new Widget();
  body.addClass('binf-ki');
  body.node.innerHTML = `
    <p>${arbeit.kopiert ?? (arbeit.thema === 'python' ? 'Deine Frage, die Aufgabe, dein Code und die Fehlermeldung werden kopiert.' : 'Deine Frage, dein SQL, die Fehlermeldung und der Aufbau der Tabellen werden kopiert, aber keine Zeilen daraus.')} Melde dich im neuen Tab mit deinem HM-Konto an und füge den Text ein.</p>
    <details><summary>Diesen Text bekommt die KI</summary><textarea rows="12" readonly></textarea></details>
    <p>Prüfe, dass keine Namen, Matrikelnummern oder andere persönliche Daten darin stehen.</p>`;
  body.node.querySelector('textarea')!.value = text;
  const { button } = await showDialog({
    title: 'Im eigenen HM-Konto fragen',
    body,
    buttons: [
      Dialog.cancelButton({ label: 'Abbrechen' }),
      ...DIENSTE.map(({ name }) => Dialog.okButton({ label: `Kopieren und ${name} öffnen`, actions: [name] }))
    ]
  });
  const dienst = DIENSTE.find(d => button.actions.includes(d.name));
  if (!dienst) {
    return;
  }
  // Erst kopieren: Sobald der neue Tab vorne ist, sperrt der Browser die Zwischenablage.
  const kopiert = await kopieren(text);
  const tab = window.open(dienst.url, '_blank');
  if (tab) {
    tab.opener = null;
  }
  Notification.emit(
    kopiert
      ? `Der Text ist kopiert. Füge ihn in ${dienst.name} mit Strg+V ein (Mac: Cmd+V).`
      : 'Kopieren hat nicht geklappt. Öffne das Fenster noch einmal und kopiere den Text dort von Hand.',
    kopiert ? 'info' : 'warning',
    {
      autoClose: tab && kopiert ? 12_000 : false,
      actions: tab ? [] : [{ label: `${dienst.name} öffnen`, callback: () => void window.open(dienst.url, '_blank', 'noopener') }]
    }
  );
}
