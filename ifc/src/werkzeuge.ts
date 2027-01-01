/** Leiste unter dem Modell und die kleinen Karten für Schnitt, Messen und Farben */
import { zahl } from './begriffe.ts';
import { type Farbmodus, MODI } from './farben.ts';
import type { Punkt } from './lesen.ts';
import { bildknopf, el, gedrueckt, knopf, reihe, taste } from './oberflaeche.ts';
import type { Achse, ISchnitt } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

type Karte = 'schnitt' | 'messen' | 'farbe';

export class Werkzeuge {
  readonly leiste = el('div', 'werkzeugleiste');
  readonly karten = el('div', 'karten');
  private offen: Karte | null = null;
  private erster: Punkt | null = null;
  private tasten: Record<string, HTMLButtonElement>;
  private alterSchnitt: ISchnitt | null = null;

  constructor(private u: Umgebung) {
    const t = (this.tasten = {
      ganz: taste('ganz', 'Übersicht', () => u.szene.ganz(), 'Alles ins Bild holen (Taste Pos1)'),
      hin: taste('lupe', 'Hinzoomen', () => u.szene.auf(u.auswahl), 'Die Auswahl groß zeigen'),
      weg: taste('augezu', 'Ausblenden', () => u.zeigen(u.auswahl, false), 'Die Auswahl ausblenden, um dahinter zu sehen'),
      nur: taste('nurdas', 'Nur das', () => u.nurZeigen(u.auswahl), 'Alles außer der Auswahl ausblenden'),
      durch: taste('durchsicht', 'Durchsicht', () => u.durchsehen(!u.szene.durchsicht), 'Alles außer der Auswahl durchsichtig machen'),
      alles: taste('auge', 'Alles zeigen', () => u.allesZeigen(), 'Alles Ausgeblendete zurückholen. Räume und Öffnungen blendest du links im Aufbau ein.'),
      schnitt: taste('schnitt', 'Schnitt', () => this.karte('schnitt'), 'Das Modell aufschneiden und hineinsehen'),
      messen: taste('messen', 'Messen', () => this.karte('messen'), 'Den Abstand zwischen zwei Punkten messen'),
      farbe: taste('farbe', 'Einfärben', () => this.karte('farbe'), 'Bauteile nach Art, Material oder Eigenschaft einfärben')
    });
    this.leiste.setAttribute('role', 'toolbar');
    this.leiste.setAttribute('aria-label', 'Werkzeuge');
    this.leiste.append(...Object.values(t));
    u.bei(['auswahl', 'sicht', 'modelle'], () => this.stand());
    this.stand();
  }

  /** Nimmt ein Klick im Modell gerade einen Messpunkt auf? */
  get misst(): boolean {
    return this.offen === 'messen';
  }
  messpunkt(p: Punkt | null): void {
    if (!p) {
      return;
    }
    if (this.erster) {
      this.u.szene.messen([this.erster, p]);
      this.erster = null;
    } else {
      this.erster = p;
      this.u.szene.messen([p, p]);
    }
    this.u.melde('sicht');
  }

  karte(k: Karte | null): void {
    const zu = this.offen;
    this.offen = zu === k ? null : k;
    if (zu === 'messen') {
      this.erster = null;
      this.u.szene.messen(null);
    }
    if (this.offen === 'schnitt' && !this.u.szene.schnitt) {
      this.u.schneiden(this.alterSchnitt ?? this.mitte('hoehe'));
    }
    this.bauen();
    this.u.melde('sicht');
  }

  private mitte(achse: Achse): ISchnitt {
    const [a, b] = this.u.szene.spannweite(achse);
    return { achse, lage: Math.round((a + (b - a) * (achse === 'hoehe' ? 0.45 : 0.5)) * 100) / 100, umgekehrt: false };
  }

  private bauen(): void {
    const { u } = this;
    const k = this.offen;
    this.karten.replaceChildren();
    if (k) {
      const titel = { schnitt: 'Schnitt', messen: 'Messen', farbe: 'Einfärben' }[k];
      const inhalt = k === 'schnitt' ? this.schnitt() : k === 'messen' ? [el('p', 'mass')] : this.farben();
      this.karten.append(el('section', 'karte', el('header', '', el('h2', '', titel), bildknopf('beenden', `${titel} schließen`, () => this.karte(null), k === 'schnitt' ? 'Karte schließen, der Schnitt bleibt' : 'Schließen')), ...inhalt));
    }
    u.szene.flaeche.style.cursor = this.misst ? 'crosshair' : '';
  }

  private schnitt(): HTMLElement[] {
    const { u } = this;
    const s = u.szene.schnitt ?? this.mitte('hoehe');
    const regler = el('input'), wert = el('output');
    const setzen = (neu: Partial<ISchnitt>) => u.schneiden({ ...(u.szene.schnitt ?? s), ...neu });
    const grenzen = (achse: Achse) => {
      const [a, b] = u.szene.spannweite(achse);
      Object.assign(regler, { min: String(Math.floor(a * 20) / 20), max: String(Math.ceil(b * 20) / 20), step: '0.05' });
    };
    const zeigen = () => {
      regler.value = String(u.szene.schnitt?.lage ?? s.lage);
      wert.value = `${zahl(Number((u.szene.schnitt ?? s).lage.toFixed(2)))} m`;
    };
    regler.type = 'range';
    regler.setAttribute('aria-label', 'Lage des Schnitts');
    regler.addEventListener('input', () => {
      setzen({ lage: Number(regler.value) });
      zeigen();
    });
    grenzen(s.achse);
    zeigen();
    return [
      reihe<Achse>('Richtung', [['hoehe', 'Grundriss'], ['laengs', 'Schnitt längs'], ['quer', 'Schnitt quer']], s.achse, achse => {
        setzen(this.mitte(achse));
        grenzen(achse);
        zeigen();
      }),
      el('div', 'leiste', regler, wert),
      el('div', 'leiste', taste('varianten', 'Andere Seite', () => setzen({ umgekehrt: !(u.szene.schnitt ?? s).umgekehrt })), taste('beenden', 'Schnitt aufheben', () => {
        this.alterSchnitt = u.szene.schnitt;
        u.schneiden(null);
        this.karte(null);
      }))
    ];
  }

  private farben(): HTMLElement[] {
    const wahl = el('select');
    wahl.append(...MODI.map(([id, name]) => new Option(name, id)));
    wahl.value = this.u.farbmodus;
    wahl.setAttribute('aria-label', 'Einfärben nach');
    wahl.addEventListener('change', () => this.u.einfaerben(wahl.value as Farbmodus));
    return [wahl, el('div', 'legende')];
  }

  /** Alles nachziehen, was sich ohne Neubau ändert */
  private stand(): void {
    const { u, tasten: t } = this, { szene } = u;
    const leer = !u.auswahl.length;
    this.leiste.hidden = this.karten.hidden = !u.modelle.length;
    t.hin.disabled = t.weg.disabled = t.nur.disabled = t.durch.disabled = leer;
    t.alles.disabled = !u.etwasVerborgen;
    for (const k of ['schnitt', 'messen', 'farbe'] as const) {
      t[k].setAttribute('aria-expanded', String(this.offen === k));
    }
    gedrueckt(t.durch, szene.durchsicht);
    gedrueckt(t.schnitt, !!szene.schnitt);
    gedrueckt(t.farbe, !!u.farbmodus || !!u.ergebnis);
    if (!u.modelle.length && this.offen) {
      this.offen = null;
      this.bauen();
    }
    const mass = this.karten.querySelector('.mass');
    if (mass) {
      const m = szene.messung, d = m?.map((_, i) => i) && [0, 1, 2].map(i => Math.abs(m![1][i] - m![0][i]));
      mass.textContent = !m ? 'Klick auf den ersten Punkt. In der Nähe einer Ecke rastet er ein.' : this.erster ? 'Klick jetzt auf den zweiten Punkt.'
        : `Abstand ${zahl(Math.hypot(...d!))} m. Davon waagrecht ${zahl(Math.hypot(d![0], d![1]))} m, Höhenunterschied ${zahl(d![2])} m. Ein weiterer Klick misst neu.`;
    }
    const leg = this.karten.querySelector('.legende');
    if (leg) {
      this.karten.querySelector('select')!.value = u.farbmodus;
      leg.replaceChildren(...(u.ergebnis ? [el('p', '', u.ergebnis.titel)] : []), ...u.legende.map(l => {
        const k = knopf('', () => u.waehlen(l.teile), '', 'Diese Bauteile auswählen');
        const punkt = el('i');
        punkt.style.background = l.farbe;
        k.append(punkt, el('span', 'name', l.name), el('small', '', l.teile.length.toLocaleString('de-DE')));
        return k;
      }));
    }
  }
}
