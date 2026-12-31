import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { Dialog, ICommandPalette, Notification, showDialog, showErrorMessage } from '@jupyterlab/apputils';
import { PageConfig } from '@jupyterlab/coreutils';
import { IDocumentManager } from '@jupyterlab/docmanager';
import { Widget } from '@lumino/widgets';
import { unzipSync, zipSync } from 'fflate';

import { absturz } from './absturz';
import { ausfuehren } from './ausfuehren';
import { auflisten, Bytes, gleich, istEigen, lesen, mitZusatz, original, schreiben, zeitstempel } from './dateien';
import { handy } from './handy';
import { Abgleich, Entscheidung, gemerkterOrdner, IOrdner, kannOrdner, ordnerVergessen, ordnerWaehlen } from './ordner';

const HINWEIS = 'binfbench-letzte-sicherung';
const WOCHE = 7 * 24 * 60 * 60 * 1000;

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:plugin',
  description: 'Hochschulstil und Sicherung der eigenen Dateien',
  autoStart: true,
  requires: [IDocumentManager],
  optional: [ICommandPalette],
  activate: (app: JupyterFrontEnd, docs: IDocumentManager, palette: ICommandPalette | null) => {
    const { commands, shell } = app;
    const contents = app.serviceManager.contents;
    const eingebettet = window.self !== window.top;
    let abgleich: Abgleich | null = null;
    let wartend: IOrdner | null = null;

    // ---- Kopfzeile ----------------------------------------------------------
    const marke = new Widget({ node: document.createElement('a') });
    marke.id = 'binf-marke';
    const link = marke.node as HTMLAnchorElement;
    link.href = PageConfig.getBaseUrl();
    link.title = 'Zur Kursübersicht';
    link.innerHTML = '<span class="binf-quadrat"></span>BINF&nbsp;Bench';
    shell.add(marke, 'top', { rank: 0 });

    const leiste = new Widget();
    leiste.id = 'binf-leiste';
    shell.add(leiste, 'top', { rank: 1000 });

    const knoepfe = new Map<string, HTMLButtonElement>();
    const befehl = (id: string, text: string, hilfe: string, tun: () => Promise<void>) => {
      commands.addCommand(id, {
        label: text,
        caption: hilfe,
        describedBy: { args: { type: 'object', properties: {} } },
        execute: async () => {
          try {
            await tun();
          } catch (fehler) {
            if ((fehler as DOMException)?.name !== 'AbortError') {
              console.error(fehler);
              void showErrorMessage(text, fehler as Error);
            }
          }
        }
      });
      palette?.addItem({ command: id, category: 'BINF Bench' });
      const knopf = document.createElement('button');
      knopf.textContent = text;
      knopf.title = hilfe;
      knopf.addEventListener('click', () => void commands.execute(id));
      leiste.node.append(knopf);
      knoepfe.set(id, knopf);
    };

    const allesSpeichern = async () => {
      const offene = [...shell.widgets('main')].map(w => docs.contextForWidget(w));
      for (const kontext of offene) {
        if (kontext?.model.dirty) {
          await kontext.save();
        }
      }
    };
    const offeneNeuLaden = async () => {
      for (const widget of [...shell.widgets('main')]) {
        await docs.contextForWidget(widget)?.revert();
      }
    };

    // ---- Sicherung als ZIP --------------------------------------------------
    const sichern = async () => {
      await allesSpeichern();
      const inhalt: Record<string, Bytes> = {};
      for (const { pfad } of await auflisten(contents)) {
        const daten = await lesen(contents, pfad);
        if (await istEigen(pfad, daten)) {
          inhalt[pfad] = daten;
        }
      }
      const anzahl = Object.keys(inhalt).length;
      if (!anzahl) {
        Notification.info('Es gibt noch keine eigenen oder geänderten Dateien.', { autoClose: 5000 });
        return;
      }
      const url = URL.createObjectURL(new Blob([zipSync(inhalt)], { type: 'application/zip' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `BINF-Sicherung_${zeitstempel()}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      localStorage.setItem(HINWEIS, String(Date.now()));
      Notification.success(`Sicherung mit ${anzahl} Datei(en) heruntergeladen.`, { autoClose: 5000 });
    };

    const laden = async () => {
      const feld = document.createElement('input');
      feld.type = 'file';
      feld.accept = '.zip';
      const datei = await new Promise<File | null>(fertig => {
        feld.addEventListener('change', () => fertig(feld.files?.[0] ?? null));
        feld.addEventListener('cancel', () => fertig(null));
        feld.click();
      });
      if (!datei) {
        return;
      }
      await allesSpeichern();
      const inhalt = Object.entries(unzipSync(new Uint8Array(await datei.arrayBuffer())) as Record<string, Bytes>)
        .filter(([pfad]) => !pfad.endsWith('/') && !pfad.split('/').some(t => t === '..' || t.startsWith('.')));
      const vorhanden = new Set((await auflisten(contents)).map(e => e.pfad));
      const strittig: string[] = [];
      for (const [pfad, daten] of inhalt) {
        if (vorhanden.has(pfad)) {
          const innen = await lesen(contents, pfad);
          if (!gleich(pfad, innen, daten) && (await istEigen(pfad, innen))) {
            strittig.push(pfad);
          }
        }
      }
      if (strittig.length) {
        const antwort = await showDialog({
          title: 'Dateien überschreiben?',
          body: liste('Diese Dateien haben hier einen anderen Stand als in der Sicherung:', strittig),
          buttons: [Dialog.cancelButton({ label: 'Abbrechen' }), Dialog.warnButton({ label: 'Überschreiben' })]
        });
        if (!antwort.button.accept) {
          return;
        }
      }
      for (const [pfad, daten] of inhalt) {
        await schreiben(contents, pfad, daten);
      }
      await offeneNeuLaden();
      Notification.success(`${inhalt.length} Datei(en) wiederhergestellt.`, { autoClose: 5000 });
    };

    // ---- Ordner auf dem Rechner --------------------------------------------
    const ordnerKnopf = (text: string, zustand: '' | 'aktiv' | 'offen') => {
      const knopf = knoepfe.get('binfbench:ordner');
      if (knopf) {
        knopf.textContent = text;
        knopf.dataset.zustand = zustand;
      }
    };
    const fragen = async (pfade: string[]): Promise<Entscheidung> => {
      const antwort = await showDialog({
        title: 'Welcher Stand soll gelten?',
        body: liste('Diese Dateien unterscheiden sich im Ordner und im Browser:', pfade),
        buttons: [
          Dialog.cancelButton({ label: 'Abbrechen' }),
          Dialog.warnButton({ label: 'Stand aus dem Browser' }),
          Dialog.warnButton({ label: 'Stand aus dem Ordner' })
        ]
      });
      return antwort.button.label === 'Stand aus dem Ordner'
        ? 'ordner'
        : antwort.button.label === 'Stand aus dem Browser'
          ? 'browser'
          : 'abbruch';
    };
    const verbinden = async (ordner: IOrdner) => {
      await allesSpeichern();
      const neu = new Abgleich(contents, ordner);
      if (!(await neu.einlesen(fragen))) {
        return;
      }
      await offeneNeuLaden();
      await neu.ausgeben();
      abgleich = neu;
      wartend = null;
      ordnerKnopf('Ordner verbunden', 'aktiv');
      Notification.success(`Deine Dateien werden im Ordner „${ordner.name}“ mitgespeichert.`, { autoClose: 6000 });
    };
    const uebertragen = async () => {
      try {
        await abgleich?.ausgeben();
      } catch (fehler) {
        console.error(fehler);
        abgleich = null;
        wartend = (await gemerkterOrdner()) ?? null;
        ordnerKnopf('Ordner wieder verbinden', 'offen');
        Notification.error('Der Ordner ist nicht mehr erreichbar. Deine Dateien liegen weiter im Browser.', {
          autoClose: false
        });
      }
    };

    const ordnerBefehl = async () => {
      if (eingebettet) {
        window.open(location.href, '_blank');
        return;
      }
      if (!kannOrdner()) {
        await showDialog({
          title: 'Ordner verbinden',
          body: 'Das können derzeit nur Chrome und Edge auf dem Computer. In diesem Browser sicherst du deine Dateien mit „Sichern“ als ZIP und holst sie mit „Laden“ zurück.',
          buttons: [Dialog.okButton()]
        });
        return;
      }
      if (abgleich) {
        const antwort = await showDialog({
          title: 'Ordner trennen?',
          body: 'Neue Änderungen werden dann nur noch im Browser gespeichert. Die Dateien im Ordner bleiben erhalten.',
          buttons: [Dialog.cancelButton({ label: 'Verbunden lassen' }), Dialog.okButton({ label: 'Trennen' })]
        });
        if (antwort.button.accept) {
          await uebertragen();
          abgleich = null;
          await ordnerVergessen();
          ordnerKnopf('Ordner verbinden', '');
        }
        return;
      }
      if (wartend && (await wartend.requestPermission({ mode: 'readwrite' })) === 'granted') {
        await verbinden(wartend);
        return;
      }
      await verbinden(await ordnerWaehlen());
    };

    // ---- Aufgabe zurücksetzen ----------------------------------------------
    const zuruecksetzen = async () => {
      const kontext = shell.currentWidget ? docs.contextForWidget(shell.currentWidget) : undefined;
      const vorlage = kontext ? await original(kontext.path) : null;
      if (!kontext || !vorlage) {
        await showDialog({
          title: 'Aufgabe zurücksetzen',
          body: 'Öffne zuerst die Kursdatei, die du zurücksetzen willst.',
          buttons: [Dialog.okButton()]
        });
        return;
      }
      const kopie = mitZusatz(kontext.path, zeitstempel());
      const antwort = await showDialog({
        title: 'Aufgabe zurücksetzen?',
        body: `Du bekommst wieder die Kursfassung. Dein jetziger Stand bleibt als „${kopie.split('/').pop()}“ erhalten.`,
        buttons: [Dialog.cancelButton({ label: 'Abbrechen' }), Dialog.okButton({ label: 'Zurücksetzen' })]
      });
      if (!antwort.button.accept) {
        return;
      }
      await kontext.save();
      await schreiben(contents, kopie, await lesen(contents, kontext.path));
      await schreiben(contents, kontext.path, vorlage);
      await kontext.revert();
    };

    befehl('binfbench:sichern', 'Sichern', 'Eigene Dateien als ZIP herunterladen', sichern);
    befehl('binfbench:laden', 'Laden', 'Dateien aus einer Sicherung zurückholen', laden);
    befehl(
      'binfbench:ordner',
      eingebettet ? 'In eigenem Tab öffnen' : 'Ordner verbinden',
      eingebettet ? 'Außerhalb von Moodle öffnen' : 'Dateien laufend in einem Ordner auf dem Rechner mitspeichern',
      ordnerBefehl
    );
    befehl('binfbench:zuruecksetzen', 'Zurücksetzen', 'Geöffnete Kursdatei auf die Ausgangsfassung setzen', zuruecksetzen);

    let geplant = 0;
    contents.fileChanged.connect(() => {
      clearTimeout(geplant);
      geplant = window.setTimeout(() => void uebertragen(), 1500);
    });
    // Dateien, die Python selbst schreibt, melden sich nicht von allein.
    window.setInterval(() => void uebertragen(), 30_000);

    void app.restored.then(async () => {
      await navigator.storage?.persist?.().catch(() => false);
      if (kannOrdner()) {
        const ordner = await gemerkterOrdner().catch(() => undefined);
        if (ordner) {
          if ((await ordner.queryPermission({ mode: 'readwrite' })) === 'granted') {
            await verbinden(ordner);
          } else {
            wartend = ordner;
            ordnerKnopf('Ordner wieder verbinden', 'offen');
          }
          return;
        }
      }
      if (Date.now() - Number(localStorage.getItem(HINWEIS) ?? 0) > WOCHE) {
        localStorage.setItem(HINWEIS, String(Date.now()));
        Notification.info(
          kannOrdner()
            ? 'Deine Dateien liegen nur in diesem Browser. Mit „Ordner verbinden“ oder „Sichern“ bewahrst du sie dauerhaft auf.'
            : 'Deine Dateien liegen nur in diesem Browser. Mit „Sichern“ bewahrst du sie dauerhaft auf.',
          { autoClose: 8_000 }
        );
      }
    }).catch(console.error);
  }
};

function liste(einleitung: string, pfade: string[]): Widget {
  const widget = new Widget();
  const text = document.createElement('p');
  text.textContent = einleitung;
  const ul = document.createElement('ul');
  for (const pfad of pfade.slice(0, 10)) {
    const li = document.createElement('li');
    li.textContent = pfad;
    ul.append(li);
  }
  if (pfade.length > 10) {
    const li = document.createElement('li');
    li.textContent = `und ${pfade.length - 10} weitere`;
    ul.append(li);
  }
  widget.node.append(text, ul);
  return widget;
}

export default [plugin, ausfuehren, absturz, handy];
