/**
 * Das Fenster für den Beamer. Es zeigt live, was in der Lektion steht: Zellen beim Tippen, Ausgaben, Fragen, Erklärungen,
 * Variablen im Debugger. Es ist ein Abbild ohne eigene Bedienung, Meldungen und Notizen bleiben bei der Lehrperson.
 */
import { CodeCell } from '@jupyterlab/cells';
import type { CodeMirrorEditor } from '@jupyterlab/codemirror';

import type { Ablauf } from './ablauf.ts';
import { Anwendungsfenster, Anwendungsspiegel } from './anwendung.ts';
import { el, knopf } from './bau.ts';
import type { IBildschirm } from './bildschirme.ts';
import { gegenpunkt, type Paar } from './gleichlauf.ts';
import type { Modellfenster } from './modell.ts';

const VOLLBILD = 'binf-vollbild';
const ZOOM = 'binfbench-lektion-zoom';
/** Teile einer Zelle, die einzeln erneuert werden. So flackert eine Karte in der Ausgabe nicht beim Tippen. */
const TEILE = '.jp-Cell-inputWrapper, .jp-Cell-outputWrapper';
/** Was in einer Zelle selbst rollt: lange Codezeilen, breite Tabellen, hohe Ausgaben */
const ROLLT = '.cm-scroller, .jp-OutputArea, .jp-OutputArea-output, .jp-RenderedHTMLCommon';
/** So lange hält eine neue Marke die Ansicht bei sich, bis alles seinen Platz hat. */
const RUHE = 700;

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

/** Auf dem Beamer brechen lange Zeilen anders um als hier. Jede Nummer steht trotzdem neben ihrer Zeile. */
function nummernAngleichen(halter: HTMLElement): void {
  for (const editor of halter.querySelectorAll('.cm-editor')) {
    const zeilen = [...editor.querySelectorAll<HTMLElement>('.cm-content > .cm-line')];
    const hoehen = zeilen.map((z, i) => (zeilen[i + 1] ? zeilen[i + 1].offsetTop - z.offsetTop : z.offsetHeight));
    editor.querySelector<HTMLElement>('.cm-gutters')?.style.removeProperty('min-height');
    for (const spalte of editor.querySelectorAll('.cm-gutter')) {
      // Das unsichtbare erste Element hält nur die Breite.
      const marken = ([...spalte.children] as HTMLElement[]).filter(m => m.style.visibility !== 'hidden');
      if (marken.length === zeilen.length) {
        marken.forEach((m, i) => (m.style.height = `${hoehen[i]}px`));
      }
    }
  }
}

export class Publikum {
  private fenster: Window | null = null;
  private teile = new Map<Element, HTMLElement>();
  private schmutzig = new Set<Element>();
  private geplant = 0;
  private beobachter = new MutationObserver(liste => this.aendern(liste));
  private masse = new ResizeObserver(() => this.planen());
  private stile = new MutationObserver(() => this.stileHolen());
  /** Woran gerade gearbeitet wird. Das bleibt im Bild, bis die Lehrperson selbst weiterrollt. */
  private zuletzt: Element | null = null;
  private schrittZuletzt = -1;
  private anzahl = 0;
  /** Platz unter der letzten Zelle, damit sich auf dem Beamer auch das Ende zeigen lässt */
  private nachlauf = el('div', 'binf-publikum-nachlauf');
  /** Ab hier reicht das Bild auf dem Beamer nicht mehr */
  private grenze = el('div', 'binf-publikum-grenze', el('span', '', 'Ab hier nicht auf dem Beamer'));
  private punkt: HTMLElement | null = null;
  /** Liegt schon auf dem richtigen Bildschirm und wird beim nächsten Klick zum Vollbild. */
  private wartet = false;
  /** Ergänzt das Fenster nach jedem Abgleich, siehe live.ts */
  zusatz: ((d: Document) => void) | null = null;
  schwarz = false;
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
    d.body.replaceChildren(el('header', 'binf-publikum-kopf', el('span'), el('strong')), buehne, unten, vollbild, this.punkt, el('div', 'binf-publikum-schwarz'));
    // Piktogramme verweisen auf Formen, die nur im Hauptfenster stehen.
    const formen = document.getElementById('binf-symbol-uhr')?.closest('div');
    if (formen) {
      d.body.append(d.importNode(formen, true));
    }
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
    panel.content.node.addEventListener('touchmove', this.loslassen, { passive: true });
    panel.content.outerNode.addEventListener('pointerdown', this.ziehen);
    panel.content.outerNode.append(this.nachlauf);
    panel.node.append(this.grenze);
    this.masse.observe(panel.content.outerNode);
    fuss.node.addEventListener('scroll', this.rollen, { capture: true, passive: true });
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
    const { node, content } = this.ablauf.panel;
    content.node?.removeEventListener('touchmove', this.loslassen);
    content.outerNode?.removeEventListener('pointerdown', this.ziehen);
    this.ablauf.fuss.node.removeEventListener('scroll', this.rollen, { capture: true });
    this.masse.disconnect();
    this.nachlauf.remove();
    this.grenze.remove();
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
  verdunkeln(): void {
    this.schwarz = !this.schwarz;
    this.planen();
  }

  // ---- Abgleich -----------------------------------------------------------------------

  /** Der Editor ergänzt seine Regeln später, ohne dass sich am Dokument etwas ändert. Die Zahl der Regeln verrät es. */
  private regeln = -1;
  private stilePruefen(): void {
    const leer = [...document.head.querySelectorAll('style')].filter(s => !s.textContent).map(s => s.sheet);
    const regeln = [...document.adoptedStyleSheets, ...leer].reduce((n, b) => n + (b?.cssRules.length ?? 0), 0);
    if (regeln !== this.regeln) {
      this.regeln = regeln;
      this.stileHolen();
    }
  }

  private stileHolen(): void {
    const kopf = this.fenster?.document.head;
    if (!kopf) {
      return;
    }
    const text = (b: CSSStyleSheet) => [...b.cssRules].map(r => r.cssText).join('\n');
    const neu = [...document.querySelectorAll<HTMLStyleElement | HTMLLinkElement>('head style, link[rel=stylesheet]')].map(s => {
      const kopie = s.cloneNode(true) as HTMLElement;
      if (s instanceof HTMLStyleElement) {
        if (!s.textContent && s.sheet) {
          kopie.textContent = text(s.sheet);
        }
        return kopie;
      }
      // Die Farben sind hier schon geladen. Vorn sollen sie nicht noch einmal aus dem Netz kommen müssen.
      try {
        const regeln = text(s.sheet!).replace(/url\("(?!data:|#)([^"]+)"\)/g, (_, u) => `url("${new URL(u, s.href)}")`);
        return el('style', '', regeln);
      } catch {
        // Noch nicht geladen oder von einer anderen Adresse
        s.addEventListener('load', () => this.stileHolen(), { once: true });
        (kopie as HTMLLinkElement).href = (s as HTMLLinkElement).href;
        return kopie;
      }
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
    this.stilePruefen();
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

    // ---- Zellen: Nur Geändertes entsteht neu
    const halter = d.querySelector<HTMLElement>('.binf-publikum-zellen')!;
    const zellen: HTMLElement[] = [];
    const neue: Paar[] = [];
    if (this.schrittZuletzt !== lektion.schritt) {
      this.schrittZuletzt = lektion.schritt;
      this.zuletzt = null;
      this.frei = false;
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
        neue.push([q, neu]);
        if (zelle instanceof CodeCell && this.passiert(zelle, q) && alt) {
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
    for (const [q, neu] of neue) {
      const von = q.querySelectorAll(ROLLT);
      neu.querySelectorAll(ROLLT).forEach((n, i) => von[i] && this.mitrollen(von[i], n));
    }

    const inhalt = fuss.node.querySelector('.binf-lektion-inhalt');
    if (inhalt) {
      d.querySelector('footer')!.replaceChildren(abbild(inhalt, d));
    }
    this.zusatz?.(d);
    const bank = this.ablauf.datenbank?.node ?? document.getElementById('binf-werkbank');
    const seite = d.querySelector<HTMLElement>('.binf-publikum-seite')!;
    const { fenster } = this.ablauf;
    seite.classList.toggle('binf-mit-modell', !!fenster);
    if (this.spiegel && this.spiegel.quelle !== fenster) {
      this.spiegel.weg();
      this.spiegel = null;
    }
    if (fenster) {
      seite.hidden = false;
      if (fenster instanceof Anwendungsfenster) {
        if (!this.spiegel || !this.spiegel.rahmen.isConnected) {
          this.spiegel?.weg();
          this.spiegel = new Anwendungsspiegel(fenster, w);
          seite.replaceChildren(this.spiegel.rahmen);
        }
        void this.spiegel.angleichen();
      } else {
        this.modellSpiegeln(seite, fenster);
      }
    } else {
      seite.hidden = !bank?.offsetParent || bank.dataset.sicht === 'aus';
      seite.classList.toggle('binf-mit-db', !!this.ablauf.datenbank);
      seite.replaceChildren(...(bank && !seite.hidden ? [abbild(bank, d)] : []));
      this.datenbankAngleichen();
    }

    nummernAngleichen(halter);
    this.einpassen(d, halter);
    this.angleichen();
  }

  private spiegel: Anwendungsspiegel | null = null;

  /** Das Modell kommt als laufendes Bild vom Fenster der Lehrperson. Ein zweites Mal geladen wird es nicht. */
  private modellSpiegeln(seite: HTMLElement, modell: Modellfenster): void {
    const strom = modell.strom();
    let film = seite.querySelector('video');
    if (!film) {
      film = seite.ownerDocument.createElement('video');
      film.muted = film.autoplay = true;
      film.playsInline = true;
      seite.replaceChildren(film, el('ul', 'binf-publikum-legende'), el('span', 'binf-publikum-mass'));
    }
    const { titel, legende, mass } = modell.beiwerk();
    const [liste, zahl] = [seite.querySelector<HTMLElement>('.binf-publikum-legende')!, seite.querySelector<HTMLElement>('.binf-publikum-mass')!];
    liste.hidden = !legende.length;
    liste.replaceChildren(...(titel ? [el('li', '', el('strong', '', titel))] : []), ...legende.map(([farbe, name]) => {
      const feld = el('i');
      feld.style.background = farbe;
      return el('li', '', feld, el('span', '', name));
    }));
    zahl.hidden = !mass;
    if (mass && film.videoWidth) {
      const maas = Math.min(film.clientWidth / film.videoWidth, film.clientHeight / film.videoHeight);
      zahl.textContent = mass.text;
      zahl.style.left = `${film.clientWidth / 2 + (mass.x - 0.5) * film.videoWidth * maas}px`;
      zahl.style.top = `${film.clientHeight / 2 + (mass.y - 0.5) * film.videoHeight * maas}px`;
    }
    if (strom && film.srcObject !== strom) {
      film.srcObject = strom;
      void film.play().catch(() => undefined);
      modell.anstossen();
    }
  }

  /** Aufgabe und Antworten sollen ganz zu sehen sein. Reicht der Platz nicht, wird ihre Schrift kleiner. */
  private einpassen(d: Document, halter: HTMLElement): void {
    const unten = d.querySelector<HTMLElement>('footer')!;
    const gesamt = halter.parentElement!.getBoundingClientRect();
    const frei = unten.getBoundingClientRect().bottom - gesamt.top;
    const letzte = halter.lastElementChild?.getBoundingClientRect();
    const zellen = letzte ? letzte.bottom - halter.firstElementChild!.getBoundingClientRect().top + 24 * this.zoom : 0;
    // Zeilen ordnen und Werte eintragen stehen auf einem breiten Beamer neben dem Code, dort ist die ganze Höhe frei.
    const daneben = unten.getBoundingClientRect().left > gesamt.left + 10;
    const hoechstens = daneben ? frei : Math.max(frei / 2, frei - zellen);
    for (let z = this.zoom; ; z -= 0.1) {
      unten.style.setProperty('--binf-zoom-fuss', z.toFixed(2));
      unten.style.setProperty('--binf-hoechstens', `${Math.floor(hoechstens / z)}px`);
      if (z <= 1 || unten.scrollHeight <= unten.clientHeight + 1) {
        return;
      }
    }
  }

  // ---- Gleichlauf -----------------------------------------------------------------------

  private paare(umgekehrt = false): Paar[] {
    return this.ablauf.panel.content.widgets.flatMap(z => (z.hasClass('binf-lektion-verdeckt') ? [] : [...z.node.children])
      .map((q): Paar => [q, this.teile.get(q)!]).filter(([, n]) => n)
      .map(([q, n]): Paar => (umgekehrt ? [n, q] : [q, n])));
  }

  /**
   * Das Notebook der Lehrperson gibt vor, was vorn zu sehen ist: Die oberste Zeile ist in beiden Fenstern dieselbe.
   * Die Schrift ist auf dem Beamer größer. Was deshalb dort nicht mehr aufs Bild passt, ist hier abgeblendet.
   */
  private angleichen(): void {
    const d = this.fenster?.document;
    const nach = d?.querySelector<HTMLElement>('.binf-publikum-zellen');
    const von = this.ablauf.panel.content.outerNode;
    if (!d || !nach || !von?.clientHeight) {
      return;
    }
    const { zoom } = this;
    const hin = this.paare();
    const her = this.paare(true);
    const rand = () => nach.getBoundingClientRect();
    const oben = () => von.getBoundingClientRect().top;
    const gleich = () => {
      // Die erste Zelle hat oben etwas Luft. Ganz oben ist in beiden Fenstern ganz oben.
      if (von.scrollTop < 1) {
        nach.scrollTop = 0;
        return;
      }
      for (let i = 0; i < 3; i++) {
        const ziel = gegenpunkt(hin, oben(), zoom);
        const weg = ziel === null ? 0 : ziel - rand().top;
        if (Math.abs(weg) < 1) {
          return;
        }
        nach.scrollTop += weg / zoom;
      }
    };

    // Auch das Ende muss sich nach vorn holen lassen, selbst wenn hier schon alles zu sehen ist.
    const ende = her.at(-1)?.[0].getBoundingClientRect().bottom;
    let luft = 0;
    if (ende !== undefined && nach.scrollHeight > nach.clientHeight + 1) {
      const seite = gegenpunkt(her, ende - nach.clientHeight * (rand().height / nach.offsetHeight) + 8 * zoom, 1 / zoom)!;
      const unten = this.nachlauf.getBoundingClientRect().top;
      luft = Math.max(0, Math.ceil(von.clientHeight - (unten - seite)));
    }
    if (Math.abs(luft - this.nachlauf.offsetHeight) > 2) {
      this.nachlauf.style.height = `${luft}px`;
    }
    gleich();

    // Was gerade erklärt oder getippt wird, muss in beiden Fenstern zu sehen sein. Dafür rollen beide.
    const marke = von.querySelector('.binf-lektion-zeile, .binf-zeile, .binf-zeile-fehler');
    const folgt = marke && this.markeNeu(marke) ? marke : null;
    // In einem Teil zählt nur die Stelle, an der etwas passiert. Ohne sie bleibt die Ansicht stehen.
    const { zuletzt } = this;
    const stelle = folgt ?? (zuletzt?.matches(TEILE) ? zuletzt.querySelector('.cm-cursor-primary, .jp-OutputArea-child:last-child') : zuletzt);
    if (stelle?.isConnected) {
      const ziel = stelle.getBoundingClientRect();
      const unten = Math.min(von.getBoundingClientRect().bottom, gegenpunkt(her, rand().bottom, 1 / zoom) ?? Infinity);
      // Bei einer markierten Zeile gehören auch die Nachbarn ins Bild, etwa der Kommentar über einer Lücke.
      const rund = folgt ? Math.min(2.5 * ziel.height, (unten - oben()) / 4) : 4;
      const hoch = ziel.top - rund - oben();
      const weg = hoch < 0 ? hoch : Math.max(0, Math.min(ziel.bottom + rund - unten, hoch));
      if (ziel.height && Math.abs(weg) > 1) {
        von.scrollTop += weg;
        gleich();
      }
    }

    // Bis wohin reicht das Bild vorn?
    const bis = ende === undefined ? null : her.at(-1)![0].getBoundingClientRect().bottom > rand().bottom + 2 ? gegenpunkt(her, rand().bottom, 1 / zoom) : null;
    const hier = von.getBoundingClientRect();
    this.grenze.hidden = bis === null || bis > hier.bottom - 6;
    if (!this.grenze.hidden) {
      const platz = this.ablauf.panel.node.getBoundingClientRect();
      const y = Math.max(bis!, hier.top);
      Object.assign(this.grenze.style, { top: `${y - platz.top}px`, left: `${hier.left - platz.left}px`, width: `${von.clientWidth}px`, height: `${hier.bottom - y}px` });
    }

    const inhalt = this.ablauf.fuss.node.querySelector('.binf-lektion-inhalt');
    const unten = d.querySelector<HTMLElement>('footer')!;
    if (inhalt && unten.scrollHeight > unten.clientHeight + 1) {
      const rollt = inhalt.parentElement!.parentElement!;
      const ziel = gegenpunkt([[inhalt, unten.firstElementChild!]], rollt.getBoundingClientRect().top, zoom);
      unten.scrollTop = rollt.scrollTop < 1 || ziel === null ? 0 : unten.scrollTop + (ziel - unten.getBoundingClientRect().top) / zoom;
    }
  }

  /**
   * Tippen, den Cursor bewegen und Ausführen holen die Ansicht zu sich, die Ausgabe danach auch.
   * Wer inzwischen selbst gerollt hat, bleibt dort, bis er wieder tippt oder ausführt.
   */
  private frei = false;
  private taten = new WeakMap<CodeCell, { text: string; lauf: string }>();
  private passiert(zelle: CodeCell, teil: Element): boolean {
    const stelle = zelle.editor?.getCursorPosition();
    const text = [zelle.model.sharedModel.getSource(), stelle?.line, stelle?.column].join();
    const lauf = teil.parentElement!.querySelector('.jp-InputPrompt')?.textContent ?? '';
    const vorher = this.taten.get(zelle);
    this.taten.set(zelle, { text, lauf });
    const getippt = !!vorher && vorher.text !== text;
    // „[*]“ heißt: Die Zelle läuft. Aus „[*]“ wird „[3]“, das ist keine neue Tat.
    if (getippt || (vorher && vorher.lauf !== lauf && !vorher.lauf.includes('*'))) {
      this.frei = false;
    }
    return getippt || (teil.matches('.jp-Cell-outputWrapper') && !this.frei);
  }

  /** Eine neue Marke holt die Ansicht kurz zu sich, bis alles seinen Platz hat. Danach darf man weg von ihr. */
  private marke = '';
  private markeBis = 0;
  private markeNeu(marke: Element): boolean {
    const zelle = this.ablauf.panel.content.widgets.find(z => z.node.contains(marke));
    const sicht = (zelle?.editor as CodeMirrorEditor | null | undefined)?.editor;
    const wo = [this.schrittZuletzt, this.ablauf.stufeJetzt, zelle?.id, sicht?.state.doc.lineAt(sicht.posAtDOM(marke)).number].join();
    if (wo !== this.marke) {
      this.marke = wo;
      this.markeBis = performance.now() + RUHE;
    }
    return performance.now() < this.markeBis;
  }

  private setzen(halter: HTMLElement, kinder: HTMLElement[]): void {
    if (halter.children.length !== kinder.length || kinder.some((k, i) => halter.children[i] !== k)) {
      halter.replaceChildren(...kinder);
    }
  }

  private loslassen = () => {
    this.zuletzt = null;
    this.markeBis = 0;
    this.frei = true;
  };
  /** Ziehen am Rollbalken */
  private ziehen = (e: PointerEvent) => {
    if (e.target === e.currentTarget) {
      this.loslassen();
      window.addEventListener('pointerup', this.loslassen, { once: true });
    }
  };

  /** Die Tabellen neben dem Code: oben steht in beiden Fenstern dieselbe Zeile, und was sich geändert hat, ist zu sehen. */
  private datenbankAngleichen(): void {
    const von = this.ablauf.datenbank?.node.querySelector<HTMLElement>('.binf-db-flaeche');
    const seite = this.fenster?.document.querySelector<HTMLElement>('.binf-publikum-seite');
    const nach = seite?.querySelector('.binf-db-flaeche');
    if (!von || !seite || !nach) {
      return;
    }
    for (const t of nach.querySelectorAll<HTMLElement>('.binf-sql-raster table')) {
      // Auf dem Beamer ist anders viel Platz als hier.
      t.style.zoom = '1';
      const passt = t.parentElement!.clientWidth / t.offsetWidth;
      t.style.zoom = String(passt < 1 ? Math.max(0.75, Math.floor(passt * 100) / 100) : 1);
    }
    const faktor = this.zoom * 0.7;
    seite.scrollTop = 0;
    if (von.scrollTop > 0) {
      const ziel = gegenpunkt([[von, nach]], von.getBoundingClientRect().top, faktor);
      seite.scrollTop = (ziel ?? 0) - seite.getBoundingClientRect().top;
    }
    const rand = seite.getBoundingClientRect();
    const neu = [...nach.querySelectorAll('[data-art]')].at(-1)?.getBoundingClientRect();
    if (neu && neu.bottom > rand.bottom) {
      seite.scrollTop += neu.bottom - rand.bottom + 12;
    }
  }

  private rollen = (e: Event) => {
    const von = e.target as Element;
    if (von.closest?.('.binf-db')) {
      this.datenbankAngleichen();
      return;
    }
    if (!von.closest?.(TEILE)) {
      this.angleichen();
      return;
    }
    const nach = this.partner(von);
    if (nach) {
      this.mitrollen(von, nach);
    }
  };
  private mitrollen(von: Element, nach: Element): void {
    if (von.scrollLeft || nach.scrollLeft) {
      nach.scrollLeft = (von.scrollLeft * nach.scrollWidth) / von.scrollWidth;
    }
    if (von.scrollTop || nach.scrollTop) {
      nach.scrollTop = (von.scrollTop * nach.scrollHeight) / von.scrollHeight;
    }
  }

  /** Dasselbe Element im Fenster für den Beamer */
  private partner(ziel: Element): Element | null {
    const wurzel = ziel.closest(TEILE) ?? ziel.closest('.binf-lektion-inhalt');
    let gegen: Element | null | undefined = wurzel?.matches(TEILE) ? this.teile.get(wurzel) : this.fenster?.document.querySelector('.binf-lektion-inhalt');
    if (!wurzel || !gegen) {
      return null;
    }
    const weg: number[] = [];
    for (let k = ziel; k !== wurzel; k = k.parentElement!) {
      weg.unshift([...k.parentElement!.children].indexOf(k));
    }
    for (const i of weg) {
      gegen = gegen?.children[i];
    }
    return gegen ?? null;
  }

  // ---- Zeiger ---------------------------------------------------------------------------

  private verbergen = () => this.punkt?.classList.remove('binf-an');

  /** Die Schrift ist im anderen Fenster größer. Deshalb zählt die Stelle im Element und nicht die auf dem Bildschirm. */
  private zeigen = (e: PointerEvent) => {
    const { punkt } = this;
    if (!punkt || !this.zeiger) {
      return this.verbergen();
    }
    const ziel = e.target as Element;
    const gegen = this.partner(ziel);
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
