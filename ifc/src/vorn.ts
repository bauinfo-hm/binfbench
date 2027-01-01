/** Eine Live-Runde leiten: zeigen, Modelle verteilen, fragen, Rückmeldungen sehen. Das Beamerfenster geht auch ohne Runde. */
import { DIENST, ENDE, Leitung, pruefen, SIGNALE, type Zustand } from '../../extensions/lektion/src/leitung.ts';
import { auswerten, buchstabe, type ILage, type Stimmen } from '../../extensions/lektion/src/umfrage.ts';
import type { IBeamer } from './beamer.ts';
import { groesse } from './begriffe.ts';
import { type IWerkzeug, MERKER } from './live.ts';
import { bildknopf, el, fragen, gedrueckt, hinweis, knopf, satz, symbol, taste } from './oberflaeche.ts';
import { HOECHSTENS, packen } from './paket.ts';
import { type IStand, standVon } from './stand.ts';
import type { Umgebung } from './umgebung.ts';

const SCHLUESSEL = 'binfbench-live-schluessel';
const ZUSTAND: Record<Zustand, string> = {
  prueft: 'Der Live-Dienst wird gerade geprüft.', bereit: 'Der Live-Dienst läuft und ist von hier aus erreichbar.',
  netz: 'Der Live-Dienst läuft, aber dieses Netz lässt die Live-Verbindung nicht durch. Versuch es mit einem anderen WLAN oder dem Hotspot am Handy.',
  alt: 'Der Live-Dienst läuft, ist aber älter als diese BINF Bench. Auf dem Server fehlt noch die neue Fassung.', seite: 'Der Live-Dienst ist neuer als diese geöffnete Seite. Lade sie neu.',
  weg: 'Der Live-Dienst antwortet nicht. Vorführen am Beamer geht trotzdem.'
};
interface IRunde {
  id: string;
  zutritt: string;
}
interface IZahlen {
  da: number;
  stimmen: Stimmen;
  signale: Record<string, number>;
}
const LEER: IZahlen = { da: 0, stimmen: {}, signale: {} };

async function holen(schluessel: string, alt: object | null): Promise<IRunde> {
  const a = await fetch(`${DIENST}/neu`, { method: 'POST', body: JSON.stringify({ schluessel, ...alt }), signal: AbortSignal.timeout(10_000) });
  if (!a.ok) {
    throw Object.assign(new Error(), { status: a.status });
  }
  return a.json();
}

export class Vorn {
  readonly node = el('div', 'live');
  /** Was vor dem Start zu sehen ist */
  readonly start = el('div', 'live');
  private runde: IRunde | null = null;
  private leitung: Leitung | null = null;
  private zahlen = LEER;
  private verbunden = false;
  private gesperrt = false;
  private zeigt = true;
  private kommentareAn = true;
  private kommentare: { text: string; zeit: string }[] = [];
  private lage: ILage | null = null;
  private richtig: string | undefined;
  /** Prüfsummen der Modelle, die beim Dienst liegen */
  private verteilt: string[] = [];
  private verteilung = '';
  private gesendet = '';
  private uhr = 0;
  private qrGross = true;
  private beamer: { kanal: BroadcastChannel; fenster: Window | null; modelle: string } | null = null;
  private zahl = el('span', 'dabei');
  private balken = el('div', 'balken');
  private rueck = el('div', 'rueck');

  constructor(private u: Umgebung, private w: IWerkzeug, private neu: () => void) {
    this.zahl.setAttribute('role', 'status');
    u.bei(['blick', 'sicht', 'auswahl', 'modelle', 'anmerkungen'], () => this.planen());
    u.bei(['modelle'], () => this.zeigen());
    this.start.append(el('h3', '', 'Runde leiten'), satz('Die Studierenden sehen dein Modell auf ihrem Gerät aus deinem Blickwinkel, antworten auf Fragen und geben Rückmeldung.'),
      taste('live', 'Live-Runde starten', () => this.starten(), '', 'haupt'), taste('bildschirme', 'Beamerfenster öffnen', () => this.beamerOeffnen(), 'Ein zweites Fenster nur mit dem Modell. Zieh es auf den Beamer. Es folgt allem, was du hier tust.'));
    this.zeigen();
  }

  get laeuft(): boolean {
    return !!this.runde;
  }

  // ---- Runde

  async starten(): Promise<void> {
    const z = await pruefen();
    if (this.runde) {
      return;
    }
    if (z !== 'bereit') {
      return hinweis(ZUSTAND[z], 12_000);
    }
    let schluessel = localStorage.getItem(SCHLUESSEL), titel = 'Live-Runde starten';
    for (;;) {
      if (!schluessel) {
        const feld = el('input');
        Object.assign(feld, { type: 'password', autocomplete: 'off', required: true });
        schluessel = await fragen(titel, ['Dafür brauchst du deinen Dozentenschlüssel. Er bleibt in diesem Browser gespeichert.', el('label', '', 'Dozentenschlüssel', feld)], 'Starten', feld);
        if (!schluessel) {
          return;
        }
      }
      try {
        const alt = (JSON.parse(sessionStorage.getItem(MERKER) ?? 'null') as { vorn?: IRunde & { verteilt: string[] } } | null)?.vorn;
        const runde = await holen(schluessel, alt ? { id: alt.id, zutritt: alt.zutritt } : null);
        localStorage.setItem(SCHLUESSEL, schluessel);
        return this.verbinden(runde, schluessel, alt?.id === runde.id ? alt.verteilt : []);
      } catch (e) {
        const { status } = e as { status?: number };
        if (status !== 401) {
          return hinweis(status === 503 ? 'Es laufen gerade zu viele Live-Runden.' : ZUSTAND.weg, 8000);
        }
        localStorage.removeItem(SCHLUESSEL);
        schluessel = null;
        titel = 'Dieser Schlüssel stimmt nicht oder ist gesperrt';
      }
    }
  }

  private verbinden({ id, zutritt }: IRunde, schluessel: string, verteilt: string[]): void {
    this.runde = { id, zutritt };
    Object.assign(this, { zahlen: LEER, gesperrt: false, zeigt: true, kommentareAn: true, kommentare: [], lage: null, verteilt, verteilung: '', gesendet: '', qrGross: true });
    this.merken();
    this.leitung = new Leitung(id, `D${zutritt}`, {
      nachricht: m => {
        this.verbunden = true;
        if (m.art === 'stand') {
          this.zahlen = m;
          return this.eintragen();
        }
        if (m.art === 'kommentar') {
          this.kommentare = [{ text: String(m.text), zeit: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) }, ...this.kommentare].slice(0, 100);
          return this.zeigen();
        }
        // Neu verbunden: Was hier gilt, weiß der Dienst nach einem Neustart nicht mehr.
        this.leitung!.senden({ art: 'tuer', zu: this.gesperrt });
        this.leitung!.senden({ art: 'kommentare', an: this.kommentareAn });
        this.leitung!.senden({ art: 'lage', lage: this.lage });
        this.gesendet = '';
        this.senden();
        if (!m.material) {
          const vorher = this.verteilt;
          this.verteilt = [];
          if (vorher.length) {
            void this.verteilen(false);
          }
        }
        this.zeigen();
      },
      getrennt: () => {
        this.verbunden = false;
        this.zeigen();
      },
      ende: code => {
        this.aufraeumen();
        hinweis(code === ENDE.ersetzt ? 'Die Live-Runde läuft in einem anderen Fenster weiter.' : 'Die Live-Runde ist beendet.');
      },
      vorher: () => holen(schluessel, { id, zutritt })
    });
    this.w.geaendert(true);
    this.zeigen();
    this.neu();
  }
  /** Nach dem Neuladen der Seite geht es mit derselben ID weiter. */
  private merken(): void {
    sessionStorage.setItem(MERKER, JSON.stringify({ vorn: { ...this.runde, verteilt: this.verteilt } }));
  }
  private aufraeumen(): void {
    this.leitung?.beenden();
    this.leitung = this.runde = this.lage = null;
    this.verbunden = false;
    sessionStorage.removeItem(MERKER);
    this.w.geaendert(false);
    this.anBeamer();
    this.neu();
  }

  // ---- Ansicht senden

  private planen(): void {
    this.uhr ||= window.setTimeout(() => {
      this.uhr = 0;
      this.senden();
    }, 220);
  }
  private senden(): void {
    const stand = standVon(this.u, this.w.anmerkungen.gezeigt);
    this.anBeamer({ stand });
    if (!this.runde || !this.zeigt) {
      return;
    }
    const text = JSON.stringify(stand);
    // Bei sehr großen Modellen mit vielen einzeln verborgenen Teilen wird es zu viel für eine Nachricht.
    const kurz = text.length > 60_000 ? JSON.stringify({ ...stand, m: stand.m.map(({ p, ...m }) => ({ ...m, v: '' })), e: undefined, g: undefined } satisfies IStand) : text;
    if (kurz !== this.gesendet && this.leitung?.senden({ art: 'vorn', vorn: kurz })) {
      this.gesendet = kurz;
    }
  }

  // ---- Modelle verteilen

  /** Aus dem Netz holen sich alle das Modell selbst. */
  private get noetig() {
    const mit = new Map(standVon(this.u).m.map(m => [m.s, m.u]));
    return this.u.modelle.filter(m => m.an && !mit.get(m.summe));
  }
  private async verteilen(fragenVorher = true): Promise<void> {
    const { runde, noetig } = this;
    if (!runde || (fragenVorher && (await fragen('Modelle an alle verteilen?', [
      `${noetig.map(m => `${m.name} (${groesse(m.datei.size)})`).join(', ')}`,
      'Dafür geht eine Kopie an den Live-Dienst des iabi e.V. Dort liegt sie nur im Arbeitsspeicher und nur, solange die Runde läuft. Wer die ID kennt, kann sie holen.',
      'Verteile nur Modelle, die du weitergeben darfst.'
    ], 'Verteilen')) === null)) {
      return;
    }
    const melden = (text: string) => {
      this.verteilung = text;
      this.zeigen();
    };
    melden('Wird gepackt …');
    try {
      const paket = await packen(noetig);
      if (paket.length > HOECHSTENS) {
        return melden(`Gepackt sind das ${groesse(paket.length)}, der Live-Dienst nimmt höchstens ${groesse(HOECHSTENS)}. Leg das Modell in Moodle oder in ein öffentliches Git-Repo. Studierende öffnen es dann selbst und folgen dir trotzdem.`);
      }
      melden(`Wird verteilt (${groesse(paket.length)}) …`);
      const a = await fetch(`${DIENST}/material/${runde.id}`, { method: 'POST', headers: { Authorization: `D${runde.zutritt}` }, body: paket, signal: AbortSignal.timeout(90_000) });
      if (!a.ok) {
        throw new Error(String(a.status));
      }
      if (this.runde === runde) {
        this.verteilt = noetig.map(m => m.summe);
        this.merken();
        melden('');
      }
    } catch (e) {
      console.warn(e);
      melden((e as Error).message === '503' ? 'Der Live-Dienst hat gerade keinen Platz dafür.' : 'Das Modell ist nicht beim Live-Dienst angekommen.');
    }
  }

  // ---- Fragen

  private async fragenStellen(art: 'wahl' | 'fertig'): Promise<void> {
    const frage = el('input'), antworten = el('textarea'), richtig = el('select');
    Object.assign(frage, { required: true, maxLength: 400, value: art === 'fertig' ? 'Bist du so weit?' : '' });
    Object.assign(antworten, { rows: 4, value: 'Ja\nNein' });
    const zeilen = () => antworten.value.split('\n').map(z => z.trim().slice(0, 200)).filter(Boolean).slice(0, 6);
    const richtige = () => {
      const alt = richtig.value;
      richtig.replaceChildren(new Option('gibt es nicht', ''), ...zeilen().map((z, i) => new Option(`${buchstabe(i)} ${z}`, buchstabe(i))));
      richtig.value = [...richtig.options].some(o => o.value === alt) ? alt : '';
    };
    antworten.addEventListener('input', () => {
      antworten.setCustomValidity(zeilen().length < 2 ? 'Es braucht mindestens zwei Antworten.' : '');
      richtige();
    });
    richtige();
    if ((await fragen(art === 'wahl' ? 'Abstimmen lassen' : 'Fragen, wer fertig ist', [el('label', '', 'Frage', frage),
      ...(art === 'wahl' ? [el('label', '', 'Antworten, je Zeile eine, höchstens sechs', antworten), el('label', '', 'Richtige Antwort (sehen alle erst am Ende)', richtig)] : [])], 'Stellen', frage)) === null) {
      return;
    }
    this.richtig = richtig.value || undefined;
    this.stellen({ art, frage: frage.value.trim() || 'Bist du so weit?', offen: true, ...(art === 'wahl' ? { antworten: zeilen() } : {}) }, true);
  }
  private stellen(lage: ILage | null, neu = false): void {
    this.lage = lage;
    if (neu) {
      this.zahlen = { ...this.zahlen, stimmen: {} };
      this.qrGross = false;
    }
    if (!this.leitung?.senden({ art: 'lage', neu, lage })) {
      hinweis('Gerade keine Verbindung. Die Frage kommt an, sobald sie wieder steht.');
    }
    this.zeigen();
  }

  // ---- Oberfläche

  get adresse(): string {
    return `${new URL('.', location.href).href}?live=${this.runde?.id ?? ''}`;
  }

  private zeigen(): void {
    const { runde, u } = this;
    if (!runde) {
      return;
    }
    const schalter = (zeichen: string, name: string, an: boolean, tun: () => void, hilfe: string) => gedrueckt(taste(zeichen, name, () => {
      tun();
      this.zeigen();
    }, hilfe), an);
    const { lage } = this, noetig = this.noetig, offen = noetig.filter(m => !this.verteilt.includes(m.summe));
    const teile: (HTMLElement | SVGElement)[] = [
      el('div', 'leiste', symbol('live'), el('h2', 'name id', `${runde.id.slice(0, 3)} ${runde.id.slice(3)}`), this.zahl),
      el('div', 'griffe', schalter(this.gesperrt ? 'gesperrt' : 'offen', this.gesperrt ? 'Beitritt gesperrt' : 'Beitritt sperren', this.gesperrt, () => this.leitung?.senden({ art: 'tuer', zu: (this.gesperrt = !this.gesperrt) }), this.gesperrt ? 'Wieder alle hereinlassen' : 'Niemanden mehr hereinlassen'),
        taste('link', 'Link kopieren', () => navigator.clipboard.writeText(this.adresse).then(() => hinweis('Link zur Runde kopiert. Er führt direkt hierher.'), () => hinweis(this.adresse, 20_000)), 'Link zur Runde kopieren, zum Beispiel für Zoom'),
        ...(this.beamer ? [schalter('qr', 'QR-Code groß', this.qrGross, () => (this.qrGross = !this.qrGross), this.qrGross ? 'QR-Code auf dem Beamer verkleinern' : 'QR-Code groß auf dem Beamer zeigen')] : []),
        taste('beenden', 'Runde beenden', async () => {
          if ((await fragen('Live-Runde beenden?', ['Alle werden getrennt. Die verteilten Modelle sind dann beim Dienst gelöscht, auf den Geräten bleiben sie offen.'], 'Beenden')) !== null) {
            this.leitung?.senden({ art: 'ende' });
            this.aufraeumen();
          }
        }, 'Trennt alle und löscht die verteilten Modelle beim Dienst')),
      ...(this.verbunden ? [] : [el('p', 'warnung', 'Keine Verbindung. Sie baut sich von selbst wieder auf.')]),
      gedrueckt(taste(this.zeigt ? 'auge' : 'augezu', this.zeigt ? 'Alle sehen deine Ansicht' : 'Ansicht ist angehalten', () => {
        this.zeigt = !this.zeigt;
        this.senden();
        this.zeigen();
      }, this.zeigt ? 'Anhalten, um in Ruhe die nächste Ansicht vorzubereiten. Der Beamer läuft weiter mit.' : 'Deine Ansicht wieder allen zeigen'), this.zeigt),
      el('small', '', this.zeigt ? 'Ein Klick hält sie an, zum Beispiel um etwas vorzubereiten.' : 'Die anderen sehen noch die letzte Ansicht. Ein Klick zeigt ihnen wieder deine.'),
      this.beamer ? el('small', '', 'Das Beamerfenster ist offen.') : taste('bildschirme', 'Beamerfenster öffnen', () => this.beamerOeffnen(), 'Nur das Modell, dazu ID und QR-Code. Zieh das Fenster auf den Beamer.'),
      el('h3', '', 'Modelle'),
      ...(!u.modelle.length ? [satz('Öffne ein Modell, dann können alle es holen.')] : u.modelle.filter(m => m.an).map(m => el('div', 'leiste', el('span', 'name', m.name), el('small', '', noetig.includes(m) ? (this.verteilt.includes(m.summe) ? 'verteilt' : 'noch nicht verteilt') : 'holen alle aus dem Netz')))),
      ...(offen.length ? [taste('hoch', noetig.length === 1 ? 'Modell verteilen' : 'Modelle verteilen', () => this.verteilen(), 'Alle in der Runde können das Modell dann mit einem Klick holen.', 'haupt')] : []),
      ...(this.verteilung ? [el('p', 'stand', this.verteilung)] : []),
      el('h3', '', 'Frage'),
      ...(lage ? [satz(lage.frage, 'titel'), this.balken, el('div', 'leiste', ...(lage.offen ? [taste('richtig', lage.art === 'wahl' ? 'Schließen und auflösen' : 'Schließen', () => this.stellen({ ...lage, offen: false, richtig: this.richtig }), '', 'haupt')] : []), taste('beenden', 'Wegnehmen', () => this.stellen(null)))]
        : [el('div', 'leiste', taste('abstimmung', 'Abstimmen lassen', () => this.fragenStellen('wahl')), taste('richtig', 'Wer ist fertig?', () => this.fragenStellen('fertig')))]),
      el('h3', '', 'Rückmeldungen'), this.rueck,
      el('div', 'leiste', el('h3', 'name', 'Kommentare'), knopf(this.kommentareAn ? 'Ausschalten' : 'Einschalten', () => {
        this.kommentareAn = !this.kommentareAn;
        this.leitung?.senden({ art: 'kommentare', an: this.kommentareAn });
        this.zeigen();
      })),
      ...(this.kommentare.length ? this.kommentare.map(k => el('div', 'antwort leiste', el('span', 'name', el('small', '', k.zeit), k.text), bildknopf('richtig', 'Erledigt', () => {
        this.kommentare = this.kommentare.filter(x => x !== k);
        this.zeigen();
      }, 'Erledigt, nicht mehr zeigen'))) : [el('small', '', this.kommentareAn ? 'Noch keine. Sie stehen nur hier, nie auf dem Beamer.' : 'Niemand kann gerade schreiben.')])
    ];
    const innen = this.node.contains(document.activeElement), merk = document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent;
    this.node.replaceChildren(...teile);
    if (innen && !this.node.contains(document.activeElement)) {
      [...this.node.querySelectorAll('button')].find(k => (k.getAttribute('aria-label') ?? k.textContent) === merk)?.focus();
    }
    this.eintragen();
  }

  private eintragen(): void {
    const { zahlen, lage } = this;
    this.zahl.textContent = `${zahlen.da} dabei`;
    const e = lage ? auswerten(lage, zahlen.stimmen, lage.offen ? undefined : this.richtig, zahlen.da) : [];
    this.balken.replaceChildren(...e.map((x, i) => {
      const z = el('div', '', el('span', 'name', lage!.art === 'wahl' ? `${buchstabe(i)} ${x.name}` : x.name, x.richtig ? ' ✓' : ''), el('strong', '', String(x.anzahl)));
      z.style.setProperty('--anteil', `${100 * x.anteil}%`);
      return z;
    }));
    const da = SIGNALE.filter(([s]) => zahlen.signale[s]);
    this.rueck.replaceChildren(...(da.length ? da.map(([s, text, zeichen]) => el('p', '', symbol(zeichen), ` ${text}: `, el('strong', '', String(zahlen.signale[s])))) : [el('small', '', 'Gerade keine. Eine Rückmeldung gilt zwei Minuten.')]));
    this.anBeamer();
  }

  // ---- Beamer

  private beamerOeffnen(): void {
    const name = crypto.randomUUID(), kanal = new BroadcastChannel(`binf-ifc-${name}`);
    const fenster = open(`?beamer=${name}`, `beamer-${name}`, 'popup,width=1280,height=720');
    if (!fenster) {
      kanal.close();
      return hinweis('Dein Browser hat das Fenster blockiert. Erlaube Pop-ups für diese Seite und versuch es noch einmal.', 9000);
    }
    this.beamer?.kanal.close();
    this.beamer = { kanal, fenster, modelle: '' };
    kanal.onmessage = e => {
      if (e.data === 'bereit') {
        this.beamer!.modelle = '';
        this.senden();
      } else if (e.data === 'zu') {
        kanal.close();
        this.beamer = null;
        this.zeigen();
      }
    };
    this.zeigen();
  }

  private anBeamer(mehr: Partial<IBeamer> = {}): void {
    const { beamer, runde, lage, zahlen } = this;
    if (!beamer) {
      return;
    }
    const { modelle } = this.u, da = modelle.map(m => m.summe).join();
    const alle = Object.values(zahlen.stimmen).reduce((a, b) => a + b, 0);
    beamer.kanal.postMessage({
      ...mehr, ...(da !== beamer.modelle ? { modelle: modelle.map(m => ({ name: m.name, daten: m.datei, quelle: m.quelle })) } : {}),
      runde: runde && { id: runde.id, adresse: this.adresse, gross: this.qrGross, da: zahlen.da },
      // Die Verteilung kommt erst nach dem Schließen auf die Leinwand, sonst stimmen alle mit der Mehrheit.
      frage: lage && { text: lage.frage, antworten: lage.antworten ?? [], stand: lage.offen ? `${alle} von ${zahlen.da}${lage.art === 'fertig' ? ' fertig' : ' haben geantwortet'}` : '', ergebnis: lage.offen || lage.art !== 'wahl' ? null : auswerten(lage, zahlen.stimmen, this.richtig).map(x => ({ anteil: x.anteil, anzahl: x.anzahl, richtig: !!x.richtig })) }
    } satisfies IBeamer);
    beamer.modelle = da;
  }
}
