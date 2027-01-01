/** In der Live-Runde mitgehen: das verteilte Notebook bekommen und auf Wunsch den Code übernehmen, der vorn gerade steht. */
import type { JupyterFrontEnd } from '@jupyterlab/application';
import { Dialog, Notification, showDialog } from '@jupyterlab/apputils';
import { PageConfig, URLExt } from '@jupyterlab/coreutils';
import type { INotebookContent } from '@jupyterlab/nbformat';
import { NotebookPanel } from '@jupyterlab/notebook';

import { Ablauf } from './ablauf.ts';
import { el, knopf, symbol } from './bau.ts';
import { DIENST } from './leitung.ts';
import { ablegen, paketLesen } from './material.ts';
import { type Basis, basisVon, type IOrt, type IStand, istIfc, standLesen, vollstaendig } from './stand.ts';

interface IKarte {
  nr: number;
  karte: string;
  groesse: number;
}
const MERKER = 'binfbench-live-mitgehen';
const warte = (ms: number) => new Promise(r => setTimeout(r, ms));

const ort = (schritt: number, ablauf: Ablauf) => (schritt < ablauf.lektion.schritte.length ? `Schritt ${schritt + 1}` : 'Rückblick');

const AUF_STAND = 'Du bist auf dem Stand von vorn';

export class Mitgehen {
  readonly node = el('div', 'binf-live-mitgehen');
  private stand: IStand | null = null;
  /** Das verteilte Notebook, wie es ankam */
  private skript: INotebookContent | null = null;
  private basis: Basis = new Map();
  private ort: IOrt | null = null;
  private karte: IKarte | null = null;
  private geladen = '';
  private pfad = '';
  /** Erst nach einem Klick auf „Notebook laden“ kommt etwas auf das Gerät. */
  private gewollt: boolean;
  private folgt: boolean;
  /** „Unterschiede zeigen“ ist an: auch Zellen, die nur hier jemand geändert hat, und gleich aufgeklappt */
  private alle = false;
  private offen = false;
  private ifc = false;
  private laedt = false;
  private meldung = '';
  private weg = false;

  constructor(private app: JupyterFrontEnd, private id: string, private schmal: boolean) {
    const gemerkt = JSON.parse(sessionStorage.getItem(MERKER) ?? 'null');
    this.gewollt = gemerkt?.id === id;
    this.folgt = this.gewollt && gemerkt.folgt;
    Ablauf.vorn = ablauf => (this.skript && this.stand?.fassung === ablauf.lektion.fassung ? { stand: this.stand, basis: this.basis, alle: this.alle } : null);
    Ablauf.beiJedem = () => this.zeigen();
    app.shell.currentChanged?.connect(this.zeigen, this);
    this.zeigen();
  }

  aufhoeren(): void {
    this.weg = true;
    const { ablauf } = this;
    ablauf?.ortZeigen(null);
    Ablauf.beiJedem = Ablauf.vorn = null;
    ablauf?.zeigen();
    this.app.shell.currentChanged?.disconnect(this.zeigen, this);
  }

  nachricht(m: any): void {
    if ('vorn' in m) {
      const vorher = this.stand;
      this.stand = standLesen(m.vorn);
      this.ifc = istIfc(m.vorn);
      this.meldung = this.meldung.startsWith(AUF_STAND) ? '' : this.meldung; // vorn geht es weiter
      const { ablauf, stand } = this;
      if (ablauf && stand) {
        this.folgt ? ablauf.folgen(stand, stand.schritt !== vorher?.schritt) : ablauf.zeigen();
      }
    }
    if ('ort' in m) {
      this.ort = m.ort;
    }
    if ('ort' in m || 'vorn' in m) {
      this.springen();
    }
    if ('material' in m) {
      this.karte = m.material;
      // Nach jedem Verbinden kommt die Karte wieder. Geladen wird nur, was neu ist.
      if (this.gewollt && !this.ifc && this.karte && this.geladen !== this.kennung) {
        // Alle im Raum erfahren es gleichzeitig, laden sollen sie nacheinander.
        void this.laden(m.art === 'material' ? 3000 : 300);
      }
    }
    this.zeigen();
  }
  private get kennung(): string {
    return this.karte ? `${this.karte.nr} ${this.karte.groesse}` : '';
  }

  /** Beim Folgen zeigt das Notebook immer die Zeile, in der vorn gerade gearbeitet wird. */
  private springen(): void {
    this.ablauf?.ortZeigen(this.folgt ? this.ort : null);
  }
  private merken(): void {
    sessionStorage.setItem(MERKER, JSON.stringify({ id: this.id, folgt: this.folgt }));
  }

  // ---- Notebook ---------------------------------------------------------------------------

  private async laden(spanne: number, gefragt = false): Promise<void> {
    const { kennung } = this;
    this.laedt = true;
    this.meldung = '';
    this.zeigen();
    await warte(Math.random() * spanne);
    let text: string | null = null;
    for (let i = 0; i < 12 && text === null; i++) {
      if (this.weg || this.kennung !== kennung) {
        return;
      }
      const a = await fetch(`${DIENST}/material/${this.id}/${this.karte!.karte}`, { cache: 'no-store', signal: AbortSignal.timeout(60_000) }).catch(() => null);
      text = a?.ok ? await a.text().catch(() => null) : null;
      if (text === null) {
        if (a && !a.ok && a.status !== 503) {
          break;
        }
        await warte(1000 + Math.random() * 3000);
      }
    }
    if (this.weg || this.kennung !== kennung) {
      return;
    }
    try {
      const { shell, commands, serviceManager } = this.app;
      const offen = [...shell.widgets('main')].filter((w): w is NotebookPanel => w instanceof NotebookPanel);
      const paket = paketLesen(text!);
      const neu = await ablegen(serviceManager.contents, paket, pfad => offen.some(w => w.context.path === pfad));
      this.skript = structuredClone(paket.dateien[0].inhalt) as INotebookContent;
      this.basis = basisVon(this.skript);
      this.geladen = kennung;
      const war = this.pfad;
      this.pfad = neu;
      void commands.execute('filebrowser:refresh').catch(() => undefined);
      if (!offen.some(w => w.context.path === neu) && (gefragt || !offen.length)) {
        await this.oeffnen();
      }
      if (this.folgt && this.stand) {
        this.ablauf?.folgen(this.stand, true);
        this.springen();
      }
      if (war && war !== neu) {
        this.meldung = 'Vorn gibt es eine neue Fassung. Sie liegt neben deiner.';
      }
    } catch (fehler) {
      console.error(fehler);
      this.meldung = 'Das Notebook ließ sich nicht laden.';
    }
    this.laedt = false;
    this.zeigen();
  }

  private async oeffnen(): Promise<Ablauf | undefined> {
    const panel = (await this.app.commands.execute('docmanager:open', { path: this.pfad, factory: 'Notebook' })) as NotebookPanel | undefined;
    for (let i = 0; i < 100 && panel && !panel.isDisposed && !Ablauf.von(panel); i++) {
      await warte(100);
    }
    return panel && Ablauf.von(panel);
  }

  // ---- Stand ------------------------------------------------------------------------------

  /** Das Notebook dieser Runde, das vorderste zuerst */
  private get ablauf(): Ablauf | undefined {
    const { shell } = this.app;
    const passt = (w: unknown) => {
      const a = w instanceof NotebookPanel && !w.isDisposed ? Ablauf.von(w) : undefined;
      return a && !a.vorfuehren && (this.stand ? a.lektion.fassung === this.stand.fassung : a.panel.context.path === this.pfad) ? a : undefined;
    };
    return passt(shell.currentWidget) ?? [...shell.widgets('main')].map(passt).find(Boolean);
  }

  /** Der Stand von vorn ist der Anker. Weicht eigener Code ab, wird vorher gefragt. */
  private async aufStand(stand: IStand): Promise<boolean> {
    const ablauf = this.ablauf ?? (this.pfad ? await this.oeffnen() : undefined);
    if (!ablauf || !this.skript || ablauf.lektion.fassung !== stand.fassung) {
      this.meldung = 'Dafür brauchst du das Notebook aus dieser Live-Runde.';
      this.zeigen();
      return false;
    }
    const zellen = vollstaendig(stand, this.skript);
    if (!(await this.fragen(ablauf.eigeneZellen(zellen), 'Alles wie vorn machen?', `Dein Notebook bekommt den Code von vorn und springt zu ${ort(stand.schritt, ablauf)}.`, 'Auf Stand bringen')) || ablauf.panel.isDisposed) {
      return false;
    }
    this.app.shell.activateById(ablauf.panel.id);
    this.meldung = `${AUF_STAND} (${ort(stand.schritt, ablauf)}).`;
    ablauf.aufStand(zellen, stand.schritt);
    return true;
  }
  private async unterschiedeHolen(ablauf: Ablauf, liste: ReturnType<Ablauf['unterschiede']>): Promise<void> {
    if (await this.fragen(ablauf.eigeneZellen(liste.map(({ v }) => v)), 'Unterschiede von vorn übernehmen?', 'Nur die Zellen, die anders sind, bekommen den Code von vorn und werden ausgeführt.', 'Übernehmen und ausführen') && !ablauf.panel.isDisposed) {
      await ablauf.uebernehmenUndAusfuehren(liste);
    }
  }
  /** Warnt, bevor eigener Code aus seiner Zelle weicht. Ohne eigenen Code gibt es nichts zu fragen. */
  private async fragen(eigene: number, title: string, text: string, ok: string): Promise<boolean> {
    return !eigene || (await showDialog({
      title, body: `${text} In ${eigene === 1 ? 'einer Zelle' : `${eigene} Zellen`} hast du selbst etwas geschrieben. Das geht nicht verloren: Es steht danach als Kopie direkt darunter und läuft nicht mit.`,
      buttons: [Dialog.cancelButton({ label: 'Abbrechen' }), Dialog.okButton({ label: ok })]
    })).button.accept;
  }
  private async umschalten(folgt: boolean): Promise<void> {
    if (folgt && !this.folgt && this.stand && !(await this.aufStand(this.stand))) {
      return;
    }
    this.meldung = '';
    this.folgt = folgt;
    this.merken();
    this.zeigen();
    this.springen();
  }

  /** Nach dem Ende der Runde bleibt der letzte Stand noch zu haben. */
  amEnde(text: string): boolean {
    const { stand } = this;
    if (!stand?.zellen.length || !this.pfad) {
      return false;
    }
    Notification.info(`${text} Den letzten Stand von vorn kannst du noch mitnehmen, dein eigener Code bleibt als Kopie.`, {
      autoClose: false, actions: [{ label: 'Stand übernehmen', callback: () => void this.aufStand(stand) }]
    });
    return true;
  }

  private zeigen(): void {
    if (this.weg) {
      return;
    }
    const { stand, ablauf } = this;
    /** Was ein Knopf tut, steht mit `unter` sichtbar dabei. Auf dem Handy gibt es keine Tooltips. */
    const mit = (zeichen: string, text: string, hilfe: string, tun: () => unknown, klasse = '', unter = '') => {
      const k = knopf('', tun, klasse);
      k.append(symbol(zeichen), el('span', '', text, ...(unter ? [el('small', '', unter)] : [])));
      k.dataset.tipp = hilfe;
      return k;
    };
    const teile: HTMLElement[] = [];
    let text = this.meldung;
    if (this.ifc) {
      text = 'In dieser Runde geht es um IFC-Modelle. Sie laufen in der IFC-Modell-Umgebung.';
      teile.push(mit('weiter', 'Dort mitmachen', 'Öffnet die IFC-Modell-Umgebung in einem neuen Tab und tritt dort der Runde bei.', () => window.open(URLExt.join(PageConfig.getBaseUrl(), `ifc/?live=${this.id}`), '_blank', 'noopener'), 'binf-lektion-haupt', 'Öffnet einen neuen Tab'));
    } else if (this.laedt) {
      text = 'Das Notebook zur Vorlesung kommt gerade …';
    } else if (!this.pfad && this.karte && !this.gewollt) {
      text = 'Zu dieser Vorlesung gibt es ein Notebook. Möchtest du es laden?';
      teile.push(mit('notebook', 'Notebook laden', 'Legt das Notebook in deine Dateien und öffnet es. Ausgeführt wird dabei nichts.', () => {
        this.gewollt = true;
        this.merken();
        void this.laden(300, true);
      }, 'binf-lektion-haupt'));
    } else if (!this.pfad && this.karte && this.meldung) {
      teile.push(mit('neustart', 'Noch einmal laden', 'Versucht es noch einmal', () => this.laden(0, true)));
    } else if (this.pfad && !ablauf) {
      text ||= 'Das Notebook zur Vorlesung liegt in deinen Dateien.';
      teile.push(mit('notebook', 'Notebook öffnen', 'Öffnet das Notebook zu dieser Vorlesung', () => this.oeffnen(), 'binf-lektion-haupt'));
    } else if (stand && ablauf) {
      const modus = (folgt: boolean, zeichen: string, name: string, unter: string, hilfe: string) => {
        const k = mit(zeichen, name, hilfe, () => this.umschalten(folgt), '', unter);
        k.setAttribute('aria-pressed', String(this.folgt === folgt));
        return k;
      };
      const wahl = el('div', 'binf-live-modus',
        modus(true, 'gemeinsam', 'Folgen', 'Der Code kommt von selbst', 'Was vorn getippt wird, erscheint in deinem Notebook, und du springst mit zu der Zeile. Ausgeführt wird dabei nichts.'),
        modus(false, 'veraendern', 'Selbst programmieren', 'Nichts ändert sich von selbst', 'Du schreibst selbst. An jeder Zelle siehst du, wenn vorn etwas anderes steht.'));
      wahl.setAttribute('role', 'group');
      wahl.setAttribute('aria-label', 'Wie möchtest du mitmachen?');
      teile.push(wahl);

      const liste = ablauf.unterschiede(true);
      const anders = new Map<number, number>();
      liste.forEach(({ v }) => anders.set(v[0], (anders.get(v[0]) ?? 0) + 1));
      const zahl = liste.length;
      const zellen = zahl === 1 ? 'einer Zelle' : `${zahl} Zellen`;
      this.alle &&= !!zahl;
      const woanders = ablauf.lektion.schritt !== stand.schritt;
      if (zahl) {
        teile.push(el('p', 'binf-live-stand', `In ${zellen} steht bei dir etwas anderes als vorn.`),
          mit('varianten', this.alle ? 'Unterschiede ausblenden' : 'Unterschiede ansehen', 'Zeigt an jeder Zelle die Zeilen, die vorn anders sind. Dein Code bleibt, wie er ist.', () => {
            this.alle = !this.alle;
            ablauf.zeigen();
          }, '', this.alle ? '' : 'Zeigt sie nur, ändert nichts'));
      }
      if (zahl && this.alle) {
        teile.push(el('div', 'binf-live-anders', ...[...anders].map(([schritt, n]) => {
          const k = knopf(`Schritt ${schritt + 1}${n === 1 ? '' : ` (${n})`}`, () => ablauf.gehe(schritt, 0, false), '', 'Zu diesem Unterschied springen');
          if (schritt === ablauf.lektion.schritt) {
            k.setAttribute('aria-current', 'step');
          }
          return k;
        })), mit('ausfuehren', zahl === 1 ? 'Diese Zelle übernehmen' : `Alle ${zahl} Zellen übernehmen`, 'Holt den Code von vorn nur in diese Zellen und führt sie aus. Dein Code bleibt als Kopie darunter.', () => this.unterschiedeHolen(ablauf, liste), '', 'und gleich ausführen'));
      } else if (zahl || woanders) {
        teile.push(mit('hoch', 'Auf Stand bringen', 'Die Schritte davor laufen dabei mit. Dein Code bleibt als Kopie.', () => this.aufStand(stand), '',
          zahl ? `Macht alles wie vorn${woanders ? ` und springt zu ${ort(stand.schritt, ablauf)}` : ''}` : `Springt zu ${ort(stand.schritt, ablauf)}`));
      }
      if (ablauf.etwasOffen) {
        teile.push(mit('ausfuehren', 'Früheren Code ausführen', 'Führt den Code der früheren Schritte aus', async () => { this.meldung = 'Früherer Code läuft …'; this.zeigen(); await ablauf.bisHierAusfuehren(); this.meldung = ''; this.zeigen(); }, '', 'Damit alle Variablen da sind'));
      }
      text ||= `${woanders ? `Vorn ist ${ort(stand.schritt, ablauf)}, du bist bei ${ort(ablauf.lektion.schritt, ablauf)}.` : `Du bist wie vorn bei ${ort(stand.schritt, ablauf)}.`}${zahl ? '' : ' Dein Code ist wie vorn.'}`;
    }
    const status = el('p', 'binf-live-stand', text);
    status.setAttribute('role', 'status');
    // Unten auf dem Handy bliebe sonst kein Platz für das Notebook: Dort steht nur die Zeile, ein Tipp öffnet die Auswahl.
    if (this.schmal && teile.some(t => t.classList.contains('binf-live-modus'))) {
      const kopf = el('summary', '', el('strong', '', 'Notebook'), status);
      const klappe = el('details', '', kopf, el('div', '', ...teile)) as HTMLDetailsElement;
      klappe.open = this.offen;
      klappe.addEventListener('toggle', () => klappe.isConnected && (this.offen = klappe.open));
      return this.node.replaceChildren(klappe);
    }
    const fokus = [...this.node.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    this.node.replaceChildren(...(text || teile.length ? [el('h3', '', this.ifc ? 'IFC-Modelle' : 'Notebook'), status, ...(teile.length ? [el('div', '', ...teile)] : [])] : []));
    if (fokus >= 0) {
      this.node.querySelectorAll('button')[fokus]?.focus();
    }
  }
}
