/**
 * Vorführen, mit zwei Bildschirmen wie bei PowerPoint: hier die Referentenansicht, auf dem Beamer das Publikumsfenster.
 * Oder auf einem Bildschirm: große Schrift und nichts als die Lektion.
 */
import type { ILabShell, JupyterFrontEnd } from '@jupyterlab/application';
import { Notification } from '@jupyterlab/apputils';
import { LabIcon } from '@jupyterlab/ui-components';
import type { DockLayout, DockPanel, Widget } from '@lumino/widgets';

import type { Ablauf } from './ablauf.ts';
import { el, knopf } from './bau.ts';
import { beiAenderung, finden, hier, type IWahl, waehlbar, waehlen } from './bildschirme.ts';
import { Publikum } from './publikum.ts';
import { Regie } from './regie.ts';

const GROESSE = 'binfbench-lektion-groesse';
const VORN = 'binf-vorgefuehrt';
const beamer = new LabIcon({
  name: 'binfbench:beamer',
  svgstr: '<svg xmlns="http://www.w3.org/2000/svg" width="16" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2"><path d="M2 4h20M4 4v11h16V4M12 15v5M8 21l4-3 4 3"/></g></svg>'
});

export class Vorfuehrung {
  private static laufende: Vorfuehrung | null = null;
  private versteckt: Widget[] = [];
  private markiert: (() => void) | null = null;
  private publikum: Publikum | null = null;
  private regie: Regie | null = null;
  private losgesteckt: (() => void) | null = null;
  private wach: WakeLockSentinel | null = null;
  private links: boolean;
  private shell: ILabShell;

  static async starten(app: JupyterFrontEnd, ablauf: Ablauf, zweiBildschirme: boolean): Promise<void> {
    let wahl: IWahl | null = { publikum: null, referent: null };
    if (zweiBildschirme && waehlbar()) {
      wahl = await waehlen();
      if (!wahl || ablauf.panel.isDisposed) {
        return;
      }
    }
    Vorfuehrung.laufende?.beenden();
    const neu = (Vorfuehrung.laufende = new Vorfuehrung(app, ablauf, zweiBildschirme, wahl));
    if (zweiBildschirme) {
      neu.beobachten();
      await neu.verteilen();
    }
  }
  static beenden(): void {
    Vorfuehrung.laufende?.beenden();
  }

  private constructor(private app: JupyterFrontEnd, private ablauf: Ablauf, zweiBildschirme: boolean, private wahl: IWahl) {
    const shell = (this.shell = app.shell as ILabShell);
    const { panel } = ablauf;
    this.links = !shell.leftCollapsed;
    shell.activateById(panel.id);
    shell.collapseLeft();
    shell.collapseRight();
    ablauf.vorfuehren = true;
    ablauf.beiWechsel = () => (this.regie ? this.regie.zeigen() : this.leiste());
    // Am Fenster, damit der Presenter auch weiterschaltet, wenn gerade Vorschläge zum Code offen sind.
    window.addEventListener('keydown', this.taste, true);
    window.addEventListener('pagehide', this.schliessen);
    panel.disposed.connect(this.beenden, this);
    if (zweiBildschirme) {
      this.publikum = new Publikum(ablauf, this.taste, () => this.regie?.zeigen());
      this.markieren();
      this.regie = new Regie(ablauf, this.publikum, {
        zurueck: () => shell.activateById(panel.id),
        publikum: () => this.publikumZeigen(),
        bildschirme: waehlbar() ? () => void this.umstellen() : null,
        variablen: app.commands.hasCommand('binfbench-editor:variablen') ? () => this.variablen() : null,
        beenden: () => this.beenden()
      });
      // Auf einem kleinen Notebook zählt jede Zeile. Was hier oben steht, gibt es auch in der Referentenansicht.
      this.verstecken(['jp-top-panel', 'jp-menu-panel'], w => w === ablauf.kopf);
      document.body.classList.add('binf-zwei');
      shell.add(this.regie, 'main', { mode: 'split-right', ref: panel.id, activate: false });
      requestAnimationFrame(() => this.aufteilen());
      document.addEventListener('click', this.vollbild, true);
    } else {
      // Verstecken statt ausblenden per CSS, damit JupyterLab den Platz neu verteilt.
      this.verstecken(['jp-top-panel', 'jp-menu-panel', 'jp-bottom-panel'], w => w === panel.toolbar || w.hasClass('binf-notebookleiste'));
      document.body.classList.add('binf-vorfuehren');
      this.groesse(0);
      // Manche Browser erlauben Vollbild nicht. Dann geht es ohne weiter.
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
    void this.wachhalten();
    document.addEventListener('visibilitychange', this.wachhalten);
    ablauf.gehe(ablauf.lektion.schritt);
  }

  /** Neben der Vorführung können andere Dateien offen sein. Der Tab, der auf dem Beamer ist, sieht deshalb anders aus. */
  private markieren(): void {
    const { title } = this.ablauf.panel;
    const { icon, caption } = title;
    title.icon = beamer;
    title.caption = `Wird gerade vorgeführt\n${caption}`;
    title.className += ` ${VORN}`;
    const pruefen = () => this.regie?.ortZeigen();
    this.shell.layoutModified.connect(pruefen);
    this.markiert = () => {
      this.shell.layoutModified.disconnect(pruefen);
      if (!this.ablauf.panel.isDisposed) {
        title.icon = icon;
        title.caption = caption;
        title.className = title.className.replace(` ${VORN}`, '');
      }
    };
  }

  private verstecken(oben: string[], auch: (w: Widget) => boolean): void {
    const { panel } = this.ablauf;
    const kinder = [...(this.shell.layout ?? [])].flatMap(w => [w, ...(w.layout ?? [])]);
    for (const w of [...kinder.filter(w => oben.includes(w.id)), ...[panel.toolbar, ...panel.contentHeader.children()].filter(auch)]) {
      if (!w.isHidden) {
        w.hide();
        this.versteckt.push(w);
      }
    }
  }

  /** Code braucht mehr Breite als Notizen. Den Teiler kann man danach wie gewohnt ziehen. */
  private aufteilen(versuche = 30): void {
    const dock = this.regie?.parent as DockPanel | null | undefined;
    const handle = dock?.node.querySelector<HTMLDivElement>(':scope > .lm-DockPanel-handle[data-orientation=horizontal]:not(.lm-mod-hidden)');
    if (handle && handle.offsetLeft > 200 && this.regie!.node.offsetWidth > 200) {
      (dock!.layout as DockLayout).moveHandle(handle, dock!.node.clientWidth * 0.57, 0);
    } else if (versuche && this.regie) {
      // Der Teiler steht erst nach dem nächsten Aufbau an seinem Platz, in Safari später als in Chrome.
      requestAnimationFrame(() => this.aufteilen(versuche - 1));
    }
  }

  /** Der Bildschirm soll nicht ausgehen, während die Studierenden arbeiten. Ohne diese Fähigkeit des Browsers geht es auch. */
  private wachhalten = async () => {
    if (document.visibilityState === 'visible') {
      this.wach = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
      if (Vorfuehrung.laufende !== this) {
        void this.wach?.release();
      }
    }
  };

  beenden(): void {
    const { ablauf, shell } = this;
    if (Vorfuehrung.laufende !== this) {
      return;
    }
    Vorfuehrung.laufende = null;
    this.markiert?.();
    document.removeEventListener('visibilitychange', this.wachhalten);
    document.removeEventListener('click', this.vollbild, true);
    this.losgesteckt?.();
    void this.wach?.release();
    window.removeEventListener('keydown', this.taste, true);
    window.removeEventListener('pagehide', this.schliessen);
    this.schliessen();
    this.regie?.dispose();
    this.regie = null;
    document.body.classList.remove('binf-vorfuehren', 'binf-zwei');
    document.body.style.removeProperty('--binf-lektion-schrift');
    this.versteckt.forEach(w => w.isDisposed || w.show());
    if (this.links) {
      shell.activateById('filebrowser');
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    ablauf.vorfuehren = false;
    ablauf.beiWechsel = null;
    if (!ablauf.panel.isDisposed) {
      ablauf.panel.disposed.disconnect(this.beenden, this);
      shell.activateById(ablauf.panel.id);
      ablauf.gehe(ablauf.lektion.schritt);
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
  }

  private schliessen = () => this.publikum?.schliessen();

  private publikumZeigen(): void {
    if (!this.publikum!.oeffnen(finden(this.wahl.publikum))) {
      Notification.info('Klick rechts auf „Publikumsfenster öffnen“. Blockiert der Browser es weiter, erlaube Pop-ups für diese Seite.', { autoClose: 10000 });
    }
    this.regie?.zeigen();
  }

  /** Verteilt die Fenster. Reihenfolge zählt: Nach dem eigenen Vollbild darf dieselbe Seite noch ein Fenster öffnen, umgekehrt nicht. */
  private async verteilen(): Promise<void> {
    const ich = finden(this.wahl.referent);
    if (ich && ich !== hier()) {
      await document.documentElement.requestFullscreen({ screen: ich } as FullscreenOptions).catch(() => undefined);
    }
    if (Vorfuehrung.laufende === this) {
      this.publikumZeigen();
    }
  }

  private umstellen = async () => {
    const neu = await waehlen(this.wahl);
    if (neu && Vorfuehrung.laufende === this) {
      this.wahl = neu;
      this.beobachten();
      await this.verteilen();
    }
  };

  /** Der Beamer verschwindet kurz, zum Beispiel weil jemand am Kabel zieht. Ist er wieder da, liegt auch das Bild wieder dort. */
  private beobachten(): void {
    this.losgesteckt?.();
    let da = true;
    this.losgesteckt = beiAenderung(() => {
      const jetzt = !!finden(this.wahl.publikum);
      if (this.wahl.publikum && jetzt !== da) {
        da = jetzt;
        if (da) {
          this.publikumZeigen();
          Notification.success('Der Bildschirm für die Studierenden ist wieder da.', { autoClose: 4000 });
        } else {
          Notification.warning('Der Bildschirm für die Studierenden ist nicht mehr verbunden. Sobald er wieder da ist, geht es dort weiter.', { autoClose: 8000 });
        }
      }
    });
  }

  private vollbild = () => this.publikum?.vollbild();

  private taste = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.jp-Dialog')) {
      return;
    }
    const ziel = e.target as HTMLElement;
    const schreibt = !!ziel.closest?.('.cm-content, input, textarea, select, [contenteditable=true]');
    const { ablauf, publikum } = this;
    const tun = e.key === 'PageDown' || (e.key === 'ArrowRight' && !schreibt) ? () => void ablauf.weiter()
      : e.key === 'PageUp' || (e.key === 'ArrowLeft' && !schreibt) ? () => ablauf.zurueck()
        : !schreibt && publikum?.offen && /^[b.]$/i.test(e.key) ? () => { publikum.verdunkeln(); this.regie?.zeigen(); }
          : e.key === 'Escape' && !schreibt && !publikum ? () => this.beenden()
            : null;
    if (tun) {
      e.preventDefault();
      e.stopPropagation();
      publikum?.vollbild();
      tun();
    }
  };

  private groesse(um: number): void {
    const neu = Math.max(16, Math.min(40, Number(localStorage.getItem(GROESSE) ?? 24) + um));
    localStorage.setItem(GROESSE, String(neu));
    document.body.style.setProperty('--binf-lektion-schrift', `${neu}px`);
    // Der Editor misst seine Zeilen erst bei einer Größenänderung neu.
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  private variablen(): void {
    const { shell } = this;
    void (shell.rightCollapsed ? this.app.commands.execute('binfbench-editor:variablen') : shell.collapseRight());
    setTimeout(() => this.publikum?.planen(), 100);
  }

  /** Auf einem Bildschirm stehen die Knöpfe unauffällig unten rechts. */
  private leiste(): void {
    this.ablauf.fuss.node.querySelector('.binf-lektion-leiste')?.append(el('div', 'binf-lektion-rechts',
      knopf('A−', () => this.groesse(-2), '', 'Schrift kleiner'),
      knopf('A+', () => this.groesse(2), '', 'Schrift größer'),
      ...(!this.ablauf.datenbank && this.app.commands.hasCommand('binfbench-editor:variablen') ? [knopf('Variablen', () => this.variablen(), '', 'Zeigt rechts alle Variablen mit ihrem Wert')] : []),
      ...(document.fullscreenElement ? [] : [knopf('Vollbild', () => document.documentElement.requestFullscreen?.().then(() => this.ablauf.zeigen()))])
    ));
  }
}
