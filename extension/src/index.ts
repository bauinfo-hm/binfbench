import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { Dialog, ICommandPalette, InputDialog, Notification, showDialog, showErrorMessage } from '@jupyterlab/apputils';
import { PageConfig } from '@jupyterlab/coreutils';
import { IDocumentManager } from '@jupyterlab/docmanager';
import { ILauncher } from '@jupyterlab/launcher';
import { Widget } from '@lumino/widgets';
import { unzipSync, zipSync } from 'fflate';

import { absturz } from './absturz';
import { ansicht } from './ansicht';
import { ausfuehren } from './ausfuehren';
import { auflisten, Bytes, gleich, istEigen, lesen, mitZusatz, original, schreiben, zeitstempel } from './dateien';
import { handy } from './handy';
import { bereitstellen, MERKDATEI, nachholen, originalAusRepo, pull, unveraendert } from './git';
import { gemerktesKonto, kannAnmelden } from './konto';
import { laufwerk } from './laufwerk';
import { onedrive } from './onedrive';
import { Abgleich, Entscheidung, gemerkterOrdner, IOrdner, kannOrdner, ordnerVergessen, ordnerWaehlen } from './ordner';
import { Terminal, terminalOeffnen } from './terminal';

const HINWEIS = 'binfbench-letzte-sicherung';
const WOCHE = 7 * 24 * 60 * 60 * 1000;

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:plugin',
  description: 'Hochschulstil und Sicherung der eigenen Dateien',
  autoStart: true,
  requires: [IDocumentManager],
  optional: [ICommandPalette, ILauncher],
  activate: (app: JupyterFrontEnd, docs: IDocumentManager, palette: ICommandPalette | null, launcher: ILauncher | null) => {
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
      knopf.dataset.befehl = id;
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
        if ((await istEigen(pfad, daten)) && !(await unveraendert(contents, pfad, daten))) {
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
        .filter(([pfad]) => !pfad.endsWith('/') && !pfad.split('/').some(t => t === '..' || (t.startsWith('.') && t !== MERKDATEI)));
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
      // Unveränderte Dateien aus Repos stehen nicht in der Sicherung und kommen von dort zurück.
      for (const [pfad] of inhalt.filter(([p]) => p.endsWith(`/${MERKDATEI}`))) {
        await pull(contents, pfad.slice(0, -MERKDATEI.length - 1), console.info).catch(fehler =>
          Notification.warning(`Das Repo ließ sich nicht vollständig laden. ${fehler.message}`, { autoClose: 10_000 })
        );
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
      const vorlage = kontext
        ? (await original(kontext.path)) ?? (await originalAusRepo(contents, kontext.path).catch(() => null))
        : null;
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

    // ---- Git und Terminal ---------------------------------------------------
    let terminal: Terminal | null = null;
    const zeigeTerminal = () => {
      if (!terminal || terminal.isDisposed) {
        terminal = terminalOeffnen(app);
      } else if (terminal.parent) {
        shell.activateById(terminal.parent.id);
      }
      return terminal;
    };

    const gitRepo = async () => {
      const antwort = await InputDialog.getText({
        title: 'Git-Repo laden',
        label: 'Adresse eines öffentlichen Repos. Im Terminal macht das der Befehl „git clone <adresse>“.',
        placeholder: 'https://github.com/name/repo',
        okLabel: 'Laden',
        cancelLabel: 'Abbrechen'
      });
      if (antwort.button.accept && antwort.value?.trim()) {
        await zeigeTerminal().ausfuehren(`git clone ${antwort.value.trim()}`);
      }
    };
    /** Link aus Moodle: lab/index.html?repo=<Adresse>&datei=<Pfad im Repo> */
    const ausLink = async () => {
      const suche = new URLSearchParams(location.search);
      const repo = suche.get('repo');
      if (!repo) {
        return;
      }
      const meldungen: string[] = [];
      const id = Notification.emit('Kursmaterial wird geladen …', 'in-progress', { autoClose: false });
      try {
        const ordner = await bereitstellen(contents, repo, text => {
          meldungen.push(text);
          Notification.update({ id, message: text });
        });
        const datei = suche.get('datei');
        if (datei) {
          await nachholen(contents, ordner, datei);
          await commands.execute('docmanager:open', { path: `${ordner}/${datei}` });
        } else {
          await commands.execute('filebrowser:go-to-path', { path: ordner }).catch(() => undefined);
        }
        const wichtig = meldungen.filter(t => /^(Deine Änderungen|Nicht )/.test(t));
        Notification.update({
          id, type: wichtig.length ? 'warning' : 'success', message: wichtig.join('\n') || 'Kursmaterial ist da.', autoClose: wichtig.length ? 15_000 : 3000
        });
      } catch (fehler) {
        Notification.update({ id, type: 'error', message: `Kursmaterial nicht geladen. ${(fehler as Error).message}`, autoClose: false });
      }
    };

    befehl('binfbench:terminal', 'Terminal', 'Befehle wie git clone, ls oder python eingeben', async () => void zeigeTerminal());
    launcher?.add({ command: 'binfbench:terminal', category: 'Other', rank: 0 });
    befehl('binfbench:git', 'Git-Repo', 'Ein öffentliches Git-Repo laden', gitRepo);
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

    void app.restored.then(ausLink).catch(console.error);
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
      if (!gemerktesKonto() && Date.now() - Number(localStorage.getItem(HINWEIS) ?? 0) > WOCHE) {
        localStorage.setItem(HINWEIS, String(Date.now()));
        Notification.info(
          `Deine Dateien liegen nur in diesem Browser. Mit „${kannAnmelden() ? 'OneDrive verbinden' : 'Sichern'}“ oben rechts bewahrst du sie dauerhaft auf.`,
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

export default [plugin, ausfuehren, absturz, laufwerk, ansicht, handy, onedrive];
