import type { JupyterFrontEnd } from '@jupyterlab/application';
import type { Contents, Session } from '@jupyterlab/services';
import { MainAreaWidget } from '@jupyterlab/apputils';
import { Widget } from '@lumino/widgets';

import { auflisten, lesen, schreiben } from './dateien';
import { mitAnmeldung } from './gitlab';
import * as git from './git';

const HILFE = `Das geht hier:
  git clone <adresse>      ein öffentliches Repo laden
  git pull                 das Repo aktualisieren, deine Änderungen bleiben
  git status               zeigen, was du geändert hast
  ls, cd, pwd              Ordner ansehen und wechseln
  cat <datei>              Inhalt einer Datei zeigen
  mkdir, cp, mv, rm        Ordner anlegen, kopieren, umbenennen, löschen
  python <datei.py>        ein Programm ausführen
  pip install <paket>      ein Paket für dieses Terminal installieren
  open <datei>             eine Datei im Editor öffnen
  clear                    Anzeige leeren
Pfeil hoch holt den letzten Befehl zurück, Tab ergänzt Namen.`;

export class Terminal extends Widget {
  private ausgabe = document.createElement('pre');
  private zeile = document.createElement('div');
  private vor = document.createElement('span');
  private feld = document.createElement('input');
  private ort = '';
  private verlauf: string[] = [];
  private stelle = 0;
  private sitzung: Session.ISessionConnection | null = null;
  private frage: ((text: string) => void) | null = null;
  private warteschlange: Promise<void> = Promise.resolve();
  private laeuft = false;
  private abbrechen: () => void = () => undefined;

  constructor(private app: JupyterFrontEnd) {
    super();
    this.addClass('binf-terminal');
    this.node.dataset.lmSuppressShortcuts = 'true';
    this.feld.spellcheck = false;
    this.feld.setAttribute('aria-label', 'Befehl');
    this.feld.setAttribute('autocapitalize', 'off');
    this.feld.setAttribute('autocomplete', 'off');
    this.zeile.append(this.vor, this.feld);
    this.node.append(this.ausgabe, this.zeile);
    this.schreibe('Terminal der BINF Bench. „help“ zeigt alle Befehle. Ein Repo lädst du so:\n  git clone https://github.com/name/repo\n\n');
    this.bereit(true);
    this.node.addEventListener('mouseup', () => {
      if (!getSelection()?.toString()) {
        this.feld.focus();
      }
    });
    this.feld.addEventListener('keydown', e => void this.taste(e));
    this.node.tabIndex = -1;
    // Strg+C bricht ein laufendes Programm ab, sonst kopiert es markierten Text.
    this.node.addEventListener('keydown', e => {
      if (e.key === 'c' && e.ctrlKey && this.laeuft && !getSelection()?.toString()) {
        e.preventDefault();
        this.frage = null;
        this.abbrechen();
      }
    }, true);
  }

  private get contents(): Contents.IManager {
    return this.app.serviceManager.contents;
  }

  protected onActivateRequest(): void {
    this.feld.focus();
  }

  dispose(): void {
    this.beenden();
    super.dispose();
  }

  private beenden(): void {
    const id = this.sitzung?.id;
    this.sitzung = null;
    if (id) {
      void this.app.serviceManager.sessions.shutdown(id).catch(() => undefined);
    }
  }

  private schreibe(text: string, art = ''): void {
    const teil = document.createElement('span');
    teil.className = art;
    // Farbcodes aus Tracebacks entfernen
    teil.textContent = text.replace(/\x1b\[[\d;]*m/g, '');
    this.ausgabe.append(teil);
    this.node.scrollTop = this.node.scrollHeight;
  }

  private bereit(ja: boolean): void {
    this.vor.textContent = ja ? `${this.ort || '~'} $ ` : '';
    this.zeile.style.visibility = ja || this.frage ? 'visible' : 'hidden';
    if (ja && this.isVisible) {
      this.feld.focus();
    }
  }

  private async taste(e: KeyboardEvent): Promise<void> {
    e.stopPropagation();
    if (e.key === 'Enter') {
      const text = this.feld.value;
      this.feld.value = '';
      if (this.frage) {
        const antwort = this.frage;
        this.frage = null;
        this.schreibe(`${text}\n`);
        this.bereit(false);
        antwort(text);
      } else {
        await this.ausfuehren(text);
      }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      this.stelle = Math.max(0, Math.min(this.verlauf.length, this.stelle + (e.key === 'ArrowUp' ? -1 : 1)));
      this.feld.value = this.verlauf[this.stelle] ?? '';
    } else if (e.key === 'Tab') {
      e.preventDefault();
      await this.ergaenzen();
    }
  }

  private async ergaenzen(): Promise<void> {
    const [, davor, wort] = this.feld.value.match(/^(.*?)(\S*)$/s)!;
    const schnitt = wort.lastIndexOf('/') + 1;
    const namen = await this.inhalt(this.pfad(wort.slice(0, schnitt) || '.')).catch(() => []);
    const passend = namen.filter(n => n.name.startsWith(wort.slice(schnitt)) && !n.name.startsWith('.'));
    if (!passend.length) {
      return;
    }
    let gleich = passend[0].name;
    for (const { name } of passend) {
      while (!name.startsWith(gleich)) {
        gleich = gleich.slice(0, -1);
      }
    }
    const ende = passend.length === 1 && passend[0].type === 'directory' ? '/' : '';
    this.feld.value = `${davor}${wort.slice(0, schnitt)}${gleich}${ende}`;
    if (passend.length > 1 && gleich === wort.slice(schnitt)) {
      this.schreibe(`${passend.map(p => p.name).join('  ')}\n`);
    }
  }

  private pfad(eingabe: string): string {
    const text = eingabe.replace(/\\/g, '/');
    const teile = /^[/~]/.test(text) ? [] : this.ort.split('/').filter(Boolean);
    for (const teil of text.replace(/^~/, '').split('/')) {
      if (teil === '..') {
        teile.pop();
      } else if (teil && teil !== '.') {
        teile.push(teil);
      }
    }
    return teile.join('/');
  }

  private async inhalt(pfad: string): Promise<Contents.IModel[]> {
    const modell = await this.contents.get(pfad, { content: true });
    return modell.type === 'directory' ? modell.content : [modell];
  }

  private async art(pfad: string): Promise<'directory' | 'file' | null> {
    if (!pfad) {
      return 'directory';
    }
    const modell = await this.contents.get(pfad, { content: false }).catch(() => null);
    return modell ? (modell.type === 'directory' ? 'directory' : 'file') : null;
  }

  /** Führt eine Zeile aus, als hätte sie jemand getippt. */
  ausfuehren(text: string): Promise<void> {
    return (this.warteschlange = this.warteschlange.then(async () => {
      this.schreibe(`${this.ort || '~'} $ `, 'binf-prompt');
      this.schreibe(`${text}\n`);
      const worte = [...text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(t => t[1] ?? t[2] ?? t[3]);
      if (worte.length) {
        this.verlauf.push(text);
        this.stelle = this.verlauf.length;
        this.bereit(false);
        try {
          await this.befehl(worte, text);
        } catch (fehler) {
          this.schreibe(`${(fehler as Error).message}\n`, 'binf-rot');
        }
      }
      this.bereit(true);
    }));
  }

  private async befehl([name, ...rest]: string[], zeile: string): Promise<void> {
    const melden = (text: string) => this.schreibe(`${text}\n`);
    const ziele = rest.filter(w => !w.startsWith('-')).map(w => this.pfad(w));
    const verlangt = (n: number, beispiel: string) => {
      if (ziele.length < n) {
        throw new Error(`Da fehlt eine Angabe. Beispiel: ${beispiel}`);
      }
    };
    const muss = async (pfad: string, art?: 'directory' | 'file') => {
      const ist = await this.art(pfad);
      if (!ist || (art && ist !== art)) {
        throw new Error(`${art === 'directory' ? 'Den Ordner' : 'Die Datei'} „${pfad}“ gibt es nicht.`);
      }
      return ist;
    };
    if (/[|><]|&&/.test(zeile) && name !== 'python') {
      throw new Error('Befehle mit |, >, < oder && zu verketten geht hier nicht. Gib sie einzeln ein.');
    }
    switch (name) {
      case 'help':
      case 'hilfe':
        return melden(HILFE);
      case 'clear':
      case 'cls':
        this.ausgabe.replaceChildren();
        return;
      case 'pwd':
        return melden(`/${this.ort}`);
      case 'cd': {
        const ziel = ziele[0] ?? '';
        await muss(ziel, 'directory');
        this.ort = ziel;
        return;
      }
      case 'ls':
      case 'dir': {
        const namen = (await this.inhalt(ziele[0] ?? this.ort).catch(() => {
          throw new Error(`„${rest.find(w => !w.startsWith('-'))}“ gibt es nicht.`);
        })).filter(n => !n.name.startsWith('.'));
        namen.sort((a, b) => a.name.localeCompare(b.name));
        return namen.length ? melden(namen.map(n => (n.type === 'directory' ? `${n.name}/` : n.name)).join('\n')) : undefined;
      }
      case 'cat':
      case 'type':
        verlangt(1, 'cat datei.txt');
        for (const ziel of ziele) {
          await muss(ziel, 'file');
          melden(new TextDecoder().decode(await lesen(this.contents, ziel)));
        }
        return;
      case 'open':
        verlangt(1, 'open notebook.ipynb');
        await muss(ziele[0], 'file');
        await this.app.commands.execute('docmanager:open', { path: ziele[0] });
        return;
      case 'mkdir':
        verlangt(1, 'mkdir mein_ordner');
        for (const ziel of ziele) {
          if (await this.art(ziel)) {
            throw new Error(`„${ziel}“ gibt es schon.`);
          }
          let bis = '';
          for (const teil of ziel.split('/')) {
            bis = bis ? `${bis}/${teil}` : teil;
            if (!(await this.art(bis))) {
              await this.contents.save(bis, { type: 'directory', name: teil, path: bis });
            }
          }
        }
        return;
      case 'cp':
      case 'mv':
      case 'copy':
      case 'move': {
        verlangt(2, `${name} alt.py neu.py`);
        const [von, nach] = ziele;
        const art = await muss(von);
        const wohin = (await this.art(nach)) === 'directory' ? `${nach ? `${nach}/` : ''}${von.split('/').pop()}` : nach;
        if (await this.art(wohin)) {
          throw new Error(`„${wohin}“ gibt es schon. Lösch es zuerst oder nimm einen anderen Namen.`);
        }
        if (wohin.startsWith(`${von}/`)) {
          throw new Error('Ein Ordner lässt sich nicht in sich selbst ablegen.');
        }
        if (name === 'mv' || name === 'move') {
          await this.contents.rename(von, wohin);
        } else if (art === 'file') {
          await schreiben(this.contents, wohin, await lesen(this.contents, von));
        } else {
          for (const { pfad } of await auflisten(this.contents, von)) {
            await schreiben(this.contents, wohin + pfad.slice(von.length), await lesen(this.contents, pfad));
          }
        }
        return;
      }
      case 'rm':
      case 'del':
      case 'rmdir': {
        verlangt(1, 'rm alte_datei.py');
        for (const ziel of ziele) {
          if (!ziel) {
            throw new Error('Den obersten Ordner kannst du nicht löschen.');
          }
          if ((await muss(ziel)) === 'directory') {
            if (!rest.some(w => /^-\w*r/.test(w)) && (await this.inhalt(ziel)).length) {
              throw new Error(`„${ziel}“ ist ein Ordner mit Inhalt. Mit „rm -r ${ziel}“ löschst du alles darin.`);
            }
            await this.ordnerLoeschen(ziel);
          } else {
            await this.contents.delete(ziel);
          }
        }
        return;
      }
      case 'git':
        return this.git(rest, melden);
      case 'python':
      case 'python3':
      case 'py':
      case 'pip':
      case 'pip3':
        return this.python(zeile, name.startsWith('pip'));
      default:
        throw new Error(`Den Befehl „${name}“ gibt es hier nicht. „help“ zeigt, was geht.`);
    }
  }

  private async ordnerLoeschen(ordner: string): Promise<void> {
    for (const kind of await this.inhalt(ordner)) {
      await (kind.type === 'directory' ? this.ordnerLoeschen(kind.path) : this.contents.delete(kind.path));
    }
    await this.contents.delete(ordner);
  }

  private async git([was, ...rest]: string[], melden: (text: string) => void): Promise<void> {
    const worte = rest.filter(w => !w.startsWith('-'));
    if (was === 'clone') {
      if (!worte[0]) {
        throw new Error('Es fehlt die Adresse. Beispiel: git clone https://github.com/name/repo');
      }
      const ziel = this.pfad(worte[1] ?? git.quelle(worte[0]).name);
      const ordner = await mitAnmeldung(() => git.clone(this.contents, worte[0], ziel, melden));
      melden(`Du findest die Dateien links im Ordner „${ordner}“.`);
      await this.app.commands.execute('filebrowser:go-to-path', { path: ordner, dontShowBrowser: false }).catch(() => undefined);
    } else if (was === 'pull') {
      await mitAnmeldung(() => git.pull(this.contents, this.ort, melden));
    } else if (was === 'status') {
      await git.status(this.contents, this.ort, melden);
    } else {
      throw new Error(
        ['add', 'commit', 'push'].includes(was)
          ? `„git ${was}“ geht hier nicht, dafür bräuchte die Seite deine Anmeldung bei GitHub. Mit „Sichern“ oder „Ordner verbinden“ oben rechts bekommst du deine Dateien auf deinen Rechner.`
          : 'Hier gehen „git clone <adresse>“, „git pull“ und „git status“.'
      );
    }
  }

  private async python(zeile: string, pip: boolean): Promise<void> {
    if (!this.sitzung) {
      this.schreibe('Python startet …\n');
      this.sitzung = await this.app.serviceManager.sessions.startNew({
        name: 'Terminal', path: `Terminal-${Date.now()}`, type: 'console', kernel: { name: 'python' }
      });
    }
    const kernel = this.sitzung.kernel!;
    // Der Kernel ist im obersten Ordner gestartet, die Dateien liegen für ihn unter /drive.
    // Der Wechsel kommt vorab, damit beim Ausführen die Dateien des Ordners schon zu finden sind.
    await kernel.requestExecute({ code: `import os\nos.chdir(${JSON.stringify(`/drive/${this.ort}`)})`, silent: true }).done;
    const code = pip ? zeile : `__import__('binf.prozess').prozess.system(${JSON.stringify(zeile)}, sofort=True)\nNone`;
    const lauf = kernel.requestExecute({ code, stop_on_error: false, allow_stdin: true, store_history: false });
    lauf.onStdin = m => {
      if (m.header.msg_type === 'input_request') {
        this.schreibe((m.content as any).prompt);
        this.frage = text => kernel.sendInputReply({ status: 'ok', value: text }, m.header as any);
        this.bereit(false);
        this.feld.focus();
      }
    };
    lauf.onIOPub = m => {
      const inhalt = m.content as any;
      if (m.header.msg_type === 'stream') {
        this.schreibe(inhalt.text, inhalt.name === 'stderr' ? 'binf-rot' : '');
      } else if (m.header.msg_type === 'error') {
        this.schreibe(`${inhalt.traceback.join('\n')}\n`, 'binf-rot');
      }
    };
    this.laeuft = true;
    this.node.focus();
    // Python lässt sich im Browser nicht unterbrechen, deshalb endet der ganze Prozess.
    const abbruch = new Promise<true>(r => (this.abbrechen = () => r(true)));
    try {
      if ((await Promise.race([lauf.done, abbruch])) === true) {
        lauf.done.catch(() => undefined);
        this.beenden();
        this.schreibe('^C\nAbgebrochen.\n');
      }
    } finally {
      this.laeuft = false;
    }
  }
}

export function terminalOeffnen(app: JupyterFrontEnd): Terminal {
  const terminal = new Terminal(app);
  const rahmen = new MainAreaWidget({ content: terminal });
  rahmen.id = `binf-terminal-${Date.now()}`;
  rahmen.title.label = 'Terminal';
  rahmen.title.closable = true;
  app.shell.add(rahmen, 'main', app.shell.currentWidget ? { mode: 'split-bottom' } : {});
  app.shell.activateById(rahmen.id);
  return terminal;
}
