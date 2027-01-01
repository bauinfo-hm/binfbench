/** Modell-Check: häufige Fehler, die man ohne Anforderungen findet. Ein Klick, keine Einstellungen. */
import type { Anmerkungen } from './anmerkungen.ts';
import { alsCsv, befund, formen, type IFund, type Lage, rufname } from './befund.ts';
import { ANFANGS_AUS, einzahl, menge } from './begriffe.ts';
import { geprueft } from './farben.ts';
import type { Modell } from './lesen.ts';
import { el, hinweis, satz, taste } from './oberflaeche.ts';
import type { ITeil } from './szene.ts';
import type { Umgebung } from './umgebung.ts';

interface IRegel {
  titel: string;
  /** schlecht: Das ist fast immer ein Fehler. hinweis: Das kann so gewollt sein. */
  sonst: Lage;
  gut: string;
  warum: string;
  tun: string;
  finden(m: Modell, teile: ITeil[]): IFund[] | Promise<IFund[]>;
}
const atmen = () => new Promise(f => setTimeout(f));
/** Prüft Bauteil für Bauteil und lässt dem Browser dabei Luft. */
const je = (ja: (m: Modell, t: ITeil) => string | false) => async (m: Modell, teile: ITeil[]): Promise<IFund[]> => {
  const funde: IFund[] = [];
  let uhr = performance.now();
  for (const t of teile) {
    const text = ja(m, t);
    if (text !== false) {
      funde.push({ modell: m, id: t.id, text });
    }
    if (performance.now() - uhr > 50) {
      await atmen();
      uhr = performance.now();
    }
  }
  return funde;
};
const geschossVon = (m: Modell, id: number, tiefe = 0): string => m.geschoss(id) || (tiefe > 5 ? '' : m.traeger(id).map(x => geschossVon(m, x, tiefe + 1)).find(Boolean) ?? '');

const regeln = (u: Umgebung): IRegel[] => [
  {
    titel: 'Kennungen sind eindeutig', sonst: 'schlecht', gut: 'Jede GlobalId kommt nur einmal vor.',
    warum: 'Über die GlobalId finden Anmerkungen, Prüfungen und der Vergleich zweier Fassungen ihr Bauteil. Kommt sie doppelt vor, ist unklar, welches gemeint ist.',
    tun: 'Meist wurde ein Bauteil samt Kennung kopiert oder Modelle wurden zusammengeführt. Im Zeichenprogramm das Bauteil neu anlegen und noch einmal exportieren.',
    finden: m => m.doppelteKennungen().flatMap(ids => ids.map(id => ({ modell: m, id, text: `${einzahl(m.klasseVon(id))}, ${m.guid(id)}` })))
  },
  {
    titel: 'Nichts liegt doppelt übereinander', sonst: 'schlecht', gut: 'Kein Bauteil steckt genau in einem zweiten.',
    warum: 'Zwei gleiche Bauteile am selben Ort sieht man im Bild nicht. In den Mengen zählen sie aber doppelt.',
    tun: 'Eines der beiden im Zeichenprogramm löschen. Oft entstehen sie beim Kopieren zwischen Geschossen.',
    finden: async (m, teile) => {
      const { findDuplicates, makeExclusionSet, qualifiedKey } = await import('@ifc-lite/clash'), nr = new Map(teile.map(t => [t.nr, t]));
      const gewollt = teile.flatMap(t => m.traeger(t.id).map(w => [qualifiedKey('m', String(t.id)), qualifiedKey('m', String(w))] as [string, string]));
      const r = findDuplicates(teile.map(t => {
        const { ecken, dreiecke } = u.szene.koerper(t);
        return { key: String(t.id), ref: t.nr, model: 'm', tag: t.klasse, bounds: { min: t.kiste.min.toArray(), max: t.kiste.max.toArray() }, positions: ecken, indices: dreiecke };
      }), { exclusions: makeExclusionSet(gewollt) });
      const gesehen = new Set<ITeil>();
      return r.clashes.filter(c => c.severity === 'major').flatMap(c => [[c.a.ref, c.b.ref], [c.b.ref, c.a.ref]].map(([a, b]) => [nr.get(a)!, nr.get(b)!])).filter(([a]) => !gesehen.has(a) && gesehen.add(a))
        .map(([a, b]) => ({ modell: m, id: a.id, text: `liegt auf: ${rufname(m, b.id)}` }));
    }
  },
  {
    titel: 'Jedes Bauteil hat ein Geschoss', sonst: 'schlecht', gut: 'Alle Bauteile sind einem Geschoss zugeordnet.',
    warum: 'Ohne Geschoss fehlt das Bauteil, sobald jemand Mengen je Geschoss auswertet oder ein Geschoss einzeln ansieht.',
    tun: 'Im Zeichenprogramm die Ebene oder das Referenzgeschoss des Bauteils prüfen. Gelände und Außenanlagen dürfen ohne Geschoss sein.',
    finden: je((m, t) => !geschossVon(m, t.id) && einzahl(t.klasse))
  },
  {
    titel: 'Jedes Bauteil hat eine Klasse', sonst: 'hinweis', gut: 'Kein Bauteil ist nur ein Platzhalter.',
    warum: 'IfcBuildingElementProxy heißt: Das Programm wusste nicht, was das ist. Wer später alle Wände oder Stützen sucht, findet es nicht.',
    tun: 'Beim Exportieren die Zuordnung der Kategorien zu IFC-Klassen anpassen, in Revit zum Beispiel über „IfcExportAs“.',
    finden: je((_, t) => t.klasse === 'IfcBuildingElementProxy' && 'IfcBuildingElementProxy')
  },
  {
    titel: 'Jedes Bauteil hat einen Namen', sonst: 'hinweis', gut: 'Alle Bauteile haben einen Namen.',
    warum: 'In Listen und Anmerkungen ist ein Bauteil ohne Namen kaum wiederzufinden.', tun: 'Im Zeichenprogramm einen Namen oder Typnamen vergeben.',
    finden: je((m, t) => !m.nameVon(t.id).trim() && m.guid(t.id))
  },
  {
    titel: 'Jedes Bauteil hat Eigenschaften', sonst: 'hinweis', gut: 'Zu allen Bauteilen stehen Eigenschaften oder Mengen in der Datei.',
    warum: 'Ohne Eigenschaften ist das Modell nur ein Bild. Tragfähigkeit, Brandschutz oder Mengen lassen sich nicht auswerten.',
    tun: 'Beim Exportieren die „Property Sets“ und „Base Quantities“ einschalten.',
    finden: je((m, t) => !m.hatSaetze(t.id) && einzahl(t.klasse))
  },
  {
    titel: 'Jedes Bauteil hat ein Material', sonst: 'hinweis', gut: 'Zu allen Bauteilen steht ein Material in der Datei.',
    warum: 'Für Mengen, Kosten und Ökobilanz muss klar sein, woraus ein Bauteil besteht.', tun: 'Im Zeichenprogramm ein Material zuweisen. Bei Türen, Fenstern und Technik fehlt es oft, das kann in Ordnung sein.',
    finden: je((m, t) => !m.material(t.id) && einzahl(t.klasse))
  },
  {
    titel: 'Kein Geschoss ist leer', sonst: 'hinweis', gut: 'In jedem Geschoss stehen Bauteile.',
    warum: 'Leere Geschosse sind meist Hilfsebenen, die beim Exportieren mitkamen. Sie stören bei Auswertungen nach Geschoss.',
    tun: 'In Revit bei Hilfsebenen „Gebäudegeschoss“ ausschalten.',
    finden: m => {
      const voll = (k: Modell['baum']): boolean => k.teile.length > 0 || k.kinder.some(voll);
      return m.gliederung.filter(k => k.klasse === 'IfcBuildingStorey' && !voll(k)).map(k => ({ modell: m, id: k.id, text: 'enthält keine Bauteile' }));
    }
  }
];

export class Check {
  readonly node = el('div');
  private stand = el('p', 'stand');
  private inhalt = el('div');
  private funde: { r: IRegel; funde: IFund[] }[] = [];
  private lauf = 0;

  constructor(private u: Umgebung, private anmerkungen: Anmerkungen) {
    this.stand.setAttribute('role', 'status');
    this.node.append(satz('Sucht nach Fehlern, die in vielen Modellen vorkommen: doppelte Bauteile, fehlende Geschosse, fehlende Angaben.'), taste('ausfuehren', 'Modell prüfen', () => this.pruefen(), '', 'haupt'), this.stand, this.inhalt);
    u.bei(['modelle'], () => this.leeren());
  }
  leeren(): void {
    this.lauf++;
    this.funde = [];
    this.stand.textContent = '';
    this.inhalt.replaceChildren();
  }

  private async pruefen(): Promise<void> {
    this.leeren();
    const { u, lauf } = this, modelle = u.modelle.filter(m => m.an), funde: typeof this.funde = [];
    try {
      for (const r of regeln(u)) {
        this.stand.textContent = `Wird geprüft … ${r.titel}`;
        await atmen();
        const alle: IFund[] = [];
        for (const m of modelle) {
          alle.push(...(await r.finden(m, u.szene.von(m).filter(t => !ANFANGS_AUS.has(t.klasse)))));
        }
        if (lauf !== this.lauf) {
          return;
        }
        funde.push({ r, funde: alle });
      }
    } catch (e) {
      console.error(e);
      this.stand.textContent = 'Die Prüfung ist an diesem Modell gescheitert.';
      return;
    }
    this.funde = funde;
    this.zeigen(modelle);
  }

  private zeigen(modelle: Modell[]): void {
    const { u } = this, offen = this.funde.filter(x => x.funde.length), zaehle = (l: Lage) => offen.filter(x => x.r.sonst === l).length;
    const fehler = zaehle('schlecht'), hinweise = zaehle('hinweis');
    this.stand.textContent = fehler || hinweise ? `${fehler ? menge(fehler, 'Fehler', 'Fehler') : 'Keine Fehler'}, ${hinweise ? menge(hinweise, 'Hinweis', 'Hinweise') : 'keine Hinweise'}.` : 'Alles in Ordnung.';
    const betroffen = formen(u, offen.flatMap(x => x.funde));
    this.inhalt.replaceChildren(...modelle.map(m => el('p', '', el('strong', '', m.name), el('small', '', ` ${m.herkunft}, ${menge(u.szene.von(m).filter(t => !ANFANGS_AUS.has(t.klasse)).length, 'Bauteil', 'Bauteile')}`))),
      el('div', '', ...this.funde.map(({ r, funde }) => befund(u, funde.length ? r.sonst : 'gut', r.titel, funde.length ? `${r.sonst === 'schlecht' ? 'Fehler' : 'Hinweis'}, ${menge(funde.length, 'Stelle', 'Stellen')}` : r.gut, funde, () => {
        const teile = formen(u, funde);
        return [satz(`**Warum?** ${r.warum}`), ...(funde.length ? [satz(`**Was tun?** ${r.tun}`)] : []), ...(teile.length ? [el('div', 'leiste', taste('zeiger', 'Alle auswählen', () => u.hinsehen(teile)),
          taste('farbe', 'Einfärben', () => u.ergebnisFaerben({ titel: r.titel, gruppen: geprueft([], teile) })))] : [])];
      }))),
      ...(offen.length ? [el('div', 'leiste', ...(betroffen.length ? [taste('notiz', 'Als Anmerkungen', () => this.anmerken(), 'Je Punkt eine Anmerkung mit Blick und Bauteilen. Du kannst sie als BCF weitergeben.')] : []),
        taste('sichern', 'Ergebnis als CSV', () => alsCsv('Modell-Check.csv', [['Prüfung', 'Bauteil', 'Bauteilart', 'GlobalId', 'Modell', 'Befund'], ...offen.flatMap(({ r, funde }) => funde.map(f => [r.titel, rufname(f.modell, f.id), f.modell.klasseVon(f.id), f.modell.guid(f.id), f.modell.name, f.text]))])))] : []));
  }

  private async anmerken(): Promise<void> {
    const offen = this.funde.filter(x => x.funde.length);
    for (const { r, funde } of offen) {
      await this.anmerkungen.neu({ titel: `Nicht erfüllt: ${r.titel}`, text: [r.tun, ...funde.slice(0, 10).map(f => `${rufname(f.modell, f.id)}: ${f.text}`), funde.length > 10 ? `und ${funde.length - 10} weitere` : ''].filter(Boolean).join('\n'), art: 'Issue', teile: formen(this.u, funde).slice(0, 500) });
    }
    hinweis(`${offen.length === 1 ? 'Eine Anmerkung' : `${offen.length} Anmerkungen`} angelegt, zu finden unter „Anmerkungen“.`);
  }
}
