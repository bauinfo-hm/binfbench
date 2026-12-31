import type { JupyterFrontEnd, JupyterFrontEndPlugin } from '@jupyterlab/application';
import { Dialog, ICommandPalette, Notification, showDialog, showErrorMessage } from '@jupyterlab/apputils';
import { IDocumentManager } from '@jupyterlab/docmanager';
import { Widget } from '@lumino/widgets';

import { Cloud, IErgebnis, STANDDATEI } from './cloud';
import { pull } from './git';
import { mitAnmeldung } from './gitlab';
import { GraphFehler, ordnerAdresse } from './graph';
import {
  abmelden, anmelden, AnmeldungNoetig, gemerktesKonto, IKonto, kannAnmelden, stillAnmelden, vorbereiten
} from './konto';

type Zustand = 'aus' | 'laeuft' | 'gesichert' | 'wartet' | 'anmelden' | 'fehler';
const TEXTE: Record<Zustand, [string, string]> = {
  aus: ['OneDrive[ verbinden]', 'Dateien in deinem OneDrive der Hochschule sichern und auf jedem Gerät weiterarbeiten'],
  laeuft: ['Wird gesichert …', 'Deine Dateien gehen gerade in dein OneDrive'],
  gesichert: ['✓ [Im OneDrive ]gesichert', 'Alle Dateien liegen auch in deinem OneDrive'],
  wartet: ['Noch nicht gesichert', 'Keine Verbindung. Deine Dateien liegen im Browser und werden später gesichert'],
  anmelden: ['Wieder anmelden', 'Die Anmeldung ist abgelaufen. Bis dahin liegen neue Änderungen nur in diesem Browser'],
  fehler: ['Nicht alles gesichert', 'Zeigt, was nicht ins OneDrive ging']
};
const MINUTE = 60_000;
/** Ein laufendes Notebook speichert alle 20 Sekunden. So oft muss es nicht ins OneDrive. */
const ABSTAND = 30_000;

export const onedrive: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:onedrive',
  description: 'Anmeldung mit dem Hochschulkonto und Sicherung im OneDrive',
  autoStart: true,
  requires: [IDocumentManager],
  optional: [ICommandPalette],
  activate: (app: JupyterFrontEnd, docs: IDocumentManager, palette: ICommandPalette | null) => {
    if (!kannAnmelden()) {
      return;
    }
    const { shell, commands } = app;
    const contents = app.serviceManager.contents;
    const eingebettet = window.self !== window.top;
    const kontexte = (pfad?: string) =>
      [...shell.widgets('main')].map(w => docs.contextForWidget(w)).filter(k => !!k && (!pfad || k.path === pfad));
    const cloud = new Cloud(contents, {
      zustand: pfad => {
        const offen = kontexte(pfad);
        return !offen.length ? 'zu' : offen.some(k => k!.model.dirty) ? 'ungespeichert' : 'offen';
      },
      neuLaden: async pfad => {
        for (const kontext of new Set(kontexte(pfad))) {
          await kontext!.revert();
        }
      }
    });

    let konto: IKonto | null = null;
    let zustand: Zustand = 'aus';
    let meldung = '';
    let zuletzt = 0;
    let letzteListe = 0;
    let probleme = new Map<string, string>();
    const gemeldet = new Set<string>();

    // ---- Knopf ---------------------------------------------------------------------
    document.body.classList.add('binf-mit-onedrive');
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.setAttribute('aria-live', 'polite');
    knopf.addEventListener('click', () => void commands.execute('binfbench:onedrive'));
    const halter = new Widget();
    halter.id = 'binf-onedrive';
    halter.node.append(knopf);
    shell.add(halter, 'top', { rank: 999 });
    const zeigen = (neu: Zustand, text = '') => {
      zustand = neu;
      meldung = text;
      const [text1, hilfe] = TEXTE[neu];
      // Auf dem Handy ist nur Platz für das Wichtigste, der Rest in Klammern verschwindet dort.
      knopf.replaceChildren(...text1.split(/[[\]]/).map((teil, i) => {
        const span = document.createElement('span');
        span.textContent = teil;
        span.className = i % 2 ? 'binf-lang' : '';
        return span;
      }));
      knopf.title = hilfe;
      knopf.setAttribute('aria-label', klar(text1));
      knopf.dataset.zustand = neu;
    };
    zeigen('aus');

    // ---- Abgleich ------------------------------------------------------------------
    const melden = (ergebnis: IErgebnis) => {
      for (const [hier, kopie] of ergebnis.doppelt) {
        Notification.warning(
          `„${hier}“ wurde auf zwei Geräten geändert. Beide Fassungen sind da: „${name(hier)}“ ist die von diesem Gerät, „${name(kopie)}“ die vom anderen.`,
          { autoClose: false }
        );
      }
      if (ergebnis.ordnerNeu) {
        Notification.info('Im OneDrive fehlten die meisten Dateien. Sie wurden von diesem Gerät neu gesichert, hier wurde nichts gelöscht.', {
          autoClose: false
        });
      }
      for (const [pfad, grund] of ergebnis.probleme) {
        if (!gemeldet.has(pfad)) {
          gemeldet.add(pfad);
          Notification.warning(`„${pfad}“ ist nicht im OneDrive gesichert. ${grund}`, { autoClose: false });
        }
      }
    };
    /** Läuft nie doppelt, auch nicht in zwei Tabs. Liefert true, wenn danach alles gesichert ist. */
    const abgleichen = async (nurLokal: boolean, ruheAbwarten = true): Promise<boolean> => {
      if (!konto) {
        return false;
      }
      try {
        const kurse: string[] = [];
        let fertig = false;
        await navigator.locks.request('binfbench-onedrive', async () => {
          for (let runde = 0; konto && runde < 4; runde++) {
            if (ruheAbwarten) {
              await ruhe();
            }
            const liste = !nurLokal || runde > 0;
            const uhr = window.setTimeout(() => zeigen('laeuft'), nurLokal ? 400 : 0);
            const ergebnis = await cloud.abgleichen(konto, !liste).finally(() => clearTimeout(uhr));
            if (liste) {
              letzteListe = Date.now();
            }
            probleme = ergebnis.probleme;
            kurse.push(...ergebnis.kurse);
            melden(ergebnis);
            if (!ergebnis.nochmal) {
              fertig = true;
              break;
            }
            await new Promise(r => setTimeout(r, 1500));
          }
        });
        if (!konto) {
          return false;
        }
        for (const ordner of kurse) {
          await mitAnmeldung(() => pull(contents, ordner, console.info)).catch(fehler =>
            Notification.warning(`Das Kursmaterial „${ordner}“ ließ sich nicht vollständig laden. ${fehler.message}`, { autoClose: 10_000 })
          );
        }
        if (fertig) {
          zuletzt = Date.now();
          zeigen(probleme.size ? 'fehler' : 'gesichert');
        } else {
          zeigen('wartet', 'Eine Datei wird gerade bearbeitet. Gleich folgt der nächste Versuch.');
          planen(10_000);
        }
        return fertig && !probleme.size;
      } catch (fehler) {
        if (!konto) {
          return false;
        }
        console.warn('OneDrive', fehler);
        if (fehler instanceof AnmeldungNoetig) {
          zeigen('anmelden');
        } else if (fehler instanceof TypeError) {
          zeigen('wartet', 'OneDrive ist gerade nicht erreichbar.');
        } else {
          zeigen('fehler', erklaeren(fehler as Error));
        }
        return false;
      }
    };
    /** Wartet, bis ein paar Sekunden nichts geschrieben wurde, zum Beispiel während ein Kurs geladen wird. */
    let letzteAenderung = 0;
    const ruhe = async () => {
      for (let i = 0; i < 10 && Date.now() - letzteAenderung < 2500; i++) {
        await new Promise(r => setTimeout(r, 1000));
      }
    };

    let uhr = 0;
    const planen = (dauer: number) => {
      clearTimeout(uhr);
      uhr = window.setTimeout(() => void abgleichen(zustand === 'gesichert'), dauer);
    };
    contents.fileChanged.connect((_, { newValue, oldValue }) => {
      const pfad = newValue?.path ?? oldValue?.path ?? '';
      if (pfad.endsWith(STANDDATEI)) {
        return;
      }
      letzteAenderung = Date.now();
      if (konto && zustand !== 'anmelden') {
        planen(Math.max(3000, zuletzt + ABSTAND - Date.now()));
      }
    });
    // Dateien, die Python selbst schreibt, melden sich nicht von allein.
    window.setInterval(() => {
      if (konto && zustand !== 'anmelden' && !document.hidden) {
        void abgleichen(zustand === 'gesichert' && Date.now() - letzteListe < 5 * MINUTE);
      }
    }, MINUTE);
    document.addEventListener('visibilitychange', () => {
      if (!konto || zustand === 'anmelden') {
        return;
      }
      if (document.hidden) {
        clearTimeout(uhr);
        void abgleichen(true, false);
      } else if (Date.now() - letzteListe > MINUTE) {
        void abgleichen(false);
      }
    });
    window.addEventListener('online', () => konto && void abgleichen(false));

    // ---- Verbinden -----------------------------------------------------------------
    const allesSpeichern = async () => {
      for (const kontext of kontexte()) {
        if (kontext!.model.dirty) {
          await kontext!.save();
        }
      }
    };
    const verbinden = async (neu: IKonto): Promise<void> => {
      const stand = await cloud.standLesen();
      if (stand && stand.konto !== neu.id) {
        const antwort = await showDialog({
          title: 'Dateien von einem anderen Konto',
          body: absaetze(
            `Auf diesem Gerät liegen Dateien, die zu ${stand.name} gehören. Du bist als ${neu.name} angemeldet.`,
            'Übernimm sie nur, wenn es deine sind.'
          ),
          buttons: [Dialog.cancelButton({ label: 'Nicht verbinden' }), Dialog.warnButton({ label: 'Es sind meine, übernehmen' })]
        });
        if (!antwort.button.accept) {
          await abmelden();
          zeigen('aus');
          return;
        }
      }
      konto = neu;
      zeigen('laeuft');
      await allesSpeichern();
      if (await abgleichen(false)) {
        Notification.success('Verbunden. Deine Dateien werden ab jetzt laufend in deinem OneDrive gesichert.', { autoClose: 6000 });
      }
    };
    const einladen = () =>
      showDialog({
        title: 'Mit deinem OneDrive verbinden',
        body: absaetze(
          'Du meldest dich mit deinem Microsoft-Konto der Hochschule an. Danach sichert die BINF Bench deine Dateien laufend in deinem OneDrive.',
          'An einem anderen Gerät klickst du wieder auf „OneDrive verbinden“ und arbeitest dort weiter.',
          'Die BINF Bench sieht nur ihren eigenen Ordner „Apps/BINF Bench“, nicht deine anderen Dateien.'
        ),
        buttons: [Dialog.cancelButton({ label: 'Abbrechen' }), Dialog.okButton({ label: 'Mit HM-Konto anmelden' })]
      });
    const trennen = async () => {
      const wahl = document.createElement('input');
      wahl.type = 'checkbox';
      const beschriftung = document.createElement('label');
      beschriftung.className = 'binf-wahl';
      beschriftung.append(wahl, 'Das ist nicht mein Gerät: meine Dateien hier entfernen, sobald alles im OneDrive ist');
      const inhalt = absaetze('Neue Änderungen werden dann nicht mehr im OneDrive gesichert. Was dort liegt, bleibt.');
      inhalt.node.append(beschriftung);
      const antwort = await showDialog({
        title: 'Abmelden?',
        body: inhalt,
        buttons: [Dialog.cancelButton({ label: 'Angemeldet bleiben' }), Dialog.okButton({ label: 'Abmelden' })]
      });
      if (!antwort.button.accept) {
        return;
      }
      await allesSpeichern();
      const gesichert = await abgleichen(false);
      if (wahl.checked && !gesichert) {
        await showDialog({
          title: 'Noch nicht abgemeldet',
          body: absaetze('Es ist noch nicht alles im OneDrive. Deshalb wurde hier nichts entfernt, und du bist noch angemeldet.', ...details()),
          buttons: [Dialog.okButton({ label: 'Verstanden' })]
        });
        return;
      }
      konto = null;
      clearTimeout(uhr);
      await abmelden();
      zeigen('aus');
      if (wahl.checked) {
        for (const widget of [...shell.widgets('main')]) {
          if (docs.contextForWidget(widget)) {
            widget.dispose();
          }
        }
        await navigator.locks.request('binfbench-onedrive', () => cloud.geraetLeeren());
        Notification.success('Abgemeldet. Deine Dateien sind im OneDrive und nicht mehr auf diesem Gerät.', { autoClose: false });
      }
    };
    const details = () => [
      ...(meldung ? [meldung] : []),
      ...[...probleme].slice(0, 5).map(([pfad, grund]) => `„${pfad}“: ${grund}`),
      ...(probleme.size > 5 ? [`und ${probleme.size - 5} weitere`] : [])
    ];
    const uebersicht = async () => {
      const uhrzeit = zuletzt ? new Date(zuletzt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
      const inhalt = absaetze(
        `Angemeldet als ${konto!.name} (${konto!.adresse}).`,
        zustand === 'gesichert' ? `Alles gesichert, zuletzt um ${uhrzeit} Uhr.` : `${klar(TEXTE[zustand][0])}${uhrzeit ? `, zuletzt erfolgreich um ${uhrzeit} Uhr` : ''}.`,
        ...details()
      );
      const link = document.createElement('a');
      link.textContent = 'Ordner im OneDrive öffnen';
      link.target = '_blank';
      link.rel = 'noopener';
      link.hidden = true;
      inhalt.node.append(link);
      void ordnerAdresse().then(url => {
        link.href = url;
        link.hidden = false;
      }, () => undefined);
      const antwort = await showDialog({
        title: 'Dein OneDrive',
        body: inhalt,
        buttons: [Dialog.cancelButton({ label: 'Schließen' }), Dialog.createButton({ label: 'Abmelden' }), Dialog.okButton({ label: 'Jetzt sichern' })]
      });
      if (antwort.button.label === 'Abmelden') {
        await trennen();
      } else if (antwort.button.accept) {
        await allesSpeichern();
        await abgleichen(false);
      }
    };

    commands.addCommand('binfbench:onedrive', {
      label: 'OneDrive verbinden',
      caption: TEXTE.aus[1],
      describedBy: { args: { type: 'object', properties: {} } },
      execute: async () => {
        try {
          if (eingebettet) {
            window.open(location.href, '_blank');
          } else if (konto && zustand !== 'anmelden') {
            await uebersicht();
          } else {
            const wieder = zustand === 'anmelden';
            if (wieder || (await einladen()).button.accept) {
              await verbinden(await anmelden(allesSpeichern, wieder));
            }
          }
        } catch (fehler) {
          if ((fehler as DOMException)?.name !== 'AbortError') {
            console.error(fehler);
            void showErrorMessage('OneDrive', erklaeren(fehler as Error));
          }
        }
      }
    });
    // Für andere Teile der Oberfläche, etwa vor dem Neuladen. Fragt nie nach und liefert true, wenn alles oben ist.
    commands.addCommand('binfbench:onedrive-sichern', {
      label: 'Ausstehende Änderungen ins OneDrive übertragen',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: () => (konto && zustand !== 'anmelden' ? abgleichen(true, false) : false)
    });
    palette?.addItem({ command: 'binfbench:onedrive', category: 'BINF Bench' });

    if (!eingebettet) {
      void app.restored.then(async () => {
        const bekannt = !!gemerktesKonto();
        if (bekannt) {
          zeigen('laeuft');
        }
        await vorbereiten();
        const wieder = await stillAnmelden();
        if (!wieder) {
          zeigen(bekannt ? 'anmelden' : 'aus');
          return;
        }
        if (bekannt && (await cloud.standLesen())?.konto === wieder.id) {
          konto = wieder;
          await abgleichen(false);
        } else {
          await verbinden(wieder); // gerade von der Anmeldeseite zurück
        }
      }).catch(fehler => {
        console.warn('OneDrive', fehler);
        zeigen(gemerktesKonto() ? 'anmelden' : 'aus');
      });
    }
  }
};

const klar = (text: string) => text.replace(/[[\]]/g, '');
const name = (pfad: string) => pfad.split('/').pop();

function erklaeren(fehler: Error): string {
  if (fehler instanceof GraphFehler) {
    if (fehler.status === 507 || fehler.code === 'quotaLimitReached') {
      return 'Dein OneDrive ist voll. Schaffe dort Platz, dann geht es weiter.';
    }
    if (fehler.status === 404) {
      return 'Dein OneDrive ist noch nicht eingerichtet. Öffne einmal office.com, klicke dort auf OneDrive und versuche es dann erneut.';
    }
    if (fehler.status === 403) {
      return `OneDrive verweigert den Zugriff. ${fehler.message}`;
    }
  }
  return fehler.message;
}

function absaetze(...texte: string[]): Widget {
  const widget = new Widget();
  widget.addClass('binf-absaetze');
  for (const text of texte) {
    const p = document.createElement('p');
    p.textContent = text;
    widget.node.append(p);
  }
  return widget;
}
