/**
 * Live-Runde zu einer Vorführung: QR-Code und ID auf dem Beamer, die Frage eines Schritts zur Abstimmung stellen, Summen
 * sehen. Alles ist freiwillig. Fällt der Dienst aus, läuft die Vorführung ohne ihn weiter.
 */
import { InputDialog, Notification } from '@jupyterlab/apputils';

import { type Ablauf, FRAGEN } from './ablauf.ts';
import { bildknopf, el, knopf, symbol } from './bau.ts';
import { stufen } from './format.ts';
import { DIENST, ENDE, type ILage, Leitung, SIGNALE } from './leitung.ts';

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
}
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
  /** Zu welchem Schritt die Frage gehört */
  private fuer = -1;
  private gross = true;
  private gesperrt = false;
  private verbunden = false;
  private vorbei = false;

  /** zeigen: Ansicht neu aufbauen. zahlen: nur Zahlen erneuern, damit kein Klick verloren geht, während Stimmen eintreffen. */
  constructor(private ablauf: Ablauf, private zeigen: () => void, private zahlen: () => void) {}

  get laeuft(): boolean {
    return !!this.runde;
  }

  async starten(): Promise<void> {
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
          Notification.warning((fehler as { status?: number }).status === 503 ? 'Es laufen gerade zu viele Live-Runden.' : 'Der Live-Dienst antwortet nicht. Die Vorführung läuft ohne ihn weiter.', { autoClose: 8000 });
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
    sessionStorage.setItem(RUNDE, JSON.stringify({ id, zutritt }));
    this.leitung = new Leitung(id, `D${zutritt}`, {
      nachricht: m => {
        const neu = !this.verbunden;
        this.verbunden = true;
        if (m.art === 'stand') {
          this.stand = m;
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
    this.verbunden = false;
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
    this.beenden();
  }

  // ---- Frage ------------------------------------------------------------------------------

  private stellen(lage: ILage | null, neu = false): void {
    this.lage = lage;
    this.leitung?.senden({ art: 'lage', neu, lage });
    if (neu) {
      this.stand = { ...this.stand, stimmen: {} };
    }
  }

  private get aufgeloest(): boolean {
    const s = this.ablauf.schritt;
    return !!s && !['anfang', 'arbeit'].includes(stufen(s, true)[this.ablauf.stufeJetzt]?.art);
  }

  /** Folgt der Vorführung: Ein anderer Schritt nimmt die Frage weg, die Auflösung schließt sie. */
  abgleichen(): void {
    if (!this.runde || !this.lage) {
      return;
    }
    const { lektion, schritt } = this.ablauf;
    if (this.fuer !== lektion.schritt) {
      this.stellen(null);
    } else if (this.aufgeloest && !(this.lage.richtig === schritt!.richtig && !this.lage.offen)) {
      this.stellen({ ...this.lage, offen: false, richtig: schritt!.richtig });
    }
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
    const { schritt: s, lektion } = this.ablauf;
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
    if (s?.antworten?.length && (meine || !this.aufgeloest)) {
      teile.push(el('div', 'binf-live-balken'), el('div', 'binf-lektion-leiste', !meine
        ? haupt('abstimmung', 'Abstimmen lassen', () => {
          this.fuer = lektion.schritt;
          this.gross = false;
          this.stellen({ frage: (s.frage || FRAGEN[s.art] || s.titel).slice(0, 300), antworten: s.antworten!.slice(0, 6).map(a => a.slice(0, 200)), offen: true }, true);
        })
        : meine.offen ? haupt('richtig', 'Schließen und Ergebnis zeigen', () => this.stellen({ ...meine, offen: false }))
          : !this.aufgeloest && haupt('abstimmung', 'Noch einmal abstimmen', () => this.stellen({ ...meine, offen: true }, true)) || ''));
    }
    teile.push(el('div', 'binf-live-zeichen'));
    return teile;
  }

  /** Zahlen in der Referentenansicht eintragen */
  eintragen(node: HTMLElement): void {
    const da = node.querySelector('.binf-live-da');
    if (!da) {
      return;
    }
    da.replaceChildren(symbol('gemeinsam'), String(this.stand.da));
    (da as HTMLElement).dataset.tipp = 'So viele Geräte sind verbunden';
    const meine = this.lage && this.fuer === this.ablauf.lektion.schritt ? this.lage : null;
    node.querySelector('.binf-live-balken')?.replaceChildren(...(meine?.antworten ?? []).map((a, i) => {
      const n = this.stand.stimmen['ABCDEF'[i]] ?? 0;
      const balken = el('div', '', el('b', '', 'ABCDEF'[i]), el('span', '', a.replace(/[`*]/g, '')), el('strong', '', String(n)));
      balken.style.setProperty('--anteil', `${(100 * n) / (this.stimmen || 1)}%`);
      return balken;
    }));
    node.querySelector('.binf-live-zeichen')!.replaceChildren(...SIGNALE.filter(([id]) => this.stand.signale[id]).map(([id, text, zeichen]) => {
      const z = el('span', '', symbol(zeichen), `${text}: `, el('strong', '', String(this.stand.signale[id])));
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
    const anzahl = offen ? `${this.stimmen} von ${this.stand.da}` : this.gross ? `${this.stand.da} dabei` : '';
    const feld = ebene.querySelector('.binf-live-anzahl')!;
    if (feld.textContent !== anzahl) {
      feld.textContent = anzahl;
    }
    // Ergebnis erst nach dem Schließen, sonst stimmen alle mit der Mehrheit.
    if (this.lage && !this.lage.offen && this.fuer === this.ablauf.lektion.schritt && this.stimmen) {
      d.querySelectorAll<HTMLElement>('footer .binf-lektion-auswahl button').forEach((k, i) => {
        const n = this.stand.stimmen['ABCDEF'[i]] ?? 0;
        k.classList.add('binf-live-ergebnis');
        k.style.setProperty('--anteil', `${(100 * n) / this.stimmen}%`);
        k.append(el('strong', '', `${Math.round((100 * n) / this.stimmen)} %`));
      });
    }
  }
}
