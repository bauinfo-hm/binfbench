import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { Dialog, ICommandPalette, InputDialog, IWindowResolver, Notification, showDialog, showErrorMessage } from '@jupyterlab/apputils';
import { PageConfig } from '@jupyterlab/coreutils';
import { IDocumentManager } from '@jupyterlab/docmanager';
import { ILauncher } from '@jupyterlab/launcher';
import { IStateDB } from '@jupyterlab/statedb';
import { type LabIcon, terminalIcon } from '@jupyterlab/ui-components';
import { CommandRegistry } from '@lumino/commands';
import { Widget } from '@lumino/widgets';
import { unzipSync, zipSync } from 'fflate';

import { absturz } from './absturz';
import { ansicht } from './ansicht';
import { appPlugin, binfApp } from './app';
import { design } from './design';
import { rechtliches } from './rechtliches';
import { symboleBereitstellen } from './symbole';
import { ausfuehren } from './ausfuehren';
import { auflisten, Bytes, gleich, istEigen, lesen, mitZusatz, original, schreiben, zeitstempel } from './dateien';
import { handy } from './handy';
import { ausZip, bereitstellen, finden, MERKDATEI, nachholen, ohneHuelle, originalAusRepo, passtZu, pull, quelle, unveraendert, zusammenfuehren } from './git';
import { gemerktesKonto, kannAnmelden } from './konto';
import { laufwerk } from './laufwerk';
import { onedrive } from './onedrive';
import { abmelden, angemeldet, AnmeldungNoetig, mitAnmeldung } from './gitlab';
import { geladen, type IKurs, kurse } from './kurse';
import { bauen, hinweis, letzteAntwort, NichtErreichbar } from './netz';
import { Abgleich, Entscheidung, gemerkterOrdner, IOrdner, kannOrdner, ordnerVergessen, ordnerWaehlen } from './ordner';
import { versionshinweis } from './version';
import { vertrauen } from './vertrauen';
import { Terminal, terminalOeffnen } from './terminal';

const HINWEIS = 'binfbench-letzte-sicherung';
const WOCHE = 7 * 24 * 60 * 60 * 1000;

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:plugin',
  description: 'Hochschulstil und Sicherung der eigenen Dateien',
  autoStart: true,
  requires: [IDocumentManager],
  optional: [ICommandPalette, ILauncher, IStateDB, IWindowResolver],
  activate: (app: JupyterFrontEnd, docs: IDocumentManager, palette: ICommandPalette | null, launcher: ILauncher | null, zustand: IStateDB | null, fenster: IWindowResolver | null) => {
    symboleBereitstellen();
    tastenAufDeutsch();
    void app.restored.then(() => {
      const sprung = document.querySelector('#jp-skiplink a');
      if (sprung) {
        sprung.textContent = 'Zum Inhalt springen'; // im Kern fest auf Englisch
      }
    });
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
    link.setAttribute('aria-label', 'BINF Bench, zur Kursübersicht');
    link.innerHTML = `<img src="${PageConfig.getBaseUrl()}logo.svg" alt="">BINF&nbsp;Bench`;
    shell.add(marke, 'top', { rank: 0 });

    const leiste = new Widget();
    leiste.id = 'binf-leiste';
    shell.add(leiste, 'top', { rank: 1000 });

    const knoepfe = new Map<string, HTMLButtonElement>();
    const befehl = (id: string, text: string, hilfe: string, tun: () => Promise<void>, icon?: LabIcon, name: () => string = () => text) => {
      commands.addCommand(id, {
        label: name,
        caption: hilfe,
        icon,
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
          if (kontext.model.dirty) {
            throw new Error(`„${kontext.path}“ ist noch nicht gespeichert.`);
          }
        }
      }
    };
    const tabsMerken = async () => {
      if (zustand && fenster) {
        const id = fenster.name;
        await app.serviceManager.workspaces.save(id, { data: (await zustand.toJSON()) as never, metadata: { id } });
      }
    };
    versionshinweis(app, docs, tabsMerken, async () => {
      await allesSpeichern();
      await abgleich?.ausgeben();
    });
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
      const name = `BINF-Sicherung_${zeitstempel()}.zip`;
      const zip = new File([zipSync(inhalt)], name, { type: 'application/zip' });
      // In der App auf iPhone und iPad gibt es keine Downloads. Dort bietet das System an, die Datei zu speichern oder zu schicken.
      if (binfApp?.installiert() && binfApp.eigenerSpeicher() && navigator.canShare?.({ files: [zip] })) {
        const geteilt = await navigator.share({ files: [zip] }).then(() => true, fehler => {
          if (fehler?.name === 'AbortError') {
            throw fehler; // abgebrochen, also auch nicht gesichert
          }
          return false;
        });
        if (geteilt) {
          localStorage.setItem(HINWEIS, String(Date.now()));
          return;
        }
      }
      const url = URL.createObjectURL(zip);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      localStorage.setItem(HINWEIS, String(Date.now()));
      Notification.success(`Sicherung mit ${anzahl} Datei(en) heruntergeladen.`, { autoClose: 5000 });
    };

    const hatEigene = async () => {
      for (const { pfad } of await auflisten(contents)) {
        const daten = await lesen(contents, pfad);
        if ((await istEigen(pfad, daten)) && !(await unveraendert(contents, pfad, daten))) {
          return true;
        }
      }
      return false;
    };

    /** Lässt ein ZIP auswählen und liest es ohne versteckte Dateien. */
    const zipWaehlen = async (): Promise<Record<string, Bytes> | null> => {
      const feld = document.createElement('input');
      feld.type = 'file';
      feld.accept = '.zip';
      const datei = await new Promise<File | null>(fertig => {
        feld.addEventListener('change', () => fertig(feld.files?.[0] ?? null));
        feld.addEventListener('cancel', () => fertig(null));
        feld.click();
      });
      if (!datei) {
        return null;
      }
      let alles: Record<string, Bytes>;
      try {
        alles = unzipSync(new Uint8Array(await datei.arrayBuffer())) as Record<string, Bytes>;
      } catch {
        throw new Error(`„${datei.name}“ ist kein lesbares ZIP. Lade es noch einmal herunter und öffne es hier, ohne es vorher zu entpacken.`);
      }
      return Object.fromEntries(
        Object.entries(alles).filter(([pfad]) =>
          !pfad.endsWith('/') && !pfad.startsWith('__MACOSX/') &&
          !pfad.split('/').some(t => t === '..' || (t.startsWith('.') && t !== MERKDATEI)))
      );
    };
    const laden = async () => {
      const zip = await zipWaehlen();
      if (!zip) {
        return;
      }
      await allesSpeichern();
      // Das ZIP eines Kurses gehört in den Kursordner und nicht in einen zweiten daneben.
      const { huelle } = ohneHuelle(zip);
      const kurs = zip[`${huelle}/${MERKDATEI}`] ? undefined : (await kurse()).find(k => passtZu(huelle, k.repo));
      if (kurs) {
        await kursAusZip(kurs.repo, kurs.name, kurs.start, zip);
        return;
      }
      const inhalt = Object.entries(zip);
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
      Notification.dismiss(erinnerung);
      Notification.success(`Verbunden. Deine Dateien werden im Ordner „${ordner.name}“ mitgespeichert.`, { autoClose: 6000 });
    };
    /** Der Browser gibt einen gemerkten Ordner oft erst nach einem Klick wieder frei. */
    let erinnerung = '';
    const erinnern = (ordner: IOrdner) => {
      wartend = ordner;
      ordnerKnopf('Ordner wieder verbinden', 'offen');
      erinnerung = Notification.info(`Mit dem Ordner „${ordner.name}“ weiterarbeiten? Dann hast du hier den neuesten Stand.`, {
        autoClose: false,
        actions: [{ label: 'Verbinden', displayType: 'accent', callback: () => void commands.execute('binfbench:ordner') }]
      });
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
      await sicherungWaehlen();
    };
    const sicherungWaehlen = async () => {
      const antwort = await showDialog({
        title: 'Wo möchtest du sichern?',
        body: onedriveAnleitung(),
        buttons: [
          Dialog.cancelButton({ label: 'Abbrechen' }),
          Dialog.cancelButton({ label: 'Nur als ZIP herunterladen' }),
          Dialog.okButton({ label: 'OneDrive-Ordner wählen' })
        ]
      });
      if (antwort.button.label === 'Nur als ZIP herunterladen') {
        await sichern();
      } else if (antwort.button.accept && antwort.button.label === 'OneDrive-Ordner wählen') {
        await verbinden(await ordnerWaehlen());
      }
    };
    /** Der Knopf „Sichern“: in den Ordner, wenn einer verbunden ist, sonst nach Wahl. Ohne Ordnerzugriff bleibt das ZIP. */
    const sichernKnopf = async () => {
      if (!kannOrdner() || kannAnmelden()) {
        return sichern();
      }
      if (!abgleich) {
        return ordnerBefehl();
      }
      await allesSpeichern();
      await uebertragen();
      if (abgleich) {
        Notification.success('Alles liegt in deinem Ordner „BINF-Bench“. Schalte den Computer erst aus, wenn OneDrive fertig hochgeladen hat.', {
          autoClose: 8000,
          actions: [{ label: 'Auch als ZIP', callback: () => void commands.execute('binfbench:zip') }]
        });
      }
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
    const kopienAufloesen = async (name: string, ordner: string, kopien: string[]) => {
      try {
        await allesSpeichern();
        for (const widget of [...shell.widgets('main')]) {
          const pfad = docs.contextForWidget(widget)?.path;
          if (pfad && kopien.some(k => pfad.startsWith(`${k}/`))) {
            widget.close();
          }
        }
        const uebernommen: string[] = [];
        for (const kopie of kopien) {
          uebernommen.push(...(await zusammenfuehren(contents, ordner, kopie)));
        }
        for (const widget of [...shell.widgets('main')]) {
          const kontext = docs.contextForWidget(widget);
          if (kontext && uebernommen.includes(kontext.path)) {
            await kontext.revert();
          }
        }
        await commands.execute('filebrowser:go-to-path', { path: ordner, dontShowBrowser: true }).catch(() => undefined);
        Notification.success(
          `${name} liegt jetzt nur noch in „${ordner}“.${uebernommen.length ? ` Übernommen: ${uebernommen.join(', ')}` : ''}`,
          { autoClose: 10_000 }
        );
      } catch (fehler) {
        console.error(fehler);
        void showErrorMessage('Nicht zusammengeführt', fehler as Error);
      }
    };
    const nachgeladen = async (geschrieben: string[]) => {
      for (const widget of [...shell.widgets('main')]) {
        const kontext = docs.contextForWidget(widget);
        if (kontext && geschrieben.includes(kontext.path)) {
          await kontext.revert();
        }
      }
    };
    /** Kursmaterial aus einem ZIP, für den Fall, dass der Server mit dem Kurs nicht erreichbar ist */
    const kursAusZip = async (repo: string, name: string, start?: string | null, zip?: Record<string, Bytes> | null) => {
      zip ??= await zipWaehlen();
      if (!zip) {
        return;
      }
      const { huelle, inhalt } = ohneHuelle(zip);
      if (!passtZu(huelle, repo) && !(start && inhalt[start])) {
        throw new Error(`In diesem ZIP liegt nicht das Material von „${name}“.`);
      }
      await allesSpeichern();
      const wichtig: string[] = [];
      const { ordner, geschrieben } = await ausZip(contents, repo, inhalt, text => {
        if (/^(Deine Änderungen|Nicht )/.test(text)) {
          wichtig.push(text);
        }
      });
      await nachgeladen(geschrieben);
      if (start && inhalt[start]) {
        await commands.execute('docmanager:open', { path: `${ordner}/${start}` });
      }
      await commands.execute('filebrowser:go-to-path', { path: ordner, dontShowBrowser: true }).catch(() => undefined);
      Notification.emit([`${name} ist da.`, ...wichtig].join('\n'), wichtig.length ? 'warning' : 'success', {
        autoClose: wichtig.length ? 15_000 : 5000
      });
    };
    /** Sagt, warum ein Kurs nicht geladen ist und wie es weitergeht. */
    const nichtGeladen = async (fehler: Error, repo: string, name: string, datei?: string | null) => {
      const suche = 'binfbench:fehlersuche'; // eigene Erweiterung, lässt sich abschalten
      const suchbar = commands.hasCommand(suche) && commands.isVisible(suche);
      const links = fehler instanceof NichtErreichbar ? hinweis(fehler.host).links : [];
      const antwort = await showDialog({
        title: `${name} ist noch nicht geladen`,
        body: new Widget({
          node: bauen(
            [
              ...(fehler instanceof NichtErreichbar ? fehler.absaetze : [fehler.message]),
              'Hast du das Kursmaterial als ZIP bekommen, kannst du es auch hier öffnen.'
            ],
            [],
            links
          )
        }),
        buttons: [
          Dialog.cancelButton({ label: 'Schließen' }),
          ...(suchbar ? [Dialog.createButton({ label: 'Fehler suchen', className: 'jp-mod-reject' })] : []),
          Dialog.createButton({ label: 'ZIP öffnen', className: 'jp-mod-reject' }),
          Dialog.okButton({ label: 'Noch einmal' })
        ]
      });
      if (antwort.button.label === 'Noch einmal') {
        await materialLaden(repo, name, datei);
      } else if (antwort.button.label === 'Fehler suchen') {
        await commands.execute(suche, { thema: 'kurs', meldung: fehler.message });
      } else if (antwort.button.label === 'ZIP öffnen') {
        await kursAusZip(repo, name, datei).catch(f => nichtGeladen(f as Error, repo, name, datei));
      }
    };
    /** Lädt ein Repo oder aktualisiert es. Geöffnete Dateien zeigen danach die neue Fassung. */
    const materialLaden = async (repo: string, name: string, datei?: string | null, leise = false): Promise<void> => {
      const wichtig = new Set<string>();
      const id = leise ? '' : Notification.emit(`${name} wird geladen …`, 'in-progress', { autoClose: false });
      let weiter = Date.now();
      const melden = (text: string) => {
        weiter = Date.now();
        if (/^(Deine Änderungen|Nicht )/.test(text)) {
          wichtig.add(text);
        } else if (id) {
          Notification.update({ id, message: text });
        }
      };
      // Woran es auch liegt: Kommt nichts mehr voran, steht das in der Meldung.
      const wache = window.setInterval(() => {
        if (!id || document.querySelector('.jp-Dialog')) {
          weiter = Date.now(); // ein Fenster wartet auf eine Antwort
          return;
        }
        const still = Date.now() - Math.max(weiter, letzteAntwort());
        if (still > 60_000) {
          clearInterval(wache);
          Notification.update({
            id, type: 'error', autoClose: false,
            message: `${name}: Seit einer Minute geht es nicht weiter. Lade die Seite neu und versuch es noch einmal.`,
            actions: [{ label: 'Seite neu laden', callback: () => location.reload() }]
          });
        } else if (still > 5000) {
          Notification.update({ id, message: `${name}: Das dauert länger als sonst. Einen Moment noch …` });
        }
      }, 1000);
      try {
        await allesSpeichern();
        let rest: Promise<void> | null = null;
        const holen = (nurVorhandenes = false) => bereitstellen(contents, repo, melden, r => (rest = r), nurVorhandenes);
        const { ordner, neu, geschrieben, kopien } = await (leise
          ? holen()
          : mitAnmeldung(() => holen()).catch(fehler => {
              if (!(fehler instanceof AnmeldungNoetig)) {
                throw fehler;
              }
              // Wer sich gerade nicht anmelden will, arbeitet mit dem geladenen Stand weiter.
              wichtig.add('Nicht aktualisiert, weil du nicht angemeldet bist.');
              return holen(true);
            }));
        await nachgeladen(geschrieben);
        if (datei) {
          await nachholen(contents, ordner, datei);
          await commands.execute('docmanager:open', { path: `${ordner}/${datei}` });
        }
        if (!leise) {
          await commands.execute('filebrowser:go-to-path', { path: ordner, dontShowBrowser: true }).catch(() => undefined);
        }
        const text = [
          neu ? `${name} ist da.` : geschrieben.length ? `${name} ist aktualisiert.` : leise ? '' : `${name} ist auf dem neuesten Stand.`,
          ...wichtig,
          rest ? 'Große Dateien laden im Hintergrund weiter.' : ''
        ].filter(Boolean).join('\n');
        const art = wichtig.size ? 'warning' : 'success';
        const optionen = { autoClose: wichtig.size ? 15_000 : 5000 };
        if (id) {
          Notification.update({ id, type: art, message: text, ...optionen });
        } else if (text) {
          Notification.emit(text, art, optionen);
        }
        void (rest as Promise<void> | null)?.catch(console.error);
        if (kopien.length) {
          Notification.warning(
            `${name} liegt mehrfach hier: ${[ordner, ...kopien].join(', ')}. Zusammengeführt bleibt nur „${ordner}“, deine Änderungen kommen mit.`,
            { autoClose: false, actions: [{ label: 'Zusammenführen', callback: () => void kopienAufloesen(name, ordner, kopien) }] }
          );
        }
      } catch (fehler) {
        if (leise) {
          console.warn(fehler);
        } else {
          console.error(fehler);
          clearInterval(wache);
          Notification.dismiss(id);
          void nichtGeladen(fehler as Error, repo, name, datei);
        }
      } finally {
        clearInterval(wache);
      }
    };
    /** Einen Link kann jeder schreiben. Was nicht zu den Kursen gehört und noch nicht da ist, kommt erst nach einem Ja. */
    const darfLaden = async (repo: string, alle: IKurs[]): Promise<boolean> => {
      let url: string;
      try {
        ({ url } = quelle(repo));
      } catch {
        return true; // Die Fehlermeldung kommt beim Laden.
      }
      if (alle.some(k => quelle(k.repo).url.toLowerCase() === url.toLowerCase()) || (await finden(contents, repo)).length) {
        return true;
      }
      const antwort = await showDialog({
        title: 'Material aus diesem Link laden?',
        body: new Widget({
          node: bauen([
            `Es kommt von ${url.replace(/^https?:\/\//, '')} und gehört nicht zu den Kursen auf der Startseite.`,
            'Lade es nur, wenn du weißt, von wem der Link stammt.'
          ])
        }),
        buttons: [Dialog.cancelButton({ label: 'Abbrechen' }), Dialog.okButton({ label: 'Laden' })]
      });
      return antwort.button.accept;
    };
    /** Links aus Moodle: ?kurs=<id aus kurse.json> oder ?repo=<Adresse>, dazu &datei=<Pfad im Repo> */
    const ausLink = async () => {
      const suche = new URLSearchParams(location.search);
      const alle = await kurse();
      const kurs = alle.find(k => k.id === suche.get('kurs'));
      const repo = suche.get('repo') ?? kurs?.repo;
      if (repo && !(await darfLaden(repo, alle))) {
        Notification.info('Der Link wurde nicht geladen.', { autoClose: 5000 });
      } else if (repo) {
        await materialLaden(repo, kurs?.repo === repo ? kurs.name : 'Kursmaterial', suche.get('datei') ?? kurs?.start);
      } else if (suche.get('kurs')) {
        Notification.error(`Den Kurs „${suche.get('kurs')}“ gibt es hier nicht. Wähle auf der Startseite einen aus.`, { autoClose: false });
      }
      // Schon geladene Kurse still auf den neuen Stand bringen
      for (const k of alle) {
        if (k.repo !== repo && (await geladen(contents, k))) {
          await materialLaden(k.repo, k.name, null, true);
        }
      }
    };
    commands.addCommand('binfbench:gitlab-abmelden', {
      label: 'Vom LRZ-GitLab abmelden',
      isVisible: () => angemeldet(),
      describedBy: { args: { type: 'object', properties: {} } },
      execute: async () => {
        await abmelden();
        Notification.success('Du bist abgemeldet. Geladene Kurse bleiben auf diesem Gerät.', { autoClose: 5000 });
      }
    });
    palette?.addItem({ command: 'binfbench:gitlab-abmelden', category: 'BINF Bench' });
    commands.addCommand('binfbench:kurs', {
      label: 'Kurs öffnen',
      describedBy: { args: { type: 'object', properties: { id: { type: 'string' } } } },
      execute: async args => {
        const kurs = (await kurse()).find(k => k.id === args.id);
        if (kurs) {
          await materialLaden(kurs.repo, kurs.name, kurs.start);
        }
      }
    });

    commands.addCommand('binfbench:kurs-zip', {
      label: 'Kursmaterial aus ZIP öffnen',
      describedBy: { args: { type: 'object', properties: { id: { type: 'string' } } } },
      execute: async args => {
        const alle = await kurse();
        const kurs = alle.find(k => k.id === args.id) ?? alle[0];
        if (kurs) {
          await kursAusZip(kurs.repo, kurs.name, kurs.start).catch(f => nichtGeladen(f as Error, kurs.repo, kurs.name, kurs.start));
        }
      }
    });

    befehl('binfbench:terminal', 'Terminal', 'Befehle wie git clone, ls oder python eingeben', async () => void zeigeTerminal(), terminalIcon);
    launcher?.add({ command: 'binfbench:terminal', category: 'Andere', rank: 0 });
    befehl('binfbench:git', 'Git-Repo', 'Ein öffentliches Git-Repo laden', gitRepo);
    const mitWahl = kannOrdner() && !kannAnmelden();
    befehl('binfbench:sichern', 'Sichern', mitWahl ? 'Im OneDrive oder als ZIP sichern' : 'Eigene Dateien als ZIP herunterladen', sichernKnopf);
    commands.addCommand('binfbench:zip', {
      label: 'Sicherung als ZIP herunterladen',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: () => sichern().catch(fehler => void showErrorMessage('Sichern', fehler as Error))
    });
    befehl('binfbench:laden', 'Laden', 'Dateien aus einer Sicherung zurückholen', laden);
    befehl(
      'binfbench:ordner',
      eingebettet ? 'In eigenem Tab öffnen' : 'Ordner verbinden',
      eingebettet ? 'Außerhalb von Moodle öffnen' : 'Dateien laufend in einem Ordner auf dem Rechner mitspeichern',
      ordnerBefehl,
      undefined,
      () => (eingebettet ? 'In eigenem Tab öffnen' : abgleich ? 'Ordner trennen …' : wartend ? 'Ordner wieder verbinden' : 'OneDrive oder Ordner verbinden …')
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
            erinnern(ordner);
          }
          return;
        }
      }
      if (!gemerktesKonto() && Date.now() - Number(localStorage.getItem(HINWEIS) ?? 0) > WOCHE && (await hatEigene())) {
        localStorage.setItem(HINWEIS, String(Date.now()));
        Notification.info(
          `Deine Dateien liegen nur in ${binfApp?.installiert() ? 'dieser App' : 'diesem Browser'}. Mit „${kannAnmelden() ? 'OneDrive verbinden' : 'Sichern'}“ oben rechts bewahrst du sie dauerhaft auf.`,
          { autoClose: 8_000 }
        );
      }
    }).catch(console.error);
  }
};

/** „Strg+C“ statt „Ctrl+C“ in Menüs und Hinweisen */
function tastenAufDeutsch(): void {
  const vorher = CommandRegistry.formatKeystroke;
  const namen: Record<string, string> = { Ctrl: 'Strg', Shift: 'Umschalt', Delete: 'Entf', Del: 'Entf', Escape: 'Esc', Space: 'Leertaste' };
  CommandRegistry.formatKeystroke = taste =>
    vorher(taste).replace(/\b(Ctrl|Shift|Delete|Del|Escape|Space)\b/g, wort => namen[wort]);
}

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

/** Erklärt vor dem Auswahlfenster des Browsers, was dort zu tun ist. */
function onedriveAnleitung(): Widget {
  const widget = new Widget();
  widget.addClass('binf-anleitung');
  widget.node.innerHTML = `
    <p><strong>Im OneDrive</strong> werden deine Dateien ab jetzt laufend mitgespeichert. An einem anderen Computer wählst du dort denselben Ordner und arbeitest weiter.</p>
    <ol>
      <li>Auf diesem Computer muss OneDrive eingerichtet sein. Du erkennst es am Ordner „OneDrive“ im Explorer oder Finder.</li>
      <li>Klicke unten auf „OneDrive-Ordner wählen“ und wähle diesen Ordner aus.</li>
      <li>Erlaube dem Browser, Dateien darin zu bearbeiten. Es entsteht ein Ordner „BINF-Bench“, nur dieser wird benutzt.</li>
    </ol>
    <p><strong>Kein OneDrive da?</strong> Dann sichere als ZIP. Auf einem anderen Gerät holst du es mit „Sicherung laden“ zurück.</p>`;
  return widget;
}

export default [vertrauen, plugin, ausfuehren, absturz, laufwerk, ansicht, design, handy, onedrive, rechtliches, appPlugin];
