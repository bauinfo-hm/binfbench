/** KI-Fenster: Fragen zum Modell stellen und Skripte fürs Programmierfenster schreiben lassen. Gesprochen wird mit dem eigenen Schlüssel, direkt vom Browser aus. */
import type { IAnzeige } from '../../../extensions/ki-fragen/src/arbeit.ts';
import { Gespraech } from '../../../extensions/ki-fragen/src/gespraech.ts';
import { bildknopf, bildreihe, bildtaste, el, fragen, gedrueckt, hinweis, knopf, kopfzeile, symbol, taste } from '../oberflaeche.ts';
import type { Programm } from '../programm.ts';
import { markdown } from '../text.ts';
import type { Umgebung } from '../umgebung.ts';
import { KiArbeit, type Modus } from './arbeit.ts';
import { empfaenger, trennen, verbinden, zugang } from './zugang.ts';

const MODUS = 'binf-ifc-ki-modus';
/** Beide öffnen sich im eigenen Hochschulkonto. Hier wird nichts gesendet, nur ein Tab geöffnet. */
const DIENSTE: [string, string][] = [['Gemini', 'https://gemini.google.com/app'], ['Copilot', 'https://m365.cloud.microsoft/chat']];

interface IKiAnzeige extends IAnzeige {
  erlauben(frage: string, inhalt: string, ja: string, nein?: string): Promise<boolean>;
}
export interface IKiRufe {
  da(): Programm | null;
  programm(): Promise<Programm>;
  /** Zeigt, was die Farben im Bild bedeuten */
  legende(): void;
  schliessen(): void;
}

export class Ki {
  readonly node = el('aside', 'ki');
  private arbeit: KiArbeit;
  private gespraech = new Gespraech();
  private verlauf = el('div', 'kiverlauf');
  private feld = el('textarea');
  private abbruch: AbortController | null = null;
  /** Für diese Modelle ist schon entschieden, ob die KI sie lesen darf. Nach dem Neuladen fragt sie wieder. */
  private gefragt = new Set<string>();
  private frei: HTMLButtonElement;
  private verbindung: HTMLButtonElement;
  private los = el('button', 'haupt taste');

  constructor(private u: Umgebung, private r: IKiRufe) {
    this.arbeit = new KiArbeit(u, () => r.da(), () => r.programm(), () => r.legende());
    this.arbeit.modus = localStorage.getItem(MODUS) === 'bauen' ? 'bauen' : 'lernen';
    this.node.setAttribute('aria-label', 'KI fragen');
    this.verlauf.setAttribute('aria-live', 'polite');
    this.frei = bildtaste('augezu', 'Modell freigeben', () => this.freigeben(!this.arbeit.frei));
    this.verbindung = bildtaste('schluessel', 'KI verbinden', () => this.umschalten());
    Object.assign(this.feld, { rows: 2 });
    this.feld.setAttribute('aria-label', 'Deine Frage an die KI');
    this.feld.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        this.abbruch || void this.senden(this.feld.value);
      }
    });
    const form = el('form', 'kifrage', this.feld, this.los);
    this.los.type = 'submit';
    form.addEventListener('submit', e => {
      e.preventDefault();
      this.abbruch ? this.abbruch.abort() : void this.senden(this.feld.value);
    });
    this.node.append(
      kopfzeile('KI fragen', 'Frag nach dem Modell oder lass dir beim Programmieren helfen. **Lernen** erklärt und gibt Hinweise, **Bauen** schreibt mit dir Skripte ins Programmierfenster. Bevor die KI etwas aus deinem Modell erfährt oder Code ausführt, fragt sie dich. KI macht Fehler, prüf die Antworten am Modell.',
        this.frei, bildtaste('loeschen', 'Neues Gespräch', () => this.leeren(), 'Löscht, was hier steht. Die KI fängt von vorn an.'), this.verbindung, bildknopf('beenden', 'KI schließen', () => r.schliessen())),
      bildreihe<Modus>('Modus', [['lernen', 'erklaeren', 'Lernen', 'Erklärt Modell, IFC und Code. Lösungen verrät sie nicht.'], ['bauen', 'programm', 'Bauen', 'Schreibt mit dir ein Skript ins Programmierfenster.']], this.arbeit.modus, m => {
        this.arbeit.modus = m;
        localStorage.setItem(MODUS, m);
        this.zeichnen();
      }),
      this.verlauf, form);
    u.bei(['modelle', 'auswahl'], () => this.node.isConnected && this.zeichnen());
    this.zeichnen();
  }

  fokus(): void {
    this.zeichnen();
    this.feld.focus();
  }

  private zeichnen(): void {
    const { arbeit } = this, laeuft = !!this.abbruch, verbunden = !!zugang();
    this.los.replaceChildren(symbol(laeuft ? 'anhalten' : 'senden'), el('span', '', laeuft ? 'Stopp' : 'Fragen'));
    this.feld.placeholder = arbeit.modus === 'lernen' ? 'Was möchtest du wissen?' : 'Was soll das Skript tun?';
    this.node.querySelectorAll<HTMLButtonElement>('.reihe button').forEach(k => (k.disabled = laeuft));
    const wort = (k: HTMLButtonElement, zeichen: string, name: string, hilfe: string) => {
      k.replaceChildren(symbol(zeichen), el('span', '', name));
      k.dataset.tipp = `${name}\n${hilfe}`;
    };
    wort(this.frei, arbeit.frei ? 'auge' : 'augezu', arbeit.frei ? 'Modell ist freigegeben' : 'Modell ist nicht freigegeben', arbeit.frei ? 'Die KI darf Angaben daraus lesen. Ein Klick nimmt das zurück.' : 'Die KI weiß nichts über dein Modell. Ein Klick erlaubt es ihr.');
    gedrueckt(this.frei, arbeit.frei);
    this.frei.disabled = laeuft;
    wort(this.verbindung, 'schluessel', verbunden ? 'Trennen' : 'KI verbinden', verbunden ? `Löscht deinen Schlüssel aus diesem Browser. Er gilt für ${empfaenger()}.` : 'Einmal den eigenen Schlüssel eintragen, zum Beispiel von der GWDG');
    this.verlauf.querySelector('.kianfang')?.remove();
    if (!this.verlauf.childElementCount) {
      this.verlauf.append(this.anfang(verbunden));
    }
  }
  /** Solange nichts gefragt ist: Vorschläge, die zu dem passen, was gerade offen ist. */
  private anfang(verbunden: boolean): HTMLElement {
    const { u } = this, n = u.auswahl.length, code = !!this.r.da()?.inhalt.some(z => z.quelle.trim());
    const vorschlaege: [string, string, string][] = this.arbeit.modus === 'lernen' ? [
      ['haus', 'Was ist das für ein Modell?', 'Was ist das für ein Modell? Beschreib mir kurz Aufbau, Geschosse und die wichtigsten Bauteile.'],
      n ? ['zeiger', n === 1 ? 'Was habe ich ausgewählt?' : `Was sind diese ${n} Bauteile?`, 'Erklär mir, was ich gerade ausgewählt habe und was die wichtigsten Angaben bedeuten.'] : ['farbe', 'Welche Wände sind tragend?', 'Welche Wände sind tragend und welche nicht? Färbe sie ein.'],
      ['pruefen', 'Welche Angaben fehlen?', 'Welche üblichen Angaben fehlen bei Wänden, Türen und Fenstern in diesem Modell? Zeig mir die betroffenen Bauteile.'],
      ...(code ? [['code', 'Erklär mir das Programm', 'Erklär mir, was das Programm im Programmierfenster macht, Schritt für Schritt.'] as [string, string, string]] : [['frage', 'Stell mir Fragen zum Modell', 'Stell mir drei kurze Fragen zu diesem Modell und zu IFC, immer nur eine auf einmal. Warte auf meine Antwort.'] as [string, string, string]])
    ] : [
      ['farbe', 'Wände nach Dicke einfärben', 'Schreib mir ein Skript, das alle Wände nach ihrer Dicke einfärbt.'],
      ['tabelle', 'Mengen je Geschoss als Tabelle', 'Schreib mir ein Skript, das die Volumen der Wände je Geschoss als Tabelle ausgibt.'],
      ['pruefen', 'Eine Prüfregel schreiben', 'Schreib mir eine Prüfregel: Jede Tür soll einen Feuerwiderstand haben. Färbe ein, wo er fehlt.'],
      ...(code ? [['fehler', 'Fehler im Programm beheben', 'Such den Fehler in meinem Programm, behebe ihn und erklär mir, woran es lag.'] as [string, string, string]] : [])
    ];
    return el('div', 'kianfang', ...(verbunden ? [] : [el('p', '', 'Mit deinem eigenen Schlüssel antwortet die KI direkt hier. Voreingestellt ist die GWDG, ein Dienst für Hochschulen.'), el('div', 'leiste', taste('schluessel', 'KI verbinden', () => this.umschalten(), '', 'haupt'))]),
      ...vorschlaege.map(([zeichen, kurz, lang]) => taste(zeichen, kurz, () => this.senden(lang, kurz), '', 'vorschlag')));
  }

  private leeren(): void {
    this.abbruch?.abort();
    this.gespraech = new Gespraech();
    this.verlauf.replaceChildren();
    this.zeichnen();
  }
  private async umschalten(): Promise<void> {
    if (zugang()) {
      if ((await fragen('KI trennen?', ['Dein Schlüssel wird aus diesem Browser gelöscht, auch für die Programmierumgebung.'], 'Trennen')) === null) {
        return;
      }
      this.abbruch?.abort();
      trennen();
      hinweis('Die KI ist getrennt, dein Schlüssel ist gelöscht.');
    } else if ((await verbinden()) === 'kopieren') {
      this.feld.value.trim() ? await this.kopieren(this.feld.value.trim()) : hinweis('Schreib zuerst deine Frage ins Feld.');
    }
    this.zeichnen();
    this.feld.focus();
  }

  // ---- Zustimmung

  private freigeben(ja: boolean): void {
    this.arbeit.frei = ja;
    this.u.modelle.forEach(m => this.gefragt.add(m.summe));
    if (!ja && this.verlauf.querySelector('.kiantwort')) {
      this.zeile('kihinweis', 'Ab jetzt erfährt die KI nichts Neues aus dem Modell. Was schon im Gespräch steht, kennt sie, bis du ein neues beginnst.');
    }
    this.zeichnen();
  }
  /** Kommt ein Modell dazu, zählt die alte Antwort dafür nicht. */
  private async zustimmung(anzeige: IKiAnzeige): Promise<void> {
    if (this.u.modelle.every(m => this.gefragt.has(m.summe))) {
      return;
    }
    const namen = this.u.modelle.map(m => m.name);
    this.freigeben(await anzeige.erlauben(`Darf die KI Angaben aus ${namen.length > 1 ? 'diesen Modellen' : 'diesem Modell'} lesen?`,
      `${namen.join(', ')}\n\nAn ${empfaenger()} gehen: Dateiname, Bauteilarten, Geschosse, was du ausgewählt hast, und zu deinen Fragen Namen, Eigenschaften, Mengen und Material der Bauteile. Auch Ausgaben deines Programms.\n\nDie IFC-Datei selbst bleibt auf deinem Gerät. Bei Modellen aus einem Büro frag vorher, ob du das darfst. Ohne Erlaubnis gehen nur deine Frage und der Code aus dem Programmierfenster hinaus.`, 'Erlauben', 'Ohne Modell fragen'));
  }

  // ---- Gespräch

  /** kurz steht im Verlauf, lang bekommt die KI */
  async senden(lang: string, kurz = lang): Promise<void> {
    const frage = lang.trim();
    if (!frage || this.abbruch) {
      return;
    }
    if (!zugang()) {
      const wie = await verbinden();
      this.zeichnen();
      if (wie === 'kopieren') {
        await this.kopieren(frage);
      }
      if (wie !== 'verbunden') {
        return;
      }
    }
    const abbruch = (this.abbruch = new AbortController());
    this.arbeit.abbruch = abbruch.signal;
    this.verlauf.querySelector('.kianfang')?.remove();
    this.zeile('kisagt', kurz.trim());
    this.feld.value = '';
    const warten = this.zeile('kihinweis denkt', 'Die KI denkt nach …'), anzeige = this.anzeige(abbruch.signal, warten);
    this.zeichnen();
    try {
      await this.zustimmung(anzeige);
      if (this.arbeit.modus === 'bauen') {
        await this.r.programm(); // damit die KI sieht, was dort schon steht
      }
      await this.gespraech.fragen(zugang()!, this.arbeit, 'bauen', frage, anzeige, abbruch.signal);
    } catch (e) {
      if (abbruch.signal.aborted) {
        this.zeile('kihinweis', 'Angehalten.');
      } else {
        console.warn(e);
        this.zeile('kifehler', (e as Error).message);
        this.feld.value ||= frage;
      }
    } finally {
      warten.remove();
      if (this.abbruch === abbruch) {
        this.abbruch = null;
      }
      this.zeichnen();
    }
  }
  private zeile(art: string, ...inhalt: (Node | string)[]): HTMLElement {
    const z = el('div', art, ...inhalt);
    this.verlauf.append(z);
    this.unten();
    return z;
  }
  private unten(): void {
    this.verlauf.scrollTop = this.verlauf.scrollHeight;
  }
  private anzeige(signal: AbortSignal, warten: HTMLElement): IKiAnzeige {
    // „Die KI denkt nach“ steht immer ganz unten.
    const ansEnde = () => {
      warten.isConnected && this.verlauf.append(warten);
      this.unten();
    };
    return {
      antwort: () => {
        const blase = this.zeile('kiantwort');
        ansEnde();
        let text = '', uhr = 0;
        return {
          mehr: teil => {
            text += teil;
            uhr ||= window.setTimeout(() => {
              uhr = 0;
              blase.replaceChildren(markdown(text));
              this.unten();
            }, 80);
          },
          fertig: () => {
            clearTimeout(uhr);
            blase.replaceChildren(this.antwort(text));
            this.unten();
          }
        };
      },
      hinweis: text => {
        // Fünfmal dasselbe hintereinander sagt nicht mehr als einmal.
        const letzte = warten.isConnected ? warten.previousElementSibling : this.verlauf.lastElementChild;
        letzte?.className === 'schritt' && letzte.textContent === text || this.zeile('schritt', text);
        ansEnde();
      },
      erlauben: (frage, inhalt, ja, nein = 'Nicht') => new Promise((fertig, ablehnen) => {
        const code = ja !== 'Erlauben';
        const antworten = (wert: boolean) => {
          karte.replaceWith(...(wert && code ? [] : [el('div', 'schritt', code ? 'Nicht erlaubt' : wert ? 'Modell ist freigegeben' : 'Ohne Angaben aus dem Modell')]));
          warten.hidden = false;
          ansEnde();
          fertig(wert);
        };
        const karte = this.zeile('erlaubnis', el('strong', '', frage), code ? el('pre', '', inhalt) : el('div', 'absaetze', ...inhalt.split('\n\n').map(t => el('p', '', t))),
          el('div', 'leiste', knopf(ja, () => antworten(true), 'haupt'), knopf(nein, () => antworten(false))));
        warten.hidden = true;
        this.unten();
        karte.querySelector('button')!.focus({ preventScroll: true });
        signal.addEventListener('abort', () => {
          karte.remove();
          ablehnen(signal.reason);
        }, { once: true });
      })
    };
  }

  /** Die fertige Antwort: Kennungen werden zu Links ins Modell, Code lässt sich ins Programm übernehmen. */
  private antwort(text: string): HTMLElement {
    const m = markdown(text, (code, sprache) => [el('div', 'leiste enge', ...(/^(py|python|)$/i.test(sprache) ? [taste('einsetzen', 'Ins Programm', async () => (await this.r.programm()).neueZelle(code), 'Als neue Zelle ins Programmierfenster. Ausgeführt wird sie erst, wenn du es willst.')] : []),
      taste('kopieren', 'Kopieren', () => navigator.clipboard.writeText(code).then(() => hinweis('Kopiert.', 2000), () => hinweis('Kopieren geht in diesem Browser nicht. Markiere den Code selbst.'))))]);
    const lauf = document.createTreeWalker(m, NodeFilter.SHOW_TEXT), texte: Text[] = [];
    while (lauf.nextNode()) {
      (lauf.currentNode.parentElement!.closest('pre, a') ?? null) || texte.push(lauf.currentNode as Text);
    }
    for (const t of texte) {
      const teile = t.data.split(/((?<![\w$])[0-3][\w$]{21}(?![\w$]))/);
      const neu = teile.map((x, i): Node | string => {
        const b = i % 2 ? this.arbeit.zuKennung(x) : undefined;
        if (!b) {
          return x;
        }
        const name = b.modell.nameVon(b.id) || b.klasse, schon = (t.parentElement!.closest('p, li, td, h3, h4')?.textContent ?? '').includes(name);
        const k = knopf(schon ? 'zeigen' : name, () => this.u.hinsehen([b]), 'verweis');
        k.dataset.tipp = `${name}\nIm Modell zeigen`;
        k.setAttribute('aria-label', `${name} im Modell zeigen`);
        return k;
      });
      if (neu.some(x => typeof x !== 'string')) {
        t.parentElement!.tagName === 'CODE' && teile.every((x, i) => i % 2 || !x) ? t.parentElement!.replaceWith(...neu) : t.replaceWith(...neu);
      }
    }
    return m;
  }

  /** Der Weg ohne Schlüssel: Text kopieren und die KI des Hochschulkontos in einem neuen Tab öffnen. */
  private async kopieren(frage: string): Promise<void> {
    const feld = el('textarea'), mit = el('input'), vorher = this.arbeit.frei;
    const fuellen = () => {
      this.arbeit.frei = mit.checked;
      feld.value = this.arbeit.zumKopieren(this.arbeit.modus, frage);
      this.arbeit.frei = vorher;
    };
    Object.assign(mit, { type: 'checkbox', checked: vorher });
    Object.assign(feld, { rows: 10, readOnly: true });
    feld.setAttribute('aria-label', 'Dieser Text wird kopiert');
    mit.addEventListener('change', fuellen);
    fuellen();
    const los = async (name: string, url: string) => {
      // Erst kopieren: Sobald der neue Tab vorne ist, sperrt der Browser die Zwischenablage.
      const gut = await navigator.clipboard.writeText(feld.value).then(() => true, () => {
        feld.select();
        return document.execCommand('copy');
      });
      if (!gut) {
        return hinweis('Kopieren hat nicht geklappt. Markiere den Text und kopiere ihn von Hand.');
      }
      window.open(url, '_blank', 'noopener');
      feld.closest('dialog')!.close();
      hinweis(`Der Text ist kopiert. Füge ihn in ${name} mit Strg+V ein (Mac: Cmd+V).`, 12_000);
    };
    await fragen('Im eigenen Hochschulkonto fragen', ['Deine Frage wird kopiert. Melde dich im neuen Tab mit deinem Hochschulkonto an und füge den Text ein. Gesendet wird erst, was du dort selbst einfügst.', el('label', 'haken', mit, el('span', '', 'Mit Angaben aus dem Modell und Ausgaben des Programms')), feld,
      el('div', 'leiste', ...DIENSTE.map(([n, url]) => knopf(`Kopieren und ${n} öffnen`, () => los(n, url))))], 'Schließen', undefined, '');
  }
}
