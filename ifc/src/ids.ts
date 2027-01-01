/** Anforderungen aus einer IDS-Datei am Modell prüfen */
import type { IDSDocument, IDSEntityResult, IDSSpecificationResult, TranslationService } from '@ifc-lite/ids';

import type { Anmerkungen } from './anmerkungen.ts';
import { alsCsv, befund, bilanz, formen, rufname } from './befund.ts';
import { geprueft } from './farben.ts';
import { Idsbau } from './idsbau.ts';
import type { Modell } from './lesen.ts';
import { bildtaste, dateiWaehlen, el, hinweis, knopf, satz, symbol, taste } from './oberflaeche.ts';
import type { IWerkzeug } from './pruefen.ts';
import type { Umgebung } from './umgebung.ts';

interface IErgebnis {
  spez: IDSSpecificationResult['specification'];
  teile: { modell: Modell; e: IDSEntityResult }[];
  /** Zum Beispiel: Es muss eine geben, oder es darf keine geben */
  anzahl: string;
  lage: 'gut' | 'schlecht' | 'leer' | 'fehler';
}

/** ifc-lite schreibt englische Anführungszeichen. */
const schoen = (text: string) => text.replace(/"([^"]*)"/g, '„$1“');

export class Ids implements IWerkzeug {
  readonly titel = 'Anforderungen';
  readonly hilfe = 'Eine IDS-Datei sagt, welche Angaben in einem Modell stehen müssen, zum Beispiel: Jede Wand braucht einen Feuerwiderstand. IDS ist ein offenes Format von buildingSMART, viele Programme lesen es.';
  readonly node = el('div', 'stapel');
  readonly aktionen = el('span', 'aktionen');
  lage: IWerkzeug['lage'] = null;
  /** Was gerade geladen ist, für „Weiterarbeiten“ */
  datei: { name: string; text: string } | null = null;
  private doc: IDSDocument | null = null;
  private ergebnisse: IErgebnis[] = [];
  private lauf = 0;
  private wer!: TranslationService;
  private stand = el('p', 'stand');
  private veraltet = false;
  private bau: Idsbau;
  private schreibt = false;

  constructor(private u: Umgebung, private anmerkungen: Anmerkungen, private geaendert: () => void, private nachVorn: () => void) {
    this.bau = new Idsbau(u, { pruefen: (text, name) => this.laden(text, name), zurueck: () => ((this.schreibt = false), this.bauen()) });
    this.stand.setAttribute('role', 'status');
    u.bei(['modelle'], () => {
      // Das alte Ergebnis passt nicht mehr zu den offenen Modellen.
      this.ergebnisse = [];
      this.lauf++;
      this.veraltet = !!this.doc;
      this.bauen();
    });
    this.bauen();
  }

  async laden(text: string, name: string, gleich = true): Promise<void> {
    this.nachVorn();
    try {
      const { parseIDS } = await import('@ifc-lite/ids');
      this.doc = parseIDS(text);
      this.datei = { name, text };
      this.schreibt = false;
      this.ergebnisse = [];
      this.veraltet = false;
      if (gleich) {
        await this.pruefen();
      } else {
        this.bauen();
      }
      this.u.melde('pruefung');
    } catch (e) {
      console.error(e);
      hinweis(`${name} lässt sich nicht als IDS lesen. Eine IDS-Datei endet auf .ids und enthält Anforderungen an ein Modell.`, 9000);
    }
  }
  leeren(): void {
    this.doc = this.datei = null;
    this.schreibt = false;
    this.ergebnisse = [];
    this.bauen();
  }

  private async pruefen(): Promise<void> {
    const { doc, u } = this, lauf = ++this.lauf;
    if (!doc) {
      return;
    }
    const modelle = u.modelle.filter(m => m.an);
    const [{ validateIDS, createTranslationService }, { createDataAccessor }] = await Promise.all([import('@ifc-lite/ids'), import('@ifc-lite/ids/bridge')]);
    this.wer = createTranslationService('de');
    const je: IDSSpecificationResult[][] = [];
    this.stand.textContent = 'Wird geprüft …';
    for (const m of modelle) {
      const r = await validateIDS(doc, createDataAccessor(m.store), { modelId: m.summe, schemaVersion: m.store.schemaVersion, entityCount: m.store.entityCount }, {
        translator: this.wer, includePassingEntities: true, yieldEveryMs: 50, onProgress: f => lauf === this.lauf && (this.stand.textContent = `Wird geprüft … ${Math.round(f.percentage)} %`)
      });
      if (lauf !== this.lauf) {
        return;
      }
      je.push(r.specificationResults);
    }
    this.ergebnisse = doc.specifications.map((spez, i) => {
      const r = je.map(x => x[i]), teile = r.flatMap((x, j) => x.entityResults.map(e => ({ modell: modelle[j], e })));
      // Über mehrere Modelle zählt die Summe: Türen müssen nicht auch im Tragwerksmodell stehen.
      const zahl = r.reduce((n, x) => n + x.applicableCount, 0), min = spez.minOccurs ?? 0, max = spez.maxOccurs ?? 'unbounded';
      const anzahl = max !== 'unbounded' && zahl > max ? (max === 0 ? `Davon darf es keine geben, gefunden: ${zahl}.` : `Höchstens ${max} erlaubt, gefunden: ${zahl}.`) : zahl < min ? `Mindestens ${min} verlangt, gefunden: ${zahl}.` : '';
      const fehler = r.find(x => x.error)?.error;
      return { spez, teile, anzahl: fehler ?? anzahl, lage: fehler ? 'fehler' : anzahl || (max !== 0 && teile.some(t => !t.e.passed)) ? 'schlecht' : zahl || max === 0 ? 'gut' : 'leer' };
    });
    this.veraltet = false;
    this.bauen();
    this.alleFaerben();
  }

  private alleFaerben(): void {
    const schlecht = new Set(this.ergebnisse.flatMap(r => this.formen(this.durchgefallen(r)))), gut = [...new Set(this.ergebnisse.flatMap(r => this.formen(r.teile)))].filter(t => !schlecht.has(t));
    this.u.ergebnisFaerben({ titel: this.doc!.info.title, gruppen: geprueft(gut, [...schlecht]) });
  }

  private durchgefallen = (r: IErgebnis) => (r.spez.maxOccurs === 0 ? r.teile : r.teile.filter(t => !t.e.passed));
  private formen = (t: { modell: Modell; e: IDSEntityResult }[]) => formen(this.u, t.map(x => ({ modell: x.modell, id: x.e.expressId })));
  private gruende = (r: IErgebnis, e: IDSEntityResult): string => (r.spez.maxOccurs === 0 ? 'Davon darf es keine geben.' : e.requirementResults.filter(x => x.status === 'fail').map(x => `${schoen(this.wer.describeFailure(x))}.`).join(' '));

  private async schreiben(doc: IDSDocument | null): Promise<void> {
    if (await this.bau.oeffnen(doc)) {
      this.schreibt = true;
      this.aktionen.replaceChildren();
      this.node.replaceChildren(this.bau.node);
    }
  }

  private bauen(): void {
    if (this.schreibt) {
      return;
    }
    const { doc } = this;
    const waehlen = async () => {
      const [d] = await dateiWaehlen('.ids,.xml', false);
      if (d) {
        await this.laden(await d.text(), d.name);
      }
    };
    this.aktionen.replaceChildren();
    if (!doc) {
      this.lage = null;
      this.geaendert();
      this.stand.textContent = '';
      const weg = (zeichen: string, wort: string, klein: string, tun: () => unknown) => {
        const k = knopf('', tun, 'weg');
        k.append(symbol(zeichen), el('span', '', wort, el('small', '', klein)));
        return k;
      };
      return this.node.replaceChildren(el('div', 'wahl', weg('dateien', 'IDS-Datei öffnen', 'zum Beispiel vom Auftraggeber', waehlen), weg('stift', 'Selbst schreiben', 'mit einem Formular, ohne Code', () => this.schreiben(null)),
        weg('haus', 'Beispielprüfung', 'sechs Anforderungen ans Beispielhaus', async () => this.laden(await (await fetch('beispielpruefung.ids')).text(), 'beispielpruefung.ids'))), this.stand);
    }
    const aendern = bildtaste('stift', 'Anforderungen bearbeiten', () => this.schreiben(doc), 'Im Formular ändern, neu prüfen oder speichern'), andere = bildtaste('dateien', 'Andere IDS-Datei', waehlen);
    const kopf = el('h3', '', doc.info.title || this.datei?.name || 'Prüfung');
    if (doc.info.description) {
      kopf.dataset.tipp = doc.info.description;
    }
    if (!this.ergebnisse.length) {
      this.stand.textContent = this.veraltet ? 'Die offenen Modelle haben sich geändert.' : '';
      this.lage = null;
      this.aktionen.replaceChildren(aendern, andere);
      this.node.replaceChildren(kopf, this.stand, taste('ausfuehren', this.veraltet ? 'Neu prüfen' : 'Prüfen', () => this.pruefen(), '', 'haupt'));
      return this.geaendert();
    }
    this.stand.textContent = '';
    const zaehle = (l: IErgebnis['lage']) => this.ergebnisse.filter(r => r.lage === l).length, gut = zaehle('gut'), schlecht = zaehle('schlecht');
    this.lage = { lage: schlecht ? 'schlecht' : gut ? 'gut' : 'leer', kurz: gut + schlecht ? `${gut} von ${gut + schlecht} erfüllt` : 'passt nicht zum Modell' };
    this.aktionen.replaceChildren(bildtaste('farbe', 'Alle einfärben', () => this.alleFaerben(), 'Blau: erfüllt alles. Orange: mindestens eine Anforderung nicht erfüllt.'),
      ...(schlecht ? [bildtaste('notiz', 'Als Anmerkungen', () => this.uebernehmen(), 'Je nicht erfüllter Anforderung eine Anmerkung mit Blick und Bauteilen')] : []), bildtaste('sichern', 'Als CSV speichern', () => this.csv(), 'Alle geprüften Bauteile als Tabelle'), aendern, andere);
    const folge = { schlecht: 0, fehler: 1, gut: 2, leer: 3, hinweis: 4 };
    this.node.replaceChildren(kopf, bilanz([['schlecht', schlecht, 'nicht erfüllt'], ['gut', gut, 'erfüllt'], ['fehler', zaehle('fehler'), 'nicht prüfbar'], ['leer', zaehle('leer'), 'ohne Bauteile']]), this.stand,
      el('div', '', ...[...this.ergebnisse].sort((a, b) => folge[a.lage] - folge[b.lage]).map(r => this.eine(r))));
    this.geaendert();
  }

  private eine(r: IErgebnis): HTMLElement {
    const ab = this.durchgefallen(r), viele = r.teile.length && r.spez.maxOccurs !== 0;
    return befund(this.u, r.lage, r.spez.name, viele ? `${(r.teile.length - ab.length).toLocaleString('de-DE')}/${r.teile.length.toLocaleString('de-DE')}` : '', ab.map(t => ({ modell: t.modell, id: t.e.expressId, text: this.gruende(r, t.e) })), () => [
      ...(r.spez.description ? [el('p', '', r.spez.description)] : []), ...(r.spez.instructions ? [el('p', '', r.spez.instructions)] : []), ...(r.anzahl ? [el('p', 'warnung', r.anzahl)] : []),
      el('p', '', el('strong', '', 'Gilt für: '), schoen(r.spez.applicability.facets.map(f => this.wer.describeFacet(f, 'applicability')).join(' und ')) || 'alles'),
      ...(r.spez.requirements.length ? [el('p', '', el('strong', '', 'Verlangt: '), schoen(r.spez.requirements.map(x => this.wer.describeRequirement(x)).join(', ')))] : [])
    ], () => {
      const schlecht = this.formen(ab), alle = this.formen(r.teile);
      alle.length && this.u.ergebnisFaerben({ titel: r.spez.name, gruppen: geprueft(alle.filter(t => !schlecht.includes(t)), schlecht) });
    });
  }

  private async uebernehmen(): Promise<void> {
    const schlecht = this.ergebnisse.filter(r => r.lage === 'schlecht');
    for (const r of schlecht) {
      const ab = this.durchgefallen(r), namen = ab.slice(0, 10).map(t => `${rufname(t.modell, t.e.expressId)}: ${this.gruende(r, t.e)}`);
      await this.anmerkungen.neu({ titel: r.spez.name, text: [r.spez.description ?? '', r.anzahl, ...namen, ab.length > 10 ? `und ${ab.length - 10} weitere` : ''].filter(Boolean).join('\n'), art: 'Issue', teile: this.formen(ab).slice(0, 500) });
    }
    hinweis(schlecht.length ? `${schlecht.length === 1 ? 'Eine Anmerkung' : `${schlecht.length} Anmerkungen`} angelegt.` : 'Es gibt keine Fehler, also auch nichts anzumerken.');
  }

  private csv(): void {
    alsCsv('Prüfung.csv', [['Anforderung', 'erfüllt', 'Bauteil', 'Bauteilart', 'GlobalId', 'Modell', 'Grund'], ...this.ergebnisse.flatMap(r => r.teile.map(t => {
      const ab = this.durchgefallen(r).includes(t);
      return [r.spez.name, ab ? 'Nein' : 'Ja', t.modell.nameVon(t.e.expressId), t.modell.klasseVon(t.e.expressId), t.modell.guid(t.e.expressId), t.modell.name, ab ? this.gruende(r, t.e) : ''];
    }))]);
  }
}
