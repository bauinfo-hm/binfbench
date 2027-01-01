/**
 * Live-Runde zu einer Vorführung: QR-Code und ID auf dem Beamer, die Frage eines Schritts zur Abstimmung stellen, Summen
 * sehen. Alles ist freiwillig. Fällt der Dienst aus, läuft die Vorführung ohne ihn weiter.
 */
import { InputDialog, Notification } from '@jupyterlab/apputils';

import { type Ablauf, FRAGEN } from './ablauf.ts';
import { bildknopf, el, knopf, satz, symbol } from './bau.ts';
import { type IArbeitsschritt, stufen } from './format.ts';
import { DIENST, ENDE, Leitung, pruefen, SIGNALE, type Zustand } from './leitung.ts';
import { auswerten, buchstabe, frageZu, type IErgebnis, type ILage, inWorten, type Stimmen } from './umfrage.ts';

const SCHLUESSEL = 'binfbench-live-schluessel';
const RUNDE = 'binfbench-live-runde';
const SEITE = 'binfbench-live-ecke';

interface IRunde {
  id: string;
  zutritt: string;
  qr: { n: number; d: string };
}
interface IStand {
  da: number;
  stimmen: Record<string, number>;
  signale: Record<string, number>;
  /** Hat der Dienst gerade eine Frage? */
  frage?: boolean;
}
/** Eine gestellte Frage mit ihrem letzten Stand */
interface IGestellt {
  /** Schritt der Lektion, von 0 an */
  schritt: number;
  lage: ILage;
  richtig?: string;
  stimmen: Stimmen;
  da: number;
}
const ZUSTAND: Record<Zustand, [kurz: string, lang: string]> = {
  prueft: ['wird geprüft', 'Der Live-Dienst wird gerade geprüft.'],
  bereit: ['bereit', 'Der Live-Dienst läuft und ist von hier aus erreichbar.'],
  netz: ['vom Netz blockiert', 'Der Live-Dienst läuft, aber dieses Netz lässt die Live-Verbindung nicht durch. Versuch es mit einem anderen WLAN oder dem Hotspot am Handy.'],
  alt: ['veraltet', 'Der Live-Dienst läuft, ist aber älter als diese BINF Bench. Auf dem Server fehlt noch die neue Fassung (deploy.sh).'],
  seite: ['neuer als diese Seite', 'Der Live-Dienst ist neuer als diese geöffnete BINF Bench. Lade die Seite neu.'],
  weg: ['nicht erreichbar', 'Der Live-Dienst antwortet nicht. Die Vorführung läuft ohne ihn ganz normal.']
};
const LEER: IStand = { da: 0, stimmen: {}, signale: {} };

async function holen(schluessel: string, alt: object | null): Promise<IRunde> {
  const antwort = await fetch(`${DIENST}/neu`, { method: 'POST', body: JSON.stringify({ schluessel, ...alt }), signal: AbortSignal.timeout(10_000) });
  if (!antwort.ok) {
    throw Object.assign(new Error(), { status: antwort.status });
  }
  return antwort.json();
}

export class Live {
  static readonly moeglich = !!DIENST;
  private runde: IRunde | null = null;
  private leitung: Leitung | null = null;
  private stand = LEER;
  private lage: ILage | null = null;
  private richtig: string | undefined;
  /** Alle Fragen dieser Runde, die jüngste zuletzt */
  private verlauf: IGestellt[] = [];
  /** Wie viele Rückmeldungen bei welchem Schritt kamen */
  private gemeldet = new Map<number, Record<string, number>>();
  /** Ist die Live-Ansicht statt des Ablaufs zu sehen? */
  ansicht = false;
  private zustand: Zustand = 'prueft';
  private probe = 0;
  /** Zu welchem Schritt die Frage gehört */
  private fuer = -1;
  private gross = true;
  private gesperrt = false;
  private verbunden = false;
  private vorbei = false;

  /** zeigen: Ansicht neu aufbauen. zahlen: nur Zahlen erneuern, damit kein Klick verloren geht, während Stimmen eintreffen. */
  constructor(private ablauf: Ablauf, private zeigen: () => void, private zahlen: () => void) {
    if (Live.moeglich) {
      void this.proben();
      this.probe = window.setInterval(() => !document.hidden && !this.runde && void this.proben(), 60_000);
    }
  }

  private async proben(): Promise<void> {
    const z = await pruefen();
    if (!this.vorbei && z !== this.zustand) {
      this.zustand = z;
      this.zeigen();
    }
  }

  /** Punkt am Piktogramm: Läuft der Dienst? Auch ohne Farbe zu unterscheiden. */
  knopfStarten(): HTMLButtonElement {
    const [kurz, lang] = ZUSTAND[this.zustand];
    const k = bildknopf('live', `Live-Runde starten, Dienst ${kurz}`, () => this.starten(), `Live-Runde starten: Die Studierenden machen am Laptop oder Handy mit. Freiwillig und ohne Namen. ${lang}`);
    k.append(this.punkt(this.zustand === 'bereit' ? 'gut' : this.zustand === 'prueft' ? 'wartet' : 'schlecht'));
    return k;
  }

  private punkt(lage: 'gut' | 'wartet' | 'schlecht'): HTMLElement {
    const p = el('i', 'binf-live-punkt', lage === 'schlecht' ? '!' : '');
    p.dataset.lage = lage;
    p.setAttribute('aria-hidden', 'true');
    return p;
  }

  get laeuft(): boolean {
    return !!this.runde;
  }

  async starten(): Promise<void> {
    // Mit einem zu alten Dienst käme man zwar hinein, aber keine Frage käme an.
    this.zustand = await pruefen();
    if (this.vorbei || this.runde) {
      return;
    }
    if (this.zustand !== 'bereit') {
      this.zeigen();
      Notification.warning(ZUSTAND[this.zustand][1], { autoClose: 15_000 });
      return;
    }
    let schluessel = localStorage.getItem(SCHLUESSEL);
    let titel = 'Live-Runde starten';
    for (;;) {
      if (!schluessel) {
        schluessel = (await InputDialog.getPassword({ title: titel, label: 'Dozentenschlüssel. Er bleibt in diesem Browser gespeichert.', okLabel: 'Starten', cancelLabel: 'Abbrechen' })).value;
        if (!schluessel || this.vorbei) {
          return;
        }
      }
      try {
        // Nach dem Neuladen der Seite geht es mit derselben ID weiter.
        const runde = await holen(schluessel, JSON.parse(sessionStorage.getItem(RUNDE) ?? 'null'));
        if (this.vorbei || this.runde) {
          return;
        }
        localStorage.setItem(SCHLUESSEL, schluessel);
        return this.verbinden(runde, schluessel);
      } catch (fehler) {
        if ((fehler as { status?: number }).status !== 401) {
          Notification.warning((fehler as { status?: number }).status === 503 ? 'Es laufen gerade zu viele Live-Runden.' : ZUSTAND.weg[1], { autoClose: 8000 });
          void this.proben();
          return;
        }
        localStorage.removeItem(SCHLUESSEL);
        schluessel = null;
        titel = 'Dieser Schlüssel stimmt nicht';
      }
    }
  }

  private verbinden(runde: IRunde, schluessel: string): void {
    const { id, zutritt } = (this.runde = runde);
    this.gross = true;
    this.gesperrt = false;
    this.lage = null;
    this.stand = LEER;
    this.verlauf = [];
    this.gemeldet.clear();
    sessionStorage.setItem(RUNDE, JSON.stringify({ id, zutritt }));
    this.leitung = new Leitung(id, `D${zutritt}`, {
      nachricht: m => {
        const neu = !this.verbunden;
        this.verbunden = true;
        if (m.art === 'stand') {
          const vorher = this.stand.signale;
          this.stand = m;
          this.mitschreiben(vorher);
          return neu ? this.zeigen() : this.zahlen();
        }
        // Was vorn gilt, weiß diese Ansicht. Der Dienst hat es nach einem Neustart vergessen.
        this.leitung!.senden({ art: 'tuer', zu: this.gesperrt });
        this.leitung!.senden({ art: 'lage', lage: this.lage });
        this.zeigen();
      },
      getrennt: () => {
        this.verbunden = false;
        this.zeigen();
      },
      ende: code => {
        this.aufraeumen();
        if (code !== ENDE.runde) {
          Notification.warning(code === ENDE.ersetzt ? 'Die Live-Runde läuft in einem anderen Fenster weiter.' : 'Die Live-Runde ist beendet.', { autoClose: 8000 });
        }
      },
      vorher: () => holen(schluessel, { id, zutritt })
    });
    this.zeigen();
  }

  private aufraeumen(): void {
    this.leitung?.beenden();
    this.leitung = this.runde = null;
    this.verbunden = this.ansicht = false;
    sessionStorage.removeItem(RUNDE);
    if (!this.vorbei) {
      this.zeigen();
    }
  }

  /** Alle trennen. Beim Dienst ist danach nichts mehr da. */
  beenden(): void {
    this.leitung?.senden({ art: 'ende' });
    this.aufraeumen();
  }
  /** Die Vorführung ist zu Ende. */
  schluss(): void {
    this.vorbei = true;
    clearInterval(this.probe);
    this.beenden();
  }

  // ---- Frage ------------------------------------------------------------------------------

  private stellen(lage: ILage | null, neu = false): void {
    this.lage = lage;
    this.leitung?.senden({ art: 'lage', neu, lage });
    if (neu) {
      this.stand = { ...this.stand, stimmen: {}, frage: undefined };
    }
  }

  private mitschreiben(vorher: Record<string, number>): void {
    const { schritt } = this.ablauf.lektion;
    const frage = this.verlauf[this.verlauf.length - 1];
    if (frage && this.lage && this.fuer === frage.schritt) {
      // Nach einem Neustart des Dienstes fängt er bei null an. Was schon ausgewertet ist, bleibt stehen.
      if (this.lage.offen || this.stimmen) {
        Object.assign(frage, { stimmen: this.stand.stimmen, da: this.stand.da });
      }
    }
    const bisher = this.gemeldet.get(schritt) ?? {};
    for (const [id, n] of Object.entries(this.stand.signale)) {
      // Eine Rückmeldung gilt zwei Minuten, zählt hier aber nur bei dem Schritt, bei dem sie kam.
      bisher[id] = Math.min(this.stand.da, (bisher[id] ?? 0) + Math.max(0, n - (vorher[id] ?? 0)));
    }
    this.gemeldet.set(schritt, bisher);
  }

  private get stufe() {
    const s = this.ablauf.schritt;
    return s ? stufen(s, true)[this.ablauf.stufeJetzt] : undefined;
  }
  private get aufgeloest(): boolean {
    return !['anfang', 'arbeit', 'tipp', 'luecke', 'gefuellt', undefined].includes(this.stufe?.art);
  }

  /** Folgt der Vorführung: Ein anderer Schritt nimmt die Frage weg, die Auflösung schließt sie. */
  abgleichen(): void {
    if (!this.runde || !this.lage) {
      return;
    }
    const { lektion, schritt } = this.ablauf;
    const { stufe } = this;
    if (this.fuer !== lektion.schritt) {
      this.stellen(null);
    } else if (this.aufgeloest) {
      // Die Wertetabelle löst sich vorn Zeile für Zeile auf. Ganz zu sehen ist sie erst am Ende.
      const ganz = stufe?.art !== 'zeile' || stufe.nr === schritt!.tabelle!.zeilen.length - 1;
      const richtig = ganz ? this.richtig : undefined;
      if (this.lage.offen || this.lage.richtig !== richtig) {
        this.stellen({ ...this.lage, offen: false, richtig });
      }
    }
  }

  /** Was es in diesem Schritt zum Mitmachen gibt */
  private frage() {
    const s = this.ablauf.schritt;
    return s ? this.frageVon(s, s.art === 'fehler' ? this.ablauf.codezeilen : []) : null;
  }
  private frageVon(s: IArbeitsschritt, code: string[] = []) {
    return frageZu(s, code, s.frage || FRAGEN[s.art] || s.titel);
  }

  private get stimmen(): number {
    return Object.values(this.stand.stimmen).reduce((a, b) => a + b, 0);
  }

  // ---- Referentenansicht ---------------------------------------------------------------------

  /** Der Abschnitt in der Referentenansicht */
  bedienung(): HTMLElement[] {
    const schalter = (zeichen: string, name: string, an: boolean, tun: () => void, hilfe: string) => {
      const k = bildknopf(zeichen, name, () => { tun(); this.zeigen(); }, hilfe);
      k.setAttribute('aria-pressed', String(an));
      return k;
    };
    const links = localStorage.getItem(SEITE) === 'links';
    const { lektion } = this.ablauf;
    const meine = this.lage && this.fuer === lektion.schritt ? this.lage : null;
    const haupt = (zeichen: string, text: string, tun: () => void) => {
      const k = knopf('', () => { tun(); this.zeigen(); }, 'binf-lektion-haupt binf-live-tun');
      k.append(symbol(zeichen), el('span', '', text));
      return k;
    };
    const kopf = el('div', 'binf-lektion-leiste',
      el('strong', 'binf-live-id', `${this.runde!.id.slice(0, 3)} ${this.runde!.id.slice(3)}`),
      el('span', 'binf-live-da'),
      schalter('qr', 'QR-Code groß', this.gross, () => (this.gross = !this.gross), this.gross ? 'QR-Code verkleinern und in die Ecke stellen' : 'QR-Code groß auf dem Beamer zeigen'),
      ...(this.gross ? [] : [bildknopf(links ? 'eckerechts' : 'eckelinks', links ? 'QR-Code nach rechts' : 'QR-Code nach links', () => { localStorage.setItem(SEITE, links ? 'rechts' : 'links'); this.zeigen(); }, links ? 'QR-Code in die rechte Ecke' : 'QR-Code in die linke Ecke')]),
      schalter(this.gesperrt ? 'gesperrt' : 'offen', 'Beitritt sperren', this.gesperrt, () => { this.gesperrt = !this.gesperrt; this.leitung?.senden({ art: 'tuer', zu: this.gesperrt }); }, this.gesperrt ? 'Wieder alle hereinlassen' : 'Niemanden mehr hereinlassen. Wer dabei ist, bleibt dabei.'),
      bildknopf('beenden', 'Live-Runde beenden', () => this.beenden(), 'Live-Runde beenden und alles löschen'));
    const teile = [kopf];
    if (!this.verbunden) {
      teile.push(el('div', '', 'Verbindet … Die Vorführung läuft normal weiter.'));
    }
    const neu = meine ? null : this.frage();
    if (meine || (neu && !this.aufgeloest)) {
      const art = (meine ?? neu!.lage).art;
      teile.push(el('div', 'binf-live-balken'), el('div', 'binf-lektion-leiste', !meine
        ? haupt('abstimmung', art === 'wahl' ? 'Abstimmen lassen' : art === 'fertig' ? 'Fragen, wer fertig ist' : 'Alle mitmachen lassen', () => {
          this.fuer = lektion.schritt;
          this.gross = false;
          this.richtig = neu!.richtig;
          this.verlauf.push({ schritt: this.fuer, lage: neu!.lage, richtig: neu!.richtig, stimmen: {}, da: this.stand.da });
          this.stellen(neu!.lage, true);
        })
        : meine.offen ? haupt('richtig', art === 'fertig' ? 'Schließen' : 'Schließen und Ergebnis zeigen', () => this.stellen({ ...meine, offen: false }))
          : !this.aufgeloest && haupt('abstimmung', art === 'wahl' ? 'Noch einmal abstimmen' : 'Noch einmal', () => {
            this.verlauf.push({ ...this.verlauf[this.verlauf.length - 1], stimmen: {} });
            this.stellen({ ...meine, offen: true }, true);
          }) || ''));
    }
    if (meine) {
      const warnung = el('p', 'binf-live-warnung', 'Diese Frage ist nicht beim Live-Dienst angekommen, die Studierenden sehen sie nicht. Starte die Live-Runde neu.');
      warnung.setAttribute('role', 'alert');
      warnung.hidden = true;
      teile.push(warnung);
    } else if (!neu) {
      const naechste = lektion.schritte.findIndex((s, i) => i > lektion.schritt && this.frageVon(s));
      teile.push(el('div', '', `Hier gibt es nichts zum Mitmachen.${naechste < 0 ? '' : ` Die nächste Frage kommt in Schritt ${naechste + 1}.`}`));
    }
    teile.push(el('div', 'binf-live-zeichen'));
    return teile;
  }

  private balken(f: Pick<IGestellt, 'lage' | 'richtig' | 'stimmen' | 'da'>): HTMLElement[] {
    return auswerten(f.lage, f.stimmen, f.richtig, f.da).map((e: IErgebnis, i) => {
      const name = el('span', '', ...(f.lage.art === 'wahl' ? [el('b', '', buchstabe(i)), ' '] : []), ...satz(e.name).childNodes, ...(e.richtig ? [' ✓'] : []));
      const balken = el('div', '', name, el('strong', '', String(e.anzahl)), el('small', '', `${Math.round(100 * e.anteil)} %`));
      balken.style.setProperty('--anteil', `${100 * e.anteil}%`);
      return balken;
    });
  }

  /** Live-Ansicht: Rückmeldungen und alle Fragen dieser Runde mit Ergebnis */
  auswertung(): [zeichen: string, name: string, hilfe: string, kinder: HTMLElement[]][] {
    const titel = (i: number) => `${i + 1}. ${this.ablauf.lektion.schritte[i]?.titel ?? ''}`;
    // Die laufende Frage steht schon oben
    const laeuft = this.lage && this.fuer === this.ablauf.lektion.schritt;
    const fragen = (laeuft ? this.verlauf.slice(0, -1) : [...this.verlauf]).reverse();
    const gemeldet = [...this.gemeldet].filter(([, s]) => Object.values(s).some(Boolean)).sort(([a], [b]) => a - b);
    return [
      ['warnung', 'Rückmeldungen je Schritt', 'Rückmeldungen: wie viele bei welchem Schritt kamen', gemeldet.length
        ? gemeldet.map(([i, s]) => el('div', 'binf-live-schritt', el('strong', '', titel(i)), el('div', 'binf-live-zeichen', ...this.zeichen(s))))
        : [el('p', '', 'Noch keine Rückmeldungen. Hier siehst du später, bei welchem Schritt es gehakt hat.')]],
      ['abstimmung', 'Bisherige Fragen', 'Bisherige Fragen mit Ergebnis, die jüngste oben', fragen.length
        ? fragen.map(f => {
          const n = Object.values(f.stimmen).reduce((a, b) => a + b, 0);
          return el('div', 'binf-live-schritt', el('strong', '', titel(f.schritt)), satz(f.lage.frage), el('div', 'binf-live-balken', ...this.balken(f)), el('small', '', `${n} von ${f.da} haben geantwortet`));
        })
        : [el('p', '', 'Sobald eine Frage vorbei ist, steht ihr Ergebnis hier.')]]
    ];
  }

  private zeichen(signale: Record<string, number>): HTMLElement[] {
    return SIGNALE.filter(([id]) => signale[id]).map(([id, text, zeichen]) => el('span', '', symbol(zeichen), `${text}: `, el('strong', '', String(signale[id]))));
  }

  /** Zahlen in der Referentenansicht eintragen */
  eintragen(node: HTMLElement): void {
    const da = node.querySelector<HTMLElement>('.binf-live-da');
    if (!da) {
      return;
    }
    da.replaceChildren(this.punkt(this.verbunden ? 'gut' : 'schlecht'), symbol('gemeinsam'), String(this.stand.da));
    da.dataset.tipp = this.verbunden ? 'Verbunden. So viele Geräte machen mit.' : 'Keine Verbindung zum Dienst. Sie baut sich von selbst wieder auf.';
    const meine = this.lage && this.fuer === this.ablauf.lektion.schritt ? this.lage : null;
    node.querySelector('.binf-live-balken')?.replaceChildren(...(meine ? this.balken({ lage: meine, richtig: this.richtig, stimmen: this.stand.stimmen, da: this.stand.da }) : []));
    const warnung = node.querySelector<HTMLElement>('.binf-live-warnung');
    if (warnung) {
      warnung.hidden = !this.verbunden || this.stand.frage !== false;
    }
    node.querySelector('.binf-live-regie .binf-live-zeichen')!.replaceChildren(...this.zeichen(this.stand.signale).map(z => {
      z.dataset.tipp = 'In den letzten zwei Minuten';
      return z;
    }));
  }

  // ---- Beamer -----------------------------------------------------------------------------------

  /** QR-Code und Ergebnis im Fenster für den Beamer. Läuft nach jedem Abgleich. */
  aufBeamer(d: Document): void {
    const alt = d.querySelector('.binf-live');
    const links = localStorage.getItem(SEITE) === 'links';
    const klein = !!this.runde && !this.gross;
    d.body.classList.toggle('binf-live-links', klein && links);
    d.body.classList.toggle('binf-live-rechts', klein && !links);
    if (!this.runde) {
      alt?.remove();
      return;
    }
    const { id, qr } = this.runde;
    const text = `${id.slice(0, 3)} ${id.slice(3)}`;
    const offen = this.lage?.offen && this.fuer === this.ablauf.lektion.schritt;
    const merkmal = `${id} ${this.gross}`;
    let ebene = alt as HTMLElement | null;
    if (ebene?.dataset.stand !== merkmal) {
      const bild = d.createElement('div');
      bild.className = 'binf-live-qr';
      const svg = d.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', `-2 -2 ${qr.n + 4} ${qr.n + 4}`);
      const form = d.createElementNS('http://www.w3.org/2000/svg', 'path');
      form.setAttribute('d', qr.d);
      svg.append(form);
      bild.append(svg);
      ebene = el('div', `binf-live ${this.gross ? 'binf-live-gross' : ''}`, bild, el('div', '',
        ...(this.gross ? [el('p', '', 'Mach mit, am Handy oder in der BINF Bench'), el('p', 'binf-live-adresse', DIENST.replace(/^https?:\/\//, ''))] : []),
        el('strong', '', text), el('p', 'binf-live-anzahl')));
      ebene.dataset.stand = merkmal;
      alt?.remove();
      d.querySelector('.binf-publikum-schwarz')!.before(ebene);
    }
    const fertig = this.lage && this.fuer === this.ablauf.lektion.schritt ? this.lage : null;
    const anzahl = offen ? `${this.stimmen} von ${this.stand.da}${fertig!.art === 'fertig' ? ' fertig' : ''}` : fertig && !this.gross ? inWorten(fertig, this.stand.stimmen, this.richtig) : this.gross ? `${this.stand.da} dabei` : '';
    const feld = ebene.querySelector('.binf-live-anzahl')!;
    if (feld.textContent !== anzahl) {
      feld.textContent = anzahl;
    }
    // Ergebnis erst nach dem Schließen, sonst stimmen alle mit der Mehrheit.
    if (fertig && !fertig.offen && this.stimmen && (fertig.art === 'wahl' || fertig.art === 'zeile')) {
      const kennung = fertig.art === 'wahl' ? fertig.antworten!.map((_, i) => buchstabe(i)) : fertig.zeilen!.flatMap((z, i) => (z.trim() ? [String(i + 1)] : []));
      d.querySelectorAll<HTMLElement>('footer .binf-lektion-auswahl button').forEach((k, i) => {
        const anteil = `${Math.round((100 * (this.stand.stimmen[kennung[i]] ?? 0)) / this.stimmen)}`;
        k.classList.add('binf-live-ergebnis');
        k.style.setProperty('--anteil', `${anteil}%`);
        k.append(el('strong', '', `${anteil} %`));
      });
    }
  }
}
