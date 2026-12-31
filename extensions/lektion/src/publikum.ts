/**
 * Das Fenster für den Beamer. Es zeigt live, was in der Lektion steht: Zellen beim Tippen, Ausgaben, Fragen, Erklärungen,
 * Variablen im Debugger. Es ist ein Abbild ohne eigene Bedienung, Meldungen und Notizen bleiben bei der Lehrperson.
 */
import type { Ablauf } from './ablauf.ts';
import { el, knopf } from './bau.ts';
import type { IBildschirm } from './bildschirme.ts';

const VOLLBILD = 'binf-vollbild';
const ZOOM = 'binfbench-lektion-zoom';
/** Teile einer Zelle, die einzeln erneuert werden. So flackert eine Karte in der Ausgabe nicht beim Tippen. */
const TEILE = '.jp-Cell-inputWrapper, .jp-Cell-outputWrapper';

/** Im Dokument des Fensters angelegt, dort sind die Bausteine von JupyterLab nur Hüllen ohne eigenes Verhalten. */
function abbild(quelle: Element, d: Document): HTMLElement {
  const kopie = d.importNode(quelle, true) as HTMLElement;
  // Gezeichnetes und Eingetipptes steht nicht im HTML.
  const von = [...quelle.querySelectorAll<HTMLElement>('canvas, input, textarea, select')];
  [...kopie.querySelectorAll<HTMLElement>('canvas, input, textarea, select')].forEach((z, i) => {
    const q = von[i];
    if (q.tagName === 'CANVAS') {
      try {
        (z as HTMLCanvasElement).getContext('2d')?.drawImage(q as HTMLCanvasElement, 0, 0);
      } catch {
        // Bilder von fremden Servern darf der Browser nicht kopieren.
      }
    } else {
      (z as HTMLInputElement).value = (q as HTMLInputElement).value;
      (z as HTMLInputElement).checked = (q as HTMLInputElement).checked;
    }
  });
  return kopie;
}

export class Publikum {
  private fenster: Window | null = null;
  private teile = new Map<Element, HTMLElement>();
  private schmutzig = new Set<Element>();
  private geplant = 0;
  private beobachter = new MutationObserver(liste => this.aendern(liste));
  private stile = new MutationObserver(() => this.stileHolen());
  /** Woran gerade gearbeitet wird. Das bleibt im Bild, bis die Lehrperson selbst weiterrollt. */
  private zuletzt: Element | null = null;
  private schrittZuletzt = -1;
  private anzahl = 0;
  private punkt: HTMLElement | null = null;
  /** Liegt schon auf dem richtigen Bildschirm und wird beim nächsten Klick zum Vollbild. */
  private wartet = false;
  schwarz = false;
  /** Bis wann die Studierenden arbeiten, 0 heißt aus */
  uhr = 0;
  zeiger = false;

  constructor(private ablauf: Ablauf, private taste: (e: KeyboardEvent) => void, private geaendert: () => void) {}

  get offen(): boolean {
    return !!this.fenster && !this.fenster.closed;
  }

  /** Öffnet das Fenster, auf dem gewählten Bildschirm oder zum Hinziehen. */
  oeffnen(ziel: IBildschirm | null): boolean {
    this.wartet = !!ziel;
    if (this.offen) {
      this.verschieben(ziel);
      return true;
    }
    const wo = ziel ? `popup,left=${ziel.availLeft},top=${ziel.availTop},width=${ziel.availWidth},height=${ziel.availHeight}` : 'popup,width=1280,height=720';
    this.fenster = window.open('', 'binf-publikum', wo);
    if (!this.fenster) {
      return false;
    }
    const d = this.fenster.document;
    d.title = 'Publikum – BINF Bench';
    d.documentElement.lang = 'de';
    d.head.replaceChildren();
    this.stileHolen();
    const buehne = el('div', 'binf-publikum-buehne', el('div', 'binf-publikum-zellen jp-Notebook'), el('aside', 'binf-publikum-seite'));
    const vollbild = knopf('Auf den Beamer ziehen und hier klicken', () => d.documentElement.requestFullscreen?.(), 'binf-publikum-vollbild');
    this.punkt = el('div', 'binf-publikum-punkt');
    const unten = el('footer', 'binf-lektion-fuss');
    buehne.inert = unten.inert = true;
    d.body.replaceChildren(el('header', 'binf-publikum-kopf', el('span'), el('em', 'binf-publikum-uhr'), el('strong')), buehne, unten, vollbild, this.punkt, el('div', 'binf-publikum-schwarz'));
    d.addEventListener('keydown', this.taste, true);
    this.fenster.addEventListener('resize', () => this.planen());
    this.fenster.addEventListener('message', e => {
      if (e.source === window && e.data === VOLLBILD) {
        // Tippen soll weiter im Notebook landen, nicht im Fenster für den Beamer.
        void d.documentElement.requestFullscreen?.().then(() => window.focus(), () => undefined);
      }
    });
    d.addEventListener('fullscreenchange', () => {
      this.planen();
      this.geaendert();
    });
    this.fenster.addEventListener('pagehide', () => setTimeout(() => this.offen || this.ende(), 50));

    this.teile.clear();
    const { panel, fuss } = this.ablauf;
    const was = { subtree: true, childList: true, attributes: true, characterData: true };
    this.beobachter.observe(panel.content.node, was);
    this.beobachter.observe(fuss.node, was);
    const bank = document.getElementById('binf-werkbank');
    if (bank) {
      this.beobachter.observe(bank, was);
    }
    this.beobachter.observe(document.body, { attributes: true });
    // Der Editor ergänzt seine Regeln in einem vorhandenen Element.
    // Das Design von JupyterLab hängt als Verweis am Ende der Seite.
    this.stile.observe(document.body, { childList: true });
    this.stile.observe(document.head, { childList: true, subtree: true, characterData: true });
    panel.content.node.addEventListener('scroll', this.rollen, { capture: true, passive: true });
    panel.content.node.addEventListener('wheel', this.loslassen, { passive: true });
    panel.node.addEventListener('pointermove', this.zeigen);
    panel.node.addEventListener('pointerleave', this.verbergen);
    this.abgleichen();
    return true;
  }

  private verschieben(ziel: IBildschirm | null): void {
    const w = this.fenster!;
    if (!ziel) {
      w.focus();
      return;
    }
    const hin = () => {
      w.moveTo(ziel.availLeft, ziel.availTop);
      w.resizeTo(ziel.availWidth, ziel.availHeight);
    };
    if (w.document.fullscreenElement) {
      void w.document.exitFullscreen().then(hin, hin);
    } else {
      hin();
    }
  }

  get voll(): boolean {
    return this.offen && !!this.fenster!.document.fullscreenElement;
  }
  /**
   * Vollbild geht nur nach einem Klick. Der passiert hier, das Recht dazu wandert mit der Nachricht in das andere Fenster.
   * Ohne „jetzt“ nur beim ersten Klick nach dem Öffnen: Wer das Vollbild verlässt, will es nicht gleich wieder.
   */
  vollbild(jetzt = false): void {
    if (this.offen && !this.voll && (jetzt || this.wartet) && navigator.userActivation?.isActive !== false) {
      this.wartet = false;
      this.fenster!.postMessage(VOLLBILD, { targetOrigin: location.origin, delegate: 'fullscreen' } as WindowPostMessageOptions);
    }
  }

  schliessen(): void {
    this.fenster?.close();
    this.ende();
  }

  private ende(): void {
    if (!this.fenster) {
      return;
    }
    this.fenster = null;
    const { node } = this.ablauf.panel;
    this.beobachter.disconnect();
    this.stile.disconnect();
    clearTimeout(this.geplant);
    this.geplant = 0;
    this.ablauf.panel.content.node.removeEventListener('wheel', this.loslassen);
    node.removeEventListener('pointermove', this.zeigen);
    node.removeEventListener('pointerleave', this.verbergen);
    this.ablauf.panel.content.node.removeEventListener('scroll', this.rollen, { capture: true });
    this.geaendert();
  }

  get zoom(): number {
    return Number(localStorage.getItem(ZOOM)) || 1.8;
  }
  groesse(um: number): void {
    localStorage.setItem(ZOOM, String(Math.max(1, Math.min(4, Math.round((this.zoom + um) * 10) / 10))));
    this.planen();
  }
  uhrzeit(): string {
    const s = Math.ceil((this.uhr - Date.now()) / 1000);
    return s > 0 ? `Noch ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Die Zeit ist um';
  }
  ticken(): void {
    const feld = this.offen && this.fenster!.document.querySelector<HTMLElement>('.binf-publikum-uhr');
    if (feld) {
      feld.hidden = !this.uhr;
      feld.textContent = this.uhr ? this.uhrzeit() : '';
    }
  }
  verdunkeln(): void {
    this.schwarz = !this.schwarz;
    this.planen();
  }

  // ---- Abgleich -----------------------------------------------------------------------

  private stileHolen(): void {
    const kopf = this.fenster?.document.head;
    if (!kopf) {
      return;
    }
    const neu = [...document.querySelectorAll<HTMLElement>('head style, link[rel=stylesheet]')].map(s => {
      const kopie = s.cloneNode(true) as HTMLElement;
      if (s instanceof HTMLLinkElement) {
        (kopie as HTMLLinkElement).href = s.href;
        kopie.addEventListener('load', () => this.planen());
      } else if (s instanceof HTMLStyleElement && !s.textContent && s.sheet) {
        kopie.textContent = [...s.sheet.cssRules].map(r => r.cssText).join('\n');
      }
      return kopie;
    });
    const eigene = el('style');
    eigene.textContent = document.adoptedStyleSheets.flatMap(b => [...b.cssRules].map(r => r.cssText)).join('\n');
    kopf.replaceChildren(el('title', '', 'Publikum – BINF Bench'), ...neu, eigene);
  }

  private aendern(liste: MutationRecord[]): void {
    for (const { target } of liste) {
      const teil = (target instanceof Element ? target : target.parentElement)?.closest(TEILE);
      if (teil) {
        this.schmutzig.add(teil);
      }
    }
    this.planen();
  }

  planen(): void {
    if (this.offen && !this.geplant) {
      this.geplant = window.setTimeout(() => {
        this.geplant = 0;
        this.abgleichen();
      }, 40);
    }
  }

  private abgleichen(): void {
    if (!this.offen) {
      return;
    }
    const w = this.fenster!;
    const d = w.document;
    const { panel, lektion, fuss } = this.ablauf;
    for (const { name, value } of [...document.body.attributes].filter(a => a.name.startsWith('data-') || a.name === 'class')) {
      d.body.setAttribute(name, value);
    }
    d.body.classList.add('binf-publikum');
    d.body.classList.toggle('binf-dunkel', this.schwarz);
    d.body.style.setProperty('--binf-zoom', String(this.zoom));
    d.body.classList.toggle('binf-voll', this.wartet || !!d.fullscreenElement || w.innerHeight >= w.screen.height - 1);

    const s = lektion.schritte[lektion.schritt];
    d.querySelector('.binf-publikum-kopf span')!.textContent = s ? s.titel : lektion.titel;
    d.querySelector('.binf-publikum-kopf strong')!.textContent = s ? `Schritt ${lektion.schritt + 1} von ${lektion.schritte.length}` : 'Rückblick';
    d.body.classList.toggle('binf-rueckblick', !s);
    this.ticken();

    // ---- Zellen: Nur Geändertes entsteht neu
    const halter = d.querySelector<HTMLElement>('.binf-publikum-zellen')!;
    const zellen: HTMLElement[] = [];
    if (this.schrittZuletzt !== lektion.schritt) {
      this.schrittZuletzt = lektion.schritt;
      this.zuletzt = null;
      this.anzahl = 0;
      halter.scrollTop = 0;
      this.schmutzig.clear();
      this.teile.clear();
    }
    for (const zelle of panel.content.widgets) {
      if (zelle.hasClass('binf-lektion-verdeckt')) {
        continue;
      }
      let huelle = this.teile.get(zelle.node);
      if (!huelle) {
        huelle = el('div');
        this.teile.set(zelle.node, huelle);
      }
      huelle.className = [...zelle.node.classList].filter(k => !/^jp-mod-(active|selected|editMode|commandMode)/.test(k)).join(' ');
      const quellen = [...zelle.node.children].filter(k => k.matches(TEILE));
      const kinder = quellen.map(q => {
        const alt = this.teile.get(q);
        if (alt && !this.schmutzig.has(q)) {
          return alt;
        }
        const neu = abbild(q, d);
        this.teile.set(q, neu);
        if (alt && zelle.model.type === 'code') {
          this.zuletzt = q;
        }
        return neu;
      });
      this.setzen(huelle, kinder);
      zellen.push(huelle);
    }
    if (zellen.length > this.anzahl && this.anzahl) {
      // Neu dazugekommen ist die Lösung oder eine Zelle zum Ausprobieren.
      const dazu = panel.content.widgets.find(z => zellen.indexOf(this.teile.get(z.node)!) >= 0 && !halter.contains(this.teile.get(z.node)!));
      this.zuletzt = dazu?.node ?? null;
    }
    this.anzahl = zellen.length;
    this.schmutzig.clear();
    this.setzen(halter, zellen);

    const inhalt = fuss.node.querySelector('.binf-lektion-inhalt');
    if (inhalt) {
      d.querySelector('footer')!.replaceChildren(abbild(inhalt, d));
    }
    const bank = document.getElementById('binf-werkbank');
    const seite = d.querySelector<HTMLElement>('.binf-publikum-seite')!;
    seite.hidden = !bank?.offsetParent;
    seite.replaceChildren(...(bank && !seite.hidden ? [abbild(bank, d)] : []));

    // Was gerade erklärt oder getippt wird, muss zu sehen sein.
    const neu = this.zuletzt && this.teile.get(this.zuletzt);
    const ziel = halter.querySelector('.binf-lektion-zeile, .binf-zeile, .binf-zeile-fehler') || (this.zuletzt?.matches(TEILE) && neu?.querySelector('.cm-cursor-primary, .jp-OutputArea-child:last-child')) || neu;
    ziel?.scrollIntoView({ block: 'nearest' });
  }

  private setzen(halter: HTMLElement, kinder: HTMLElement[]): void {
    if (halter.children.length !== kinder.length || kinder.some((k, i) => halter.children[i] !== k)) {
      halter.replaceChildren(...kinder);
    }
  }

  private loslassen = () => (this.zuletzt = null);

  private rollen = (e: Event) => {
    const von = e.target as HTMLElement;
    const nach = this.fenster?.document.querySelector('.binf-publikum-zellen');
    const weg = von.scrollHeight - von.clientHeight;
    if (nach && weg > 0 && von.contains(this.ablauf.panel.content.widgets[0]?.node ?? null)) {
      nach.scrollTop = (von.scrollTop / weg) * (nach.scrollHeight - nach.clientHeight);
    }
  };

  // ---- Zeiger ---------------------------------------------------------------------------

  private verbergen = () => this.punkt?.classList.remove('binf-an');

  /** Die Schrift ist im anderen Fenster größer. Deshalb zählt die Stelle im Element und nicht die auf dem Bildschirm. */
  private zeigen = (e: PointerEvent) => {
    const { punkt } = this;
    if (!punkt || !this.zeiger) {
      return this.verbergen();
    }
    const ziel = e.target as Element;
    const wurzel = ziel.closest(TEILE) ?? ziel.closest('.binf-lektion-inhalt');
    let gegen: Element | null | undefined = wurzel?.matches(TEILE) ? this.teile.get(wurzel) : this.fenster?.document.querySelector('.binf-lektion-inhalt');
    if (!wurzel || !gegen) {
      return this.verbergen();
    }
    const weg: number[] = [];
    for (let k = ziel; k !== wurzel; k = k.parentElement!) {
      weg.unshift([...k.parentElement!.children].indexOf(k));
    }
    for (const i of weg) {
      gegen = gegen?.children[i];
    }
    if (!gegen) {
      return this.verbergen();
    }
    const a = ziel.getBoundingClientRect();
    const b = gegen.getBoundingClientRect();
    const x = ziel.closest('.cm-content') ? (e.clientX - a.left) * (b.height / a.height || 1) : ((e.clientX - a.left) / (a.width || 1)) * b.width;
    punkt.style.transform = `translate(${b.left + x}px, ${b.top + ((e.clientY - a.top) / (a.height || 1)) * b.height}px)`;
    punkt.classList.add('binf-an');
  };
}
