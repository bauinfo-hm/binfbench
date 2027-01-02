import { ILabShell, type JupyterFrontEnd, type JupyterFrontEndPlugin } from '@jupyterlab/application';
import { binfApp } from './app';
import { WORKSHOP } from './bereich';
import { geladen, kurse, workshops } from './kurse';
import { type Symbol, symbol } from './symbole';
import { MainAreaWidget, Notification } from '@jupyterlab/apputils';
import { INotebookTracker, NotebookPanel } from '@jupyterlab/notebook';
import { CommandRegistry } from '@lumino/commands';
import { MessageLoop } from '@lumino/messaging';
import { BoxLayout, Menu, Widget } from '@lumino/widgets';

import { kannAnmelden } from './konto';
import { kannOrdner } from './ordner';

type Ansicht = 'einfach' | 'experte';
const MERKER = 'binfbench-ansicht';

/** Knöpfe, die nur zum Notebook gehören. Sie erscheinen nur, wenn es den Befehl gibt. */
const HELFER: { befehl: string; zeichen: Symbol; text: string; hilfe: string }[] = [
  // Diesen Befehl gibt es nur in den Workshops.
  { befehl: 'binfbench-workshop:parcours', zeichen: 'strecke', text: 'Parcours', hilfe: 'Zeigt das Fenster mit Strecke und virtuellem Rover' },
  { befehl: 'binfbench-workshop:roboter', zeichen: 'roboter', text: 'Roboter', hilfe: 'Zeigt den echten Roboter: verbinden, zusehen, steuern' },
  { befehl: 'binfbench:bloecke', zeichen: 'bloecke', text: 'Blöcke', hilfe: 'Mit Blöcken statt mit Text programmieren' },
  { befehl: 'binfbench-editor:debuggen', zeichen: 'schritt', text: 'Schrittweise', hilfe: 'Führt die gewählte Zelle Zeile für Zeile aus und zeigt, was sich ändert' }
];

/** Seitenleisten für jedes Dokument. Die Knöpfe dafür stehen oben und schalten sie ein und aus. */
const LEISTEN: { befehl: string; leiste: string; zeichen: Symbol; text: string; hilfe: string; nurNotebook?: string }[] = [
  { befehl: 'binfbench-lektion:live-zeigen', leiste: 'binf-live-leiste', zeichen: 'live', text: 'Live', hilfe: 'Live-Runde in der Vorlesung: abstimmen, mitmachen und Rückmeldung geben' },
  { befehl: 'binfbench-ki:fragen', leiste: 'binf-ki-leiste', zeichen: 'fragen', text: 'Fragen', hilfe: 'KI fragen: erklären lassen, Tipp holen, gemeinsam bauen' },
  {
    befehl: 'binfbench-editor:variablen', leiste: 'binf-werkbank', zeichen: 'variablen', text: 'Variablen', hilfe: 'Zeigt alle Variablen mit ihrem Wert',
    nurNotebook: 'Variablen gibt es nur in Python-Notebooks. Öffne zuerst eins.'
  },
  { befehl: 'binfbench:fehlersuche', leiste: 'binf-hilfe', zeichen: 'hilfe', text: 'Hilfe', hilfe: 'Etwas klappt nicht? Hier findest du Schritt für Schritt heraus, woran es liegt' }
];

const MEHR: [string, string][] = [
  ['binfbench:app', 'Als App installieren …'],
  ['binfbench:fehlersuche', 'Hilfe bei Problemen'],
  ['binfbench:feedback', 'Feedback geben …'],
  ['binfbench:fehlersuche-schalter', ''], // nennt sich je nach Stand selbst
  ['docmanager:download', 'Diese Datei herunterladen'],
  ...(kannAnmelden() ? [['binfbench:sichern', 'Sicherung als ZIP herunterladen'] as [string, string]] : []),
  ['binfbench:laden', 'Sicherung laden …'],
  ['binfbench-sql:neu', 'Neue SQL-Datei'],
  ['binfbench:ordner', ''],
  ['binfbench-lektion:live', ''], // nennt sich je nach Stand selbst
  ['binfbench-lektion:erstellen', ''],
  ['binfbench:app-alles', 'Alle Pakete für unterwegs laden'],
  ['binfbench:git', 'Kursmaterial aus einem Git-Repo laden …'],
  ['binfbench:zuruecksetzen', 'Diese Aufgabe zurücksetzen …'],
  ['binfbench:terminal', 'Terminal öffnen'],
  ['binfbench:gitlab-abmelden', 'Vom LRZ-GitLab abmelden'],
  ['binfbench:ansicht', 'Zur Expertenansicht wechseln'], // nur auf dem Handy, sonst steht der Knopf daneben
  ['binfbench-lektion:dozent', ''], // nennt sich je nach Stand selbst
  ['binfbench:impressum', 'Impressum und Datenschutz']
];

/** Auf dem Handy führt der Punkt nur zu dem Hinweis, dass es dort nicht geht. */
const ohneOrdner = () => window.self === window.top && !kannOrdner() && document.body.classList.contains('binf-klein');

function knopf(text: string, hilfe: string, tun: () => unknown, klasse = '', zeichen?: Symbol): HTMLButtonElement {
  const k = document.createElement('button');
  k.type = 'button';
  if (zeichen) {
    const wort = document.createElement('span');
    // Wo wenig Platz ist, reicht das erste Wort: „Alle“ statt „Alle ausführen“.
    const [erstes, ...rest] = text.split(' ');
    const ende = document.createElement('span');
    ende.className = 'binf-lang';
    ende.textContent = rest.length ? ` ${rest.join(' ')}` : '';
    wort.append(erstes, ende);
    k.append(symbol(zeichen), wort);
    k.setAttribute('aria-label', text);
  } else {
    k.textContent = text;
  }
  k.title = hilfe;
  k.className = klasse;
  k.addEventListener('click', () => void tun());
  return k;
}

function trenner(): HTMLElement {
  const strich = document.createElement('span');
  strich.className = 'binf-trenner';
  return strich;
}

/** Knopfleiste über dem Notebook in der einfachen Ansicht. */
class NotebookLeiste extends Widget {
  constructor(app: JupyterFrontEnd, shell: ILabShell, panel: NotebookPanel) {
    super();
    this.addClass('binf-notebookleiste');
    const befehl = async (...ids: string[]) => {
      shell.activateById(panel.id);
      for (const id of ids) {
        await app.commands.execute(id);
      }
    };
    const stand = document.createElement('span');
    stand.className = 'binf-stand';
    stand.setAttribute('role', 'status');

    this.node.append(
      knopf('Ausführen', 'Führt die gewählte Zelle aus (Umschalt+Enter)', () => befehl('notebook:run-cell-and-select-next'), 'binf-haupt', 'ausfuehren'),
      knopf('Alle ausführen', 'Führt alle Zellen von oben nach unten aus', () => befehl('notebook:run-all-cells'), '', 'alle'),
      trenner(),
      knopf('Code', 'Fügt darunter eine Zelle für Python ein', () => befehl('notebook:insert-cell-below', 'notebook:enter-edit-mode'), '', 'code'),
      knopf('Text', 'Fügt darunter eine Zelle für Notizen ein', () =>
        befehl('notebook:insert-cell-below', 'notebook:change-cell-to-markdown', 'notebook:enter-edit-mode'), '', 'text'),
      trenner()
    );
    for (const { befehl: id, zeichen, text, hilfe } of HELFER) {
      // Neben dem Parcours ist wenig Platz, und für den Rover gibt es keine Blöcke.
      if (app.commands.hasCommand(id) && !(WORKSHOP && id === 'binfbench:bloecke')) {
        this.node.append(knopf(text, hilfe, () => befehl(id), '', zeichen));
      }
    }
    const rechts = document.createElement('div');
    rechts.className = 'binf-rechts';
    rechts.append(stand, knopf('Neustart', 'Bricht laufende Zellen ab und leert alle Variablen', () => befehl('notebook:restart-kernel'), '', 'neustart'));
    this.node.append(rechts);

    const zeigen = () => {
      const kernel = panel.sessionContext.session?.kernel;
      const art = !kernel || ['unknown', 'starting', 'restarting', 'autorestarting'].includes(kernel.status)
        ? 'startet' : kernel.status === 'busy' ? 'rechnet' : kernel.status === 'dead' ? 'beendet' : 'bereit';
      stand.dataset.stand = art;
      stand.innerHTML = `<span>Python </span>${art}${art === 'startet' || art === 'rechnet' ? ' …' : ''}`;
    };
    panel.sessionContext.statusChanged.connect(zeigen, this);
    panel.sessionContext.kernelChanged.connect(zeigen, this);
    zeigen();
    void panel.context.ready.then(() => {
      if (panel.isDisposed || !panel.context.model.getMetadata('binf_sql')) {
        return;
      }
      // Lektionen in SQL haben eine Datenbank statt Python. Blöcke, Neustart und der Stand von Python entfallen.
      this.node.replaceChildren(
        knopf('Ausführen', 'Führt das SQL aus, in dem der Cursor steht (Umschalt+Enter)', () => befehl('notebook:run-cell-and-select-next'), 'binf-haupt', 'ausfuehren'),
        trenner(),
        knopf('SQL', 'Fügt darunter ein leeres Feld für SQL ein', () => befehl('notebook:insert-cell-below', 'notebook:enter-edit-mode'), '', 'code'),
        knopf('Text', 'Fügt darunter ein Feld für Notizen ein', () =>
          befehl('notebook:insert-cell-below', 'notebook:change-cell-to-markdown', 'notebook:enter-edit-mode'), '', 'text')
      );
    });
  }
}

/** Ergänzt eine Karte um Fach, Person, Zugang und die Zeile, die sagt, was der Klick tut. */
function beschriften(k: HTMLElement, angaben: [klasse: string, text?: string][], weiter: string): void {
  for (const [klasse, text] of angaben) {
    if (text) {
      const teil = document.createElement('span');
      teil.className = klasse;
      teil.textContent = text;
      klasse === 'binf-fach' ? k.prepend(teil) : klasse === 'binf-von' ? k.querySelector('strong')!.after(teil) : k.append(teil);
    }
  }
  const zeile = document.createElement('em');
  zeile.textContent = weiter;
  k.append(zeile);
}

/** Ersetzt in der einfachen Ansicht den Starter von Jupyter. */
class Start extends Widget {
  private zeigen: () => Promise<void> = async () => undefined;

  protected onAfterShow(): void {
    void this.zeigen();
  }

  constructor(app: JupyterFrontEnd) {
    super();
    this.addClass('binf-start');
    const titel = document.createElement('h1');
    titel.textContent = 'Was möchtest du tun?';
    const liste = document.createElement('div');
    const kursteil = document.createElement('section');
    kursteil.hidden = true;
    const kurstitel = document.createElement('h2');
    kurstitel.textContent = WORKSHOP ? 'Robotik' : 'Wähle deinen Kurs';
    const kursliste = document.createElement('div');
    kursteil.append(kurstitel, kursliste);
    const karte = (text: string, hilfe: string, id: string, args = {}, wohin = liste) => {
      if (!app.commands.hasCommand(id)) {
        return null;
      }
      const k = knopf('', '', () => app.commands.execute(id, args));
      const kopf = document.createElement('strong');
      kopf.textContent = text;
      const zeile = document.createElement('span');
      zeile.textContent = hilfe;
      k.append(kopf, zeile);
      wohin.append(k);
      return k;
    };
    karte('Mit HM-Konto weiterarbeiten', 'Holt deine Dateien aus dem OneDrive auf dieses Gerät.', 'binfbench:onedrive');
    karte('Einführung öffnen', 'Zeigt, wie ein Notebook funktioniert.', 'docmanager:open', { path: 'Willkommen.ipynb' });
    karte('Neues Notebook', 'Ein leeres Blatt für Code und Notizen.', 'notebook:create-new', { kernelName: 'python' });
    if (!WORKSHOP) {
      karte('Mit Blöcken programmieren', 'Bausteine zusammenstecken und den Python-Code dazu sehen.', 'binfbench:bloecke');
      karte('SQL und Datenbanken', 'Tabellen anlegen, ansehen und mit SQL abfragen.', 'binfbench-sql:neu');
    }
    karte('Datei öffnen', 'Notebook, Datenbank oder IFC-Modell von deinem Rechner.', 'binfbench:hochladen');
    if (!WORKSHOP) {
      karte('Anderes Kursmaterial laden', 'Aus einem öffentlichen Git-Repo.', 'binfbench:git');
    }
    if (binfApp?.installiert() && binfApp.eigenerSpeicher()) {
      karte('Dateien aus Safari mitnehmen', 'Tippe in Safari auf „Sichern“ und wähle hier die ZIP-Datei aus.', 'binfbench:laden');
    } else if (binfApp && !binfApp.installiert() && !localStorage.getItem('binfbench-app')) {
      karte('Als App installieren', 'Mit eigenem Symbol und Fenster, startet auch ohne Internet.', 'binfbench:app');
    }
    const hinweis = document.createElement('p');
    hinweis.innerHTML = '<span class="binf-gross">Deine Dateien findest du links. Ein Doppelklick öffnet sie.</span><span class="binf-nur-handy">Deine Dateien findest du unten bei „Dateien“.</span>';
    this.node.append(titel, kursteil, liste, hinweis);
    const zeigen = WORKSHOP ? async () => {
      const alle = await workshops();
      const da = await Promise.all(alle.map(w => app.serviceManager.contents.get(`${w.ordner}/${w.start}`, { content: false }).then(() => true, () => false)));
      const dozent = localStorage.getItem('binfbench-dozent') === 'an';
      kursliste.replaceChildren();
      alle.forEach((w, i) => {
        const k = karte(w.name, w.beschreibung, 'binfbench-workshop:oeffnen', { id: w.id }, kursliste);
        k && beschriften(k, [['binf-fach', w.fach], ['binf-von', w.von], ['binf-zugang', w.hinweis]], da[i] ? 'Weiterarbeiten' : 'Workshop starten');
        if (w.lehrende && dozent) {
          const l = karte(`${w.name}: für Lehrende`, 'Abgaben auf eigenen Strecken prüfen. Diese Karte siehst du nur im Dozentenmodus.', 'binfbench-workshop:lehrende', { id: w.id }, kursliste);
          l && beschriften(l, [], 'Öffnen');
        }
      });
      kursteil.hidden = !alle.length;
      this.toggleClass('binf-mit-kursen', !!alle.length);
    } : async () => {
      const alle = await kurse();
      const stand = await Promise.all(alle.map(k => geladen(app.serviceManager.contents, k)));
      kursliste.replaceChildren();
      alle.forEach((kurs, i) => {
        const k = karte(kurs.name, kurs.beschreibung, 'binfbench:kurs', { id: kurs.id }, kursliste);
        k && beschriften(k, [['binf-fach', kurs.fach], ['binf-von', kurs.von], ['binf-zugang', kurs.zugang]], stand[i] ? 'Weiterarbeiten' : 'Kurs laden');
      });
      kursteil.hidden = !alle.length;
      this.toggleClass('binf-mit-kursen', !!alle.length);
    };
    this.zeigen = zeigen;
    void zeigen();
  }
}

export const ansicht: JupyterFrontEndPlugin<void> = {
  id: 'binfbench:ansicht',
  description: 'Einfache Ansicht für Studierende und Expertenansicht mit dem vollen Jupyter',
  autoStart: true,
  requires: [INotebookTracker],
  optional: [ILabShell],
  activate: (app: JupyterFrontEnd, notebooks: INotebookTracker, shell: ILabShell | null) => {
    if (!shell) {
      return; // Die Notebook-Ansicht von Jupyter ist schon reduziert.
    }
    const { commands } = app;
    const ausLink = new URLSearchParams(location.search).get('ansicht');
    let jetzt: Ansicht = (ausLink ?? localStorage.getItem(MERKER)) === 'experte' ? 'experte' : 'einfach';
    document.body.dataset.ansicht = jetzt;

    // ---- Kopfzeile -------------------------------------------------------------------
    const links = new Widget();
    links.id = 'binf-einfach-links';
    const dateienKnopf = knopf('Dateien', 'Dateiliste zeigen oder schließen', () =>
{
      if (!shell.leftCollapsed) {
        return shell.collapseLeft();
      }
      if (innerWidth < 1000) {
        shell.collapseRight();
      }
      shell.activateById('filebrowser');
    }, '', 'dateien');
    dateienKnopf.setAttribute('aria-pressed', 'true');
    links.node.append(
      dateienKnopf,
      knopf('Neues Notebook', 'Legt ein leeres Notebook im geöffneten Ordner an', () =>
        commands.execute('notebook:create-new', { kernelName: 'python' }), '', 'notebook')
    );
    shell.add(links, 'top', { rank: 1 });

    const eigene = new CommandRegistry();
    const menue = new Menu({ commands: eigene });
    menue.addClass('binf-mehr');
    const mehr = knopf('Mehr', 'Weitere Funktionen', () => {
      menue.clearItems();
      for (const [id, label] of MEHR) {
        if (commands.hasCommand(id) && commands.isVisible(id) && !(id === 'binfbench:ordner' && ohneOrdner()) && (id !== 'binfbench:ansicht' || !umschalter.offsetParent)) {
          if (!eigene.hasCommand(id)) {
            eigene.addCommand(id, { label: () => label || commands.label(id), execute: () => commands.execute(id) });
          }
          menue.addItem({ command: id });
        }
      }
      const { left, bottom } = mehr.getBoundingClientRect();
      menue.open(left, bottom);
    }, '', 'mehr');
    // Nach „Esc“ steht der Fokus wieder auf dem Knopf, sonst müsste man sich von vorn durchklicken.
    menue.node.addEventListener('keydown', e => e.key === 'Escape' && requestAnimationFrame(() => mehr.focus()));
    mehr.id = 'binf-mehr';
    mehr.setAttribute('aria-haspopup', 'menu');
    const umschalter = knopf(' ', '', () => setzen(jetzt === 'einfach' ? 'experte' : 'einfach'), '', 'ansicht');
    umschalter.id = 'binf-umschalter';
    const rechts = new Widget();
    rechts.id = 'binf-einfach-rechts';
    rechts.node.append(mehr, umschalter);
    void app.restored.then(() => {
      if (commands.hasCommand('binfbench:feedback')) {
        const feedback = knopf('Feedback', 'Sag uns, was nicht klappt oder was du dir wünschst', () => commands.execute('binfbench:feedback'), '', 'feedback');
        feedback.id = 'binf-feedback-knopf';
        rechts.node.prepend(feedback);
      }
    });
    shell.add(rechts, 'top', { rank: 1001 });

    const seiten = new Widget();
    seiten.id = 'binf-seiten';
    shell.add(seiten, 'top', { rank: 998 });
    const istOffen = (id: string) => [...shell.widgets('right')].some(w => w.id === id && w.isVisible);
    const seitenZeigen: (() => void)[] = [];
    void app.restored.then(() => {
      for (const { befehl, leiste, zeichen, text, hilfe, nurNotebook } of LEISTEN) {
        if (!commands.hasCommand(befehl)) {
          continue;
        }
        const fehlt = () => !!nurNotebook && !(shell.currentWidget instanceof NotebookPanel && !shell.currentWidget.context.model?.getMetadata('binf_sql')) && !istOffen(leiste);
        const k = knopf(text, hilfe, () => {
          if (fehlt()) {
            Notification.info(nurNotebook!, { autoClose: 5000 });
          } else {
            if (istOffen(leiste)) {
              return shell.collapseRight();
            }
            if (innerWidth < 1000) {
              shell.collapseLeft(); // Auf dem Tablet bliebe zwischen zwei Leisten kein Platz für das Notebook.
            }
            return commands.execute(befehl);
          }
        }, '', zeichen);
        seitenZeigen.push(() => {
          k.hidden = !commands.isVisible(befehl);
          k.setAttribute('aria-pressed', String(istOffen(leiste)));
          k.setAttribute('aria-disabled', String(fehlt()));
          k.title = fehlt() ? nurNotebook! : hilfe;
        });
        seiten.node.append(k);
      }
      const alle = () => seitenZeigen.forEach(z => z());
      shell.layoutModified.connect(alle);
      shell.currentChanged.connect(alle);
      // JupyterLab meldet Änderungen am Aufbau verzögert, die KI-Leiste meldet sich sofort.
      commands.commandChanged.connect((_, { id }) => LEISTEN.some(l => l.befehl === id) && alle());
      alle();
      document.querySelector('#binf-leiste [data-befehl="binfbench:sichern"]')?.prepend(symbol('sichern'));
    });

    // ---- Umschalten ------------------------------------------------------------------
    const anwenden = () => {
      const einfach = jetzt === 'einfach';
      document.body.dataset.ansicht = jetzt;
      umschalter.lastElementChild!.textContent = einfach ? 'Expertenansicht' : 'Einfache Ansicht';
      umschalter.setAttribute('aria-label', umschalter.lastElementChild!.textContent!);
      umschalter.title = einfach ? 'Zeigt alle Funktionen von Jupyter' : 'Zeigt nur, was du für die Übungen brauchst';
      for (const widget of shell.widgets('menu')) {
        widget.setHidden(einfach);
      }
      for (const widget of shell.widgets('bottom')) {
        // Die Statusleiste selbst blendet JupyterLab nach dem Laden der Einstellungen wieder ein.
        // Auf dem Handy liegt dort die Leiste aus handy.ts.
        widget.parent?.setHidden(einfach && !document.body.classList.contains('binf-klein'));
      }
      for (const seite of ['left', 'right'] as const) {
        // Auf dem Handy steuert handy.ts die Randleisten.
        if (!document.body.classList.contains('binf-klein') && shell.isSideTabBarVisible(seite) === einfach) {
          shell.toggleSideTabBarVisibility(seite);
        }
      }
      if (einfach && !shell.leftCollapsed) {
        shell.activateById('filebrowser');
      }
      notebooks.forEach(leisteZeigen);
      startZeigen();
    };
    const starts = new WeakMap<Widget, Start>();
    const startZeigen = () => {
      for (const haupt of shell.widgets('main')) {
        if (!(haupt instanceof MainAreaWidget) || !haupt.content.hasClass('jp-Launcher')) {
          continue;
        }
        const einfach = jetzt === 'einfach';
        let start = starts.get(haupt);
        if (!start && einfach) {
          start = new Start(app);
          starts.set(haupt, start);
          (haupt.layout as BoxLayout).addWidget(start);
          BoxLayout.setStretch(start, 1);
          haupt.title.label = 'Start';
        }
        start?.setHidden(!einfach);
        haupt.content.setHidden(einfach);
      }
    };
    const setzen = (neu: Ansicht) => {
      jetzt = neu;
      localStorage.setItem(MERKER, neu);
      anwenden();
    };
    commands.addCommand('binfbench:ansicht', {
      label: 'Zwischen einfacher Ansicht und Expertenansicht wechseln',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: () => umschalter.click()
    });

    // ---- Notebooks -------------------------------------------------------------------
    const leisten = new WeakMap<NotebookPanel, NotebookLeiste>();
    const leisteZeigen = (panel: NotebookPanel) => {
      const einfach = jetzt === 'einfach';
      let leiste = leisten.get(panel);
      if (!leiste && einfach) {
        leiste = new NotebookLeiste(app, shell, panel);
        leisten.set(panel, leiste);
        panel.contentHeader.addWidget(leiste);
      }
      leiste?.setHidden(!einfach);
      panel.toolbar.setHidden(einfach);
      if (!einfach) {
        // Die Leiste misst ihre Knöpfe erst bei einer Größenänderung neu.
        requestAnimationFrame(() => {
          const { offsetWidth, offsetHeight } = panel.toolbar.node;
          MessageLoop.sendMessage(panel.toolbar, new Widget.ResizeMessage(offsetWidth, offsetHeight));
        });
      }
    };
    notebooks.widgetAdded.connect((_, panel) => {
      void app.restored.then(() => panel.isDisposed || leisteZeigen(panel));
      // Ein Klick links neben die Zelle führt sie aus.
      panel.content.node.addEventListener('click', e => {
        const feld = (e.target as HTMLElement).closest('.jp-InputPrompt');
        const index = feld ? panel.content.widgets.findIndex(z => z.node.contains(feld)) : -1;
        if (jetzt === 'einfach' && index >= 0 && panel.content.widgets[index].model.type === 'code') {
          panel.content.activeCellIndex = index;
          shell.activateById(panel.id);
          void commands.execute('notebook:run-cell');
        }
      });
    });
    commands.commandExecuted.connect((_, { id }) => {
      if (id === 'notebook:delete-cell' && jetzt === 'einfach') {
        Notification.info('Zelle gelöscht.', {
          autoClose: 8000,
          actions: [{ label: 'Rückgängig', callback: () => void commands.execute('notebook:undo-cell-action') }]
        });
      }
    });
    commands.addCommand('binfbench:hochladen', {
      label: 'Datei von diesem Rechner öffnen',
      describedBy: { args: { type: 'object', properties: {} } },
      execute: async () => {
        shell.activateById('filebrowser');
        document.querySelector<HTMLElement>('#filebrowser [data-jp-item-name="uploader"] :is(button, jp-button)')?.click();
      }
    });
    shell.layoutModified.connect(() => {
      dateienKnopf.setAttribute('aria-pressed', String(!shell.leftCollapsed));
      startZeigen();
    });
    void app.restored.then(() => {
      anwenden();
      // JupyterLab blendet die Randleisten beim Start manchmal noch nachträglich ein.
      shell.layoutModified.connect(() => {
        for (const seite of ['left', 'right'] as const) {
          if (jetzt === 'einfach' && !document.body.classList.contains('binf-klein') && shell.isSideTabBarVisible(seite)) {
            shell.toggleSideTabBarVisibility(seite);
          }
        }
      });
    });

    // Nach dem Wiederherstellen hält JupyterLab manchmal ein verdecktes Notebook für aktiv,
    // zum Beispiel wenn ein Moodle-Link ein anderes nach vorn holt. Knöpfe wirken dann auf das falsche.
    const sichtbaresAktivieren = () => {
      if (shell.currentWidget && !shell.currentWidget.isVisible) {
        const sichtbar = [...shell.widgets('main')].find(w => w.isVisible);
        if (sichtbar) {
          shell.activateById(sichtbar.id);
        }
      }
    };
    void app.restored.then(() => {
      sichtbaresAktivieren();
      shell.layoutModified.connect(() => setTimeout(sichtbaresAktivieren, 50));
    });
  }
};
