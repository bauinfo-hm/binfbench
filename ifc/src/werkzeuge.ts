/** Leiste unter dem Modell und die kleinen Karten für Schnitt, Messen und Farben */
import { zahl } from './begriffe.ts';
import { type Farbmodus, MODI } from './farben.ts';
import type { Punkt } from './lesen.ts';
import { bildknopf, bildreihe, bildtaste, el, gedrueckt, knopf, symbol } from './oberflaeche.ts';
import { type Achse, type ISchnitt, type ITeil, SEITEN } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

type Karte = 'schnitt' | 'messen' | 'farbe';
const KARTEN: [Karte, titel: string, aus: string][] = [['schnitt', 'Schnitt', 'Schnitt ausschalten'], ['messen', 'Messen', 'Messen beenden'], ['farbe', 'Einfärben', 'Farben ausschalten']];

/** Auf welcher Höhe schneidet man ein Geschoss? Üblich sind rund 1,20 m über dem Boden, damit Fenster und Türen drin sind. */
function geschosse(u: Umgebung): { name: string; lage: number }[] {
  const r: { name: string; lage: number }[] = [];
  for (const m of u.modelle.filter(x => x.an)) {
    for (const k of m.gliederung.filter(x => x.klasse === 'IfcBuildingStorey')) {
      // Die Höhe im Geschoss ist oft falsch oder anders gezählt. Wo die Wände stehen, stimmt immer.
      const waende = k.teile.map(id => u.szene.teil(m, id)).filter((t): t is ITeil => !!t && /^Ifc(Wall|Column)/.test(t.klasse)).map(t => u.szene.hoehe(t));
      if (waende.length) {
        const mitte = (i: 0 | 1) => waende.map(w => w[i]).sort((a, b) => a - b)[waende.length >> 1], [unten, oben] = [mitte(0), mitte(1)];
        const lage = Math.round((unten + Math.min(1.2, (oben - unten) * 0.5)) * 100) / 100;
        if (!r.some(x => Math.abs(x.lage - lage) < 0.5)) {
          r.push({ name: m.nameVon(k.id) || 'Geschoss', lage });
        }
      }
    }
  }
  return r.sort((a, b) => a.lage - b.lage);
}

export class Werkzeuge {
  readonly leiste = el('div', 'werkzeugleiste');
  readonly karten = el('div', 'karten');
  readonly wuerfel = el('div', 'wuerfel');
  private gruppeAuswahl = el('span', 'gruppe');
  private offen: Karte | null = null;
  private gebaut = '';
  private erster: Punkt | null = null;
  private tasten: Record<string, HTMLButtonElement>;
  private alterSchnitt: ISchnitt | null = null;
  /** In Lektionen bestimmt die Lehrperson, was geht. null heißt: alles. */
  private erlaubt: Set<string> | null = null;
  private griff = el('button', 'schnittgriff', symbol('ziehen'));

  constructor(private u: Umgebung, anmerken: () => void) {
    const t = (this.tasten = {
      ganz: bildtaste('ganz', 'Übersicht', () => u.szene.ganz(), 'Alles ins Bild holen (Taste Pos1)'),
      schnitt: bildtaste('schnitt', 'Schnitt', () => this.umschalten('schnitt'), 'Das Modell aufschneiden und hineinsehen. Ein zweiter Klick schaltet den Schnitt wieder aus.'),
      messen: bildtaste('messen', 'Messen', () => this.umschalten('messen'), 'Den Abstand zwischen zwei Punkten messen. Ein zweiter Klick beendet es.'),
      farbe: bildtaste('farbe', 'Einfärben', () => this.umschalten('farbe'), 'Bauteile nach Art, Material oder Eigenschaft einfärben. Ein zweiter Klick nimmt die Farben weg.'),
      notiz: bildtaste('notiz', 'Anmerken', anmerken, 'Festhalten, was an dieser Stelle auffällt'),
      hin: bildtaste('lupe', 'Hinzoomen', () => u.szene.auf(u.auswahl), 'Die Auswahl groß zeigen'),
      weg: bildtaste('augezu', 'Ausblenden', () => u.zeigen(u.auswahl, false), 'Die Auswahl ausblenden, um dahinter zu sehen'),
      nur: bildtaste('nurdas', 'Nur das', () => u.nurZeigen(u.auswahl), 'Alles außer der Auswahl ausblenden'),
      durch: bildtaste('durchsicht', 'Durchsicht', () => u.durchsehen(!u.szene.durchsicht), 'Alles außer der Auswahl durchsichtig machen'),
      alles: bildtaste('auge', 'Alles zeigen', () => u.allesZeigen(), 'Alles Ausgeblendete zurückholen')
    });
    this.leiste.setAttribute('role', 'toolbar');
    this.leiste.setAttribute('aria-label', 'Werkzeuge');
    this.gruppeAuswahl.append(t.hin, t.weg, t.nur, t.durch);
    this.leiste.append(el('span', 'gruppe', t.ganz, t.schnitt, t.messen, t.farbe, t.notiz), this.gruppeAuswahl, t.alles);
    this.wuerfelBauen();
    this.griffBauen();
    u.bei(['auswahl', 'sicht', 'modelle'], () => this.stand());
    this.stand();
  }

  /** Ein Würfel, der sich mit dem Modell dreht. Ein Klick auf eine Seite zeigt das Modell von dort. */
  private wuerfelBauen(): void {
    const { u, wuerfel } = this, koerper = el('div', 'koerper', ...SEITEN.map(([seite, wort], i) => {
      const k = knopf(wort, () => u.szene.vonSeite(seite), `seite-${seite}`);
      k.removeAttribute('title');
      k.dataset.tipp = `Von ${seite} ansehen (Taste ${i + 1})`;
      k.tabIndex = -1; // mit der Tastatur gehen die Ziffern
      return k;
    }));
    wuerfel.append(koerper);
    const drehen = () => (koerper.style.transform = u.szene.drehung);
    u.bei(['blick', 'modelle'], () => requestAnimationFrame(drehen));
  }

  /** Am Griff lässt sich die Schnittebene im Modell selbst verschieben. */
  private griffBauen(): void {
    const { griff, u } = this;
    let gezogen = false;
    griff.type = 'button';
    griff.tabIndex = -1; // mit der Tastatur geht der Regler in der Karte
    griff.setAttribute('aria-label', 'Schnitt verschieben');
    griff.dataset.tipp = 'Ziehen verschiebt den Schnitt\nKlick zeigt die Einstellungen';
    griff.addEventListener('click', () => this.offen !== 'schnitt' && !gezogen && this.karte('schnitt'));
    griff.addEventListener('pointerdown', e => {
      const s = u.szene.schnitt;
      if (!s || e.button) {
        return;
      }
      e.preventDefault();
      griff.setPointerCapture(e.pointerId);
      const [von, bis] = u.szene.spannweite(s.achse), [x, y] = [e.clientX, e.clientY];
      gezogen = false;
      const zug = (f: PointerEvent) => {
        gezogen ||= Math.hypot(f.clientX - x, f.clientY - y) > 4;
        // Der Weg zählt immer vom Anfang an, sonst läuft der Griff der Maus davon.
        u.szene.schneiden({ ...s });
        const lage = Math.max(von, Math.min(bis, s.lage + u.szene.schnittweg(f.clientX - x, f.clientY - y)));
        u.schneiden({ ...s, lage: Math.round(lage * 100) / 100 });
      };
      griff.addEventListener('pointermove', zug);
      griff.addEventListener('lostpointercapture', () => griff.removeEventListener('pointermove', zug), { once: true });
    });
  }

  /** Namen: uebersicht, schnitt, messen, farben, ausblenden */
  begrenzen(erlaubt: string[]): void {
    this.erlaubt = new Set(erlaubt);
    this.offen && !this.darf(this.offen) && this.karte(null);
    this.gebaut = '';
    this.stand();
  }
  private darf(k: string): boolean {
    return !this.erlaubt || this.erlaubt.has({ ganz: 'uebersicht', farbe: 'farben', notiz: 'anmerken' }[k] ?? k);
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

  /** Ist das Werkzeug gerade im Bild zu sehen, auch wenn seine Karte zugeklappt ist? */
  private an(k: Karte): boolean {
    const { szene, farbmodus, ergebnis } = this.u;
    return k === 'schnitt' ? !!szene.schnitt : k === 'messen' ? this.misst : !!farbmodus || !!ergebnis;
  }
  /** Derselbe Knopf schaltet ein und wieder aus. */
  umschalten(k: Karte): void {
    this.an(k) || this.offen === k ? this.aus(k) : this.karte(k);
  }
  aus(k: Karte): void {
    if (k === 'schnitt' && this.u.szene.schnitt) {
      this.alterSchnitt = this.u.szene.schnitt;
      this.u.schneiden(null);
    } else if (k === 'farbe' && this.an('farbe')) {
      this.u.einfaerben('');
    }
    this.offen === k ? this.karte(null) : this.stand();
  }
  /** Für die Escape-Taste. Gibt false zurück, wenn nichts mehr an ist. */
  letztesAus(): boolean {
    const k = (['schnitt', 'farbe'] as const).find(x => this.an(x) && this.darf(x)) ?? this.offen;
    k && this.aus(k);
    return !!k;
  }
  /** Klappt eine Karte auf. Die anderen klappen zu, was sie zeigen, bleibt im Bild. */
  karte(k: Karte | null): void {
    const zu = this.offen;
    this.offen = k;
    if (zu === 'messen' && k !== 'messen') {
      this.erster = null;
      this.u.szene.messen(null);
    }
    if (k === 'schnitt' && !this.u.szene.schnitt) {
      this.u.schneiden(this.alterSchnitt ?? this.mitte('hoehe'));
    }
    this.bauen();
    this.u.melde('sicht');
  }

  private mitte(achse: Achse): ISchnitt {
    const [a, b] = this.u.szene.spannweite(achse);
    return { achse, lage: Math.round((a + (b - a) * (achse === 'hoehe' ? 0.45 : 0.5)) * 100) / 100, umgekehrt: false };
  }

  /** Was an ist, hat oben links eine Karte, notfalls nur die Kopfzeile. So ist immer zu sehen, wo es wieder ausgeht. */
  private get zuSehen(): string {
    return KARTEN.filter(([k]) => this.an(k) || this.offen === k).map(([k]) => (this.offen === k ? `${k}!` : k)).join();
  }
  private bauen(): void {
    const { u } = this;
    this.gebaut = this.zuSehen;
    this.karten.replaceChildren(...KARTEN.filter(([k]) => (this.an(k) || this.offen === k) && (this.darf(k) || k === 'farbe')).map(([k, titel, aus]) => {
      if (!this.darf(k)) {
        // Die Farben kommen aus der Lektion. Was sie heißen, muss trotzdem dastehen.
        return el('section', 'karte', el('div', 'legende'));
      }
      const offen = this.offen === k;
      const kopf = knopf('', () => this.karte(offen && k !== 'messen' ? null : k), 'kartenkopf');
      kopf.append(symbol(offen ? 'auf' : 'ab'), el('h2', '', titel));
      kopf.setAttribute('aria-expanded', String(offen));
      kopf.removeAttribute('title');
      kopf.dataset.tipp = offen ? 'Zuklappen, im Modell bleibt alles, wie es ist' : 'Aufklappen';
      return el('section', `karte ${offen ? '' : 'zu'}`, el('header', '', kopf, bildknopf('beenden', aus, () => this.aus(k))), ...(!offen ? [] : k === 'schnitt' ? this.schnitt() : k === 'messen' ? [el('p', 'mass'), el('small')] : this.farben()));
    }));
    u.szene.flaeche.style.cursor = this.misst ? 'crosshair' : '';
  }

  private schnitt(): HTMLElement[] {
    const { u } = this;
    const s = u.szene.schnitt ?? this.mitte('hoehe');
    const regler = el('input', 'lage'), wert = el('output'), stufen = el('div', 'stufen');
    const setzen = (neu: Partial<ISchnitt>) => u.schneiden({ ...(u.szene.schnitt ?? s), ...neu });
    const grenzen = (achse: Achse) => {
      const [a, b] = u.szene.spannweite(achse);
      Object.assign(regler, { min: String(Math.floor(a * 20) / 20), max: String(Math.ceil(b * 20) / 20), step: '0.05' });
      stufen.replaceChildren(...(achse === 'hoehe' ? geschosse(u).map(g => knopf(g.name, () => setzen({ lage: g.lage }), '', '')) : []));
    };
    regler.type = 'range';
    regler.setAttribute('aria-label', 'Lage des Schnitts');
    regler.addEventListener('input', () => setzen({ lage: Number(regler.value) }));
    grenzen(s.achse);
    return [
      bildreihe<Achse>('Richtung', [['hoehe', 'grundriss', 'Grundriss', 'Waagrecht schneiden, von oben hineinsehen'], ['laengs', 'quer', 'Schnitt längs'], ['quer', 'laengs', 'Schnitt quer']], s.achse, achse => {
        setzen(this.mitte(achse));
        grenzen(achse);
        this.stand();
      }),
      stufen, el('div', 'leiste', regler, wert),
      el('div', 'leiste enge', bildtaste('seitewechseln', 'Andere Seite', () => setzen({ umgekehrt: !(u.szene.schnitt ?? s).umgekehrt }), 'Die andere Hälfte zeigen'),
        bildtaste('zeichnung', 'Zeichnung', async () => (await import('./zeichnung.ts')).zeichnung(u), 'Den Schnitt als Grundriss oder Schnitt auf Papier, zum Speichern als SVG'))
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
    this.leiste.hidden = this.karten.hidden = this.wuerfel.hidden = !u.modelle.length;
    // Was nur mit einer Auswahl geht, ist sonst gar nicht da. So bleibt die Leiste kurz.
    this.gruppeAuswahl.hidden = !u.auswahl.length || !this.darf('ausblenden');
    t.alles.hidden = !u.etwasVerborgen || !this.darf('ausblenden');
    (['ganz', 'schnitt', 'messen', 'farbe', 'notiz'] as const).forEach(k => (t[k].hidden = !this.darf(k)));
    this.leiste.hidden ||= ![...this.leiste.querySelectorAll('button')].some(k => !k.hidden && !k.parentElement!.hidden);
    if (!u.modelle.length || (this.offen === 'schnitt' && !szene.schnitt)) {
      this.offen = null;
    }
    if (this.gebaut !== this.zuSehen) {
      this.bauen();
    }
    const s = szene.schnitt, regler = this.karten.querySelector<HTMLInputElement>('.lage');
    szene.anheften('schnitt', s && u.modelle.length && this.darf('schnitt') ? [{ knoten: this.griff, punkt: szene.schnittmitte! }] : []);
    if (s && regler) {
      regler.value = String(s.lage);
      this.karten.querySelector('output')!.value = `${zahl(Number(s.lage.toFixed(2)))} m`;
    }
    for (const k of ['schnitt', 'messen', 'farbe'] as const) {
      t[k].setAttribute('aria-expanded', String(this.offen === k));
    }
    gedrueckt(t.durch, szene.durchsicht);
    gedrueckt(t.schnitt, !!szene.schnitt);
    gedrueckt(t.farbe, !!u.farbmodus || !!u.ergebnis);
    const mass = this.karten.querySelector('.mass');
    if (mass) {
      const m = szene.messung, d = m?.map((_, i) => i) && [0, 1, 2].map(i => Math.abs(m![1][i] - m![0][i]));
      mass.textContent = !m ? 'Erster Punkt: klicken. An Ecken rastet er ein.' : this.erster ? 'Zweiter Punkt: klicken.'
        : `${zahl(Math.hypot(...d!))} m`;
      mass.classList.toggle('gross', !!m && !this.erster);
      mass.nextElementSibling!.textContent = !m || this.erster ? '' : `↔ ${zahl(Math.hypot(d![0], d![1]))} m waagrecht   ↕ ${zahl(d![2])} m hoch`;
    }
    const leg = this.karten.querySelector('.legende');
    if (leg) {
      const wahl = this.karten.querySelector('select');
      wahl && (wahl.value = u.farbmodus);
      leg.replaceChildren(...(u.ergebnis ? [el('p', '', u.ergebnis.titel)] : wahl || !u.farbmodus ? [] : [el('p', '', MODI.find(([m]) => m === u.farbmodus)![1])]), ...u.legende.map(l => {
        const k = knopf('', () => u.waehlen(l.teile), '', 'Diese Bauteile auswählen');
        const punkt = el('i');
        punkt.style.background = l.farbe;
        k.disabled = !!this.erlaubt && !this.erlaubt.has('waehlen');
        k.append(punkt, el('span', 'name', l.name), el('small', '', l.teile.length.toLocaleString('de-DE')));
        return k;
      }));
    }
  }
}
