/**
 * Anmerkungen am Modell im offenen Format BCF: Blick, Bauteile, Schnitt, Bild und Text. Der Reihe nach gezeigt sind sie
 * zugleich die Stationen einer Vorführung.
 */
import type { BCFProject, BCFTopic, BCFViewpoint } from '@ifc-lite/bcf';

import { ANFANGS_AUS } from './begriffe.ts';
import { bildknopf, bildreihe, bildtaste, dateiWaehlen, el, fragen, hinweis, knopf, kopfzeile, satz, speichern, symbol, taste } from './oberflaeche.ts';
import type { Punkt } from './lesen.ts';
import type { Achse, Blick, ITeil } from './szene.ts';
import type { IStand } from './stand.ts';
import type { Umgebung } from './umgebung.ts';

type Wort = [id: string, zeichen: string, wort: string];
const ARTEN: Wort[] = [['Issue', 'warnung', 'Fehler'], ['Question', 'frage', 'Frage'], ['Remark', 'info', 'Hinweis'], ['Task', 'aufgabe', 'Aufgabe']];
const STATUS: Wort[] = [['Open', 'kreis', 'offen'], ['In Progress', 'halb', 'in Arbeit'], ['Closed', 'richtig', 'erledigt']];
/** Andere Programme benutzen auch eigene Wörter, zum Beispiel „Active“. Die bleiben stehen, wie sie sind. */
const finde = (liste: Wort[], x?: string): Wort => liste.find(([id]) => id.toLowerCase() === x?.toLowerCase()) ?? [x ?? '', liste[0][1], x ?? ''];
const NAME = 'binf-ifc-name';
const ACHSEN: Achse[] = ['laengs', 'quer', 'hoehe'];
const WINKEL = 45;
const bib = () => import('@ifc-lite/bcf');
const xyz = (p: { x: number; y: number; z: number }): Punkt => [p.x, p.y, p.z];
const alsXyz = ([x, y, z]: number[]) => ({ x, y, z });
/** Die angeklickte Stelle steht in der BCF-Datei als Linie ohne Länge. Andere Programme stört das nicht. */
const alsLinie = (p: Punkt) => ({ startPoint: alsXyz(p), endPoint: alsXyz(p) });
const laenge = (v: number[]) => Math.hypot(...v) || 1;

export class Anmerkungen {
  readonly node = el('section', 'tafel');
  private projekt: BCFProject | null = null;
  private offen: string | null = null;
  private bilder = new Map<BCFViewpoint, string>();
  /** Öffnet den Bereich, wenn jemand auf eine Nadel klickt */
  nachVorn: () => void = () => undefined;
  private entwurf: { stelle: Punkt | null; teile: ITeil[]; form: HTMLElement; alt?: BCFTopic } | null = null;
  private nur: 'alle' | 'offen' = 'alle';
  private nadeln = new Map<string, HTMLButtonElement>();

  constructor(private u: Umgebung) {
    u.bei(['anmerkungen'], () => this.bauen());
    u.bei(['modelle'], () => this.heften());
    this.bauen();
  }

  get anzahl(): number {
    return this.projekt?.topics.size ?? 0;
  }
  private get themen(): BCFTopic[] {
    return [...(this.projekt?.topics.values() ?? [])];
  }
  /** Was gerade gezeigt wird, geht in der Live-Runde und auf den Beamer mit. */
  get gezeigt(): IStand['a'] {
    const t = this.offen ? this.projekt?.topics.get(this.offen) : undefined;
    return t && { titel: t.title.slice(0, 200), text: (t.description ?? '').slice(0, 1000) };
  }

  // ---- Blick und BCF

  private async standpunkt(stelle: Punkt | null): Promise<BCFViewpoint> {
    const { szene, teile } = this.u, { generateUuid } = await bib();
    const b = szene.blick, d = [0, 1, 2].map(i => b[i + 3] - b[i]), n = laenge(d), r = d.map(x => x / n);
    // Nach oben zeigt bei BCF nicht einfach z, sondern senkrecht zum Blick.
    const oben = Math.abs(r[2]) > 0.999 ? [0, 1, 0] : [-r[2] * r[0], -r[2] * r[1], 1 - r[2] * r[2]], o = laenge(oben);
    const weg = teile.filter(t => szene.verborgen.has(t) && !ANFANGS_AUS.has(t.klasse)), da = teile.filter(t => !szene.verborgen.has(t));
    const guids = (t: ITeil[]) => t.map(x => ({ ifcGuid: x.modell.guid(x.id) })).filter(x => x.ifcGuid);
    const s = szene.schnitt;
    return {
      guid: generateUuid(),
      perspectiveCamera: { cameraViewPoint: alsXyz(b.slice(0, 3)), cameraDirection: alsXyz(r), cameraUpVector: alsXyz(oben.map(x => x / o)), fieldOfView: WINKEL, aspectRatio: szene.seitenverhaeltnis },
      components: {
        selection: guids(szene.auswahl),
        visibility: { ...(weg.length > da.length ? { defaultVisibility: false, exceptions: guids(da) } : { defaultVisibility: true, exceptions: guids(weg) }), viewSetupHints: { spacesVisible: da.some(t => t.klasse === 'IfcSpace'), spaceBoundariesVisible: false, openingsVisible: da.some(t => t.klasse === 'IfcOpeningElement') } }
      },
      // Die Richtung zeigt in BCF auf die weggeschnittene Seite.
      ...(s ? { clippingPlanes: [{ location: alsXyz(ACHSEN.map(a => (a === s.achse ? s.lage : 0))), direction: alsXyz(ACHSEN.map(a => (a === s.achse ? (s.umgekehrt ? -1 : 1) : 0))) }] } : {}),
      ...(stelle ? { lines: [alsLinie(stelle)] } : {}),
      snapshotData: Uint8Array.from(atob(szene.foto().split(',')[1]), c => c.charCodeAt(0))
    };
  }

  private anwenden(v: BCFViewpoint): void {
    const { u } = this, { szene } = u;
    const je = new Map<string, ITeil>();
    u.modelle.flatMap(m => szene.von(m)).forEach(t => je.set(t.modell.guid(t.id), t));
    const teile = (k?: { ifcGuid?: string }[]) => (k ?? []).map(x => je.get(x.ifcGuid ?? '')).filter(t => !!t);
    const sicht = v.components?.visibility;
    szene.verborgen.clear();
    const ausnahmen = new Set(teile(sicht?.exceptions));
    for (const t of je.values()) {
      const gern = !ANFANGS_AUS.has(t.klasse) || (t.klasse === 'IfcSpace' && sicht?.viewSetupHints?.spacesVisible) || (t.klasse === 'IfcOpeningElement' && sicht?.viewSetupHints?.openingsVisible);
      if (sicht?.defaultVisibility === false ? !ausnahmen.has(t) : ausnahmen.has(t) || !gern) {
        szene.verborgen.add(t);
      }
    }
    szene.sichtbarkeit();
    const gewaehlt = teile(v.components?.selection);
    szene.waehlen(gewaehlt);
    const p = v.clippingPlanes?.[0], i = p ? xyz(p.direction).findIndex(x => Math.abs(x) > 0.99) : -1;
    szene.schneiden(p && i >= 0 ? { achse: ACHSEN[i], lage: xyz(p.location)[i], umgekehrt: xyz(p.direction)[i] < 0 } : null);
    const k = v.perspectiveCamera ?? v.orthogonalCamera;
    if (k) {
      const ort = xyz(k.cameraViewPoint), r = xyz(k.cameraDirection), n = laenge(r);
      // BCF kennt kein Ziel, nur die Richtung. Gedreht wird dann um die Stelle, die den Bauteilen am nächsten liegt.
      const mitten = (gewaehlt.length ? gewaehlt : u.teile).map(t => szene.mitte(t));
      const entlang = mitten.map(m => m.reduce((s, x, j) => s + ((x - ort[j]) * r[j]) / n, 0)).sort((a, b) => a - b);
      let weit = Math.max(1, entlang[entlang.length >> 1] ?? 10);
      const ziel = ort.map((x, j) => x + (r[j] / n) * weit);
      const winkel = v.perspectiveCamera?.fieldOfView;
      weit = winkel ? (weit * Math.tan((winkel * Math.PI) / 360)) / Math.tan((WINKEL * Math.PI) / 360) : (v.orthogonalCamera?.viewToWorldScale ?? 20) / 2 / Math.tan((WINKEL * Math.PI) / 360);
      const blick = [...ziel.map((x, j) => x - (r[j] / n) * weit), ...ziel] as Blick;
      szene.durchsehen(gewaehlt.length > 0 && !szene.zuErkennen(blick, gewaehlt));
      szene.blicken(blick);
    } else if (gewaehlt.length) {
      szene.auf(gewaehlt);
    }
    u.objekt = null;
    u.melde('sicht', 'auswahl');
  }

  /** Legt eine Anmerkung an. teile: erst auswählen und heranholen, sonst gilt die Ansicht, wie sie ist. */
  async neu(a: { titel: string; text: string; art: string; teile?: ITeil[]; stelle?: Punkt | null }): Promise<BCFTopic> {
    const b = await bib();
    const { u } = this;
    if (a.teile?.length) {
      // Steht der Blick schon richtig, weil jemand gerade hingesehen hat, bleibt er.
      if (!a.teile.every(t => u.auswahl.includes(t)) || u.auswahl.length !== a.teile.length) {
        u.waehlen(a.teile);
        u.szene.auf(a.teile, false);
        u.durchsehen(!u.szene.zuErkennen(u.szene.blick, a.teile));
      }
    }
    this.projekt ??= b.createBCFProject({ name: u.modelle[0]?.name ?? 'Anmerkungen', version: '2.1' });
    const t = b.createBCFTopic({ title: a.titel, description: a.text, author: this.name, topicType: a.art, topicStatus: 'Open' });
    t.viewpoints.push(await this.standpunkt(a.stelle ?? null));
    t.header = u.modelle.map(m => ({ filename: m.name, isExternal: true, ifcProject: m.guid(m.baum.id) || undefined }));
    b.addTopicToProject(this.projekt, t);
    u.melde('anmerkungen');
    return t;
  }
  private get name(): string {
    return localStorage.getItem(NAME) || 'anonym';
  }

  /** Wartet das Formular darauf, dass jemand die Stelle im Modell anklickt? */
  get setzt(): boolean {
    return !!this.entwurf && !this.entwurf.alt && this.node.isConnected;
  }
  stelle(t: ITeil, p: Punkt): void {
    this.entwurf!.stelle = p;
    this.entwurf!.teile = [t];
    this.u.waehlen([t]);
    this.heften();
  }
  abbrechen(): void {
    this.entwurf = null;
    this.u.szene.flaeche.style.cursor = '';
    this.bauen();
  }

  /** Öffnet das Formular in der Leiste. Das Modell bleibt dabei bedienbar, man kann weiter drehen und eine Stelle anklicken. */
  schreiben(teile: ITeil[] = this.u.auswahl, alt?: BCFTopic): void {
    const titel = el('input'), text = el('textarea'), name = el('input');
    let art = alt?.topicType ?? ARTEN[0][0];
    Object.assign(titel, { required: true, maxLength: 200, placeholder: 'Was fällt dir auf?', value: alt?.title ?? '' });
    Object.assign(text, { rows: 3, maxLength: 4000, placeholder: 'Mehr dazu (freiwillig)', value: alt?.description ?? '' });
    Object.assign(name, { maxLength: 80, value: localStorage.getItem(NAME) ?? '', placeholder: 'Dein Name (freiwillig)' });
    ([[titel, 'Titel'], [text, 'Text'], [name, 'Dein Name']] as const).forEach(([f, n]) => f.setAttribute('aria-label', n));
    const ok = el('button', 'haupt', alt ? 'Ändern' : 'Anlegen');
    const form = el('form', 'schreiben', bildreihe('Art', ARTEN, art, w => (art = w)), titel, text, ...(alt ? [] : [name]), el('div', 'leiste', ok, knopf('Abbrechen', () => this.abbrechen())),
      ...(alt ? [] : [el('small', '', 'Klick im Modell auf die Stelle. Blick und Bild kommen mit, wie du sie jetzt siehst.')]));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const { stelle } = this.entwurf!;
      name.value.trim() ? localStorage.setItem(NAME, name.value.trim()) : alt || localStorage.removeItem(NAME);
      ok.disabled = true;
      this.entwurf = null;
      this.u.szene.flaeche.style.cursor = '';
      if (alt) {
        Object.assign(alt, { title: titel.value.trim(), description: text.value.trim(), topicType: art, modifiedDate: new Date().toISOString(), modifiedAuthor: this.name });
      } else {
        await this.neu({ titel: titel.value.trim(), text: text.value.trim(), art, stelle });
      }
      this.u.melde('anmerkungen', 'sicht');
    });
    this.entwurf = { stelle: null, teile, form, alt };
    if (!alt) {
      this.offen = null;
      this.u.szene.flaeche.style.cursor = 'crosshair';
    }
    this.bauen();
    titel.focus();
  }

  /** Wo sitzt die Nadel? An der angeklickten Stelle, sonst mitten auf den gewählten Bauteilen. */
  private ortVon(t: BCFTopic): Punkt | null {
    const v = t.viewpoints[0], l = v?.lines?.[0];
    if (l && Object.is(l.startPoint.x, l.endPoint.x) && l.startPoint.y === l.endPoint.y && l.startPoint.z === l.endPoint.z) {
      return xyz(l.startPoint);
    }
    const teile = (v?.components?.selection ?? []).slice(0, 50).flatMap(k => this.u.modelle.map(m => {
      const id = k.ifcGuid ? m.idVon(k.ifcGuid) : null;
      return id ? this.u.szene.teil(m, id) : undefined;
    })).filter(x => !!x);
    return teile.length ? this.mitteVon(teile) : null;
  }
  private mitteVon(teile: ITeil[]): Punkt {
    const m = teile.map(t => this.u.szene.mitte(t));
    return [0, 1, 2].map(i => m.reduce((s, x) => s + x[i], 0) / m.length) as Punkt;
  }
  private heften(): void {
    const { entwurf: e } = this, an: { knoten: HTMLElement; punkt: Punkt }[] = [];
    this.themen.forEach((t, i) => {
      const punkt = this.ortVon(t);
      if (punkt) {
        const k = this.nadeln.get(t.guid) ?? knopf('', () => {
          this.nachVorn();
          this.zeigen(t);
        }, 'nadel');
        this.nadeln.set(t.guid, k);
        k.replaceChildren(el('span', '', String(i + 1)));
        k.dataset.art = t.topicType ?? '';
        k.dataset.tipp = t.title;
        k.setAttribute('aria-label', `Anmerkung ${i + 1}: ${t.title}`);
        k.classList.toggle('erledigt', finde(STATUS, t.topicStatus)[0] === 'Closed');
        k.classList.toggle('offen', t.guid === this.offen);
        an.push({ knoten: k, punkt });
      }
    });
    const ort = e && !e.alt ? e.stelle ?? (e.teile.length ? this.mitteVon(e.teile) : null) : null;
    if (ort) {
      const k = this.nadeln.get('') ?? el('button', 'nadel offen', el('span', '', '+'));
      k.tabIndex = -1;
      k.setAttribute('aria-hidden', 'true');
      this.nadeln.set('', k);
      an.push({ knoten: k, punkt: ort });
    }
    this.u.szene.anheften('anmerkungen', an);
  }

  // ---- Dateien

  async laden(daten: Blob | Uint8Array, name = ''): Promise<void> {
    try {
      const p = await (await bib()).readBCF(daten);
      if (this.projekt?.topics.size) {
        p.topics.forEach((t, id) => this.projekt!.topics.set(id, t));
      } else {
        this.projekt = p;
      }
      this.offen = null;
      if (name) {
        hinweis(p.topics.size ? `${p.topics.size === 1 ? 'Eine Anmerkung' : `${p.topics.size} Anmerkungen`} aus ${name} geladen.` : `In ${name} stehen keine Anmerkungen.`);
      }
      this.u.melde('anmerkungen');
    } catch (e) {
      console.error(e);
      hinweis(`${name || 'Die Datei'} lässt sich nicht als BCF lesen.`);
    }
  }
  async packen(): Promise<Blob | null> {
    return this.projekt?.topics.size ? (await bib()).writeBCF(this.projekt) : null;
  }
  leeren(): void {
    this.projekt = this.offen = null;
    this.abbrechen();
    this.u.melde('anmerkungen');
  }

  // ---- Oberfläche

  private bild(t: BCFTopic): string | undefined {
    const v = t.viewpoints.find(x => x.snapshotData);
    if (!v) {
      return undefined;
    }
    if (!this.bilder.has(v)) {
      this.bilder.set(v, URL.createObjectURL(new Blob([v.snapshotData as Uint8Array<ArrayBuffer>], { type: 'image/png' })));
    }
    return this.bilder.get(v);
  }

  private zeigen(t: BCFTopic | undefined): void {
    this.offen = t?.guid ?? null;
    if (t?.viewpoints[0]) {
      this.anwenden(t.viewpoints[0]);
    }
    this.bauen();
    this.u.melde('sicht');
  }

  private bauen(): void {
    const { themen } = this, t = themen.find(x => x.guid === this.offen);
    const fokus = this.node.contains(document.activeElement) && (document.activeElement as HTMLElement).dataset.merk;
    this.node.replaceChildren(...(this.entwurf ? [kopfzeile(this.entwurf.alt ? 'Anmerkung ändern' : 'Neue Anmerkung', ''), this.entwurf.form] : t ? this.eine(t, themen) : this.alle(themen)));
    if (fokus) {
      this.node.querySelector<HTMLElement>(`[data-merk="${fokus}"]`)?.focus();
    }
    this.heften();
  }

  private alle(themen: BCFTopic[]): HTMLElement[] {
    const laden = bildtaste('einlesen', 'BCF-Datei laden', async () => {
      for (const d of await dateiWaehlen('.bcf,.bcfzip,.zip', true)) {
        await this.laden(d, d.name);
      }
    }, 'Anmerkungen aus einem anderen Programm oder von jemand anderem');
    const neu = bildtaste('plus', 'Neue Anmerkung', () => this.schreiben(), 'Stelle im Modell zeigen und aufschreiben, was auffällt'), sichern = bildtaste('sichern', 'Als BCF speichern', async () => {
      const b = await this.packen();
      if (b) {
        speichern('Anmerkungen.bcfzip', b);
      }
    }, 'Zum Weitergeben oder Abgeben. Sonst bleiben sie nur in diesem Browser.');
    const kopf = kopfzeile('Anmerkungen', 'Halte fest, was dir am Modell auffällt. Andere öffnen die Anmerkung und sehen genau dieselbe Stelle. Gespeichert wird im offenen Format BCF, das auch Revit, Archicad, Solibri und BIMcollab lesen.', neu, laden, ...(themen.length ? [sichern] : []));
    if (!themen.length) {
      return [kopf, el('div', 'leerbild', symbol('notiz'), satz('Noch keine Anmerkungen'), taste('plus', 'Erste Anmerkung', () => this.schreiben(), '', 'haupt'))];
    }
    const erledigt = (t: BCFTopic) => finde(STATUS, t.topicStatus)[0] === 'Closed', fertig = themen.filter(erledigt).length;
    return [kopf, ...(fertig && fertig < themen.length ? [bildreihe<'alle' | 'offen'>('Welche?', [['alle', 'alle', `Alle (${themen.length})`], ['offen', 'kreis', `Nur offene (${themen.length - fertig})`]], this.nur, w => {
      this.nur = w;
      this.bauen();
    })] : []), el('div', 'karteikarten', ...themen.map((t, i) => [t, i] as const).filter(([t]) => this.nur === 'alle' || !fertig || fertig === themen.length || !erledigt(t)).map(([t, i]) => {
      const k = knopf('', () => this.zeigen(t), 'anmerkung'), bild = this.bild(t), [art, zeichen, wort] = finde(ARTEN, t.topicType), status = finde(STATUS, t.topicStatus);
      const oben = el('span', 'bild', el('span', 'nummer', String(i + 1)));
      if (bild) {
        const b = el('img');
        Object.assign(b, { src: bild, alt: '', loading: 'lazy' });
        oben.prepend(b);
      }
      const marken = el('span', 'marken', symbol(zeichen), symbol(status[1]), ...(t.comments.length ? [symbol('fragen'), String(t.comments.length)] : []));
      marken.dataset.art = art;
      k.append(oben, el('strong', '', t.title), marken, el('span', 'nurlesen', `${wort}, ${status[2]}`));
      k.dataset.tipp = `${t.title}\n${wort}, ${status[2]}`;
      k.classList.toggle('erledigt', erledigt(t));
      return k;
    }))];
  }

  private eine(t: BCFTopic, themen: BCFTopic[]): HTMLElement[] {
    const i = themen.indexOf(t), { u } = this;
    const gehe = (zeichen: string, name: string, n: number) => {
      const k = bildknopf(zeichen, name, () => this.zeigen(themen[n]));
      k.disabled = !themen[n];
      k.dataset.merk = name;
      return k;
    };
    const antwort = el('textarea'), [art, zeichen, wort] = finde(ARTEN, t.topicType), status = finde(STATUS, t.topicStatus), fremd = !STATUS.some(x => x[0] === status[0]) && status[0];
    Object.assign(antwort, { rows: 1, maxLength: 2000, placeholder: 'Antworten' });
    antwort.setAttribute('aria-label', 'Antwort');
    const senden = bildknopf('senden', 'Hinzufügen', () => undefined, 'Antwort hinzufügen');
    senden.type = 'submit';
    const form = el('form', 'antworten', antwort, senden);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (antwort.value.trim()) {
        t.comments.push((await bib()).createBCFComment({ author: this.name, comment: antwort.value.trim() }));
        u.melde('anmerkungen');
      }
    });
    antwort.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    const wann = (d?: string) => (d && !Number.isNaN(Date.parse(d)) ? new Date(d).toLocaleDateString('de-DE') : ''), bild = this.bild(t);
    const zurueck = bildtaste('links', 'Alle', () => this.zeigen(undefined), 'Alle Anmerkungen'), vorher = gehe('auf', 'Vorige Anmerkung', i - 1), nachher = gehe('ab', 'Nächste Anmerkung', i + 1);
    const kopf = el('div', 'kopfzeile', zurueck, el('strong', '', `${i + 1}/${themen.length}`), vorher, nachher, el('span', 'dehnen'), bildtaste('stift', 'Ändern', () => this.schreiben([], t)), bildtaste('loeschen', 'Löschen', async () => {
      if ((await fragen('Anmerkung löschen?', [`„${t.title}“ wird gelöscht. Das lässt sich nicht zurücknehmen.`], 'Löschen')) !== null) {
        this.projekt!.topics.delete(t.guid);
        this.offen = null;
        u.melde('anmerkungen', 'sicht');
      }
    }));
    const blick = knopf('', () => t.viewpoints[0] && this.anwenden(t.viewpoints[0]), 'grossbild');
    if (bild) {
      const b = el('img');
      Object.assign(b, { src: bild, alt: '' });
      blick.append(b);
    }
    blick.append(symbol('kamera'));
    blick.setAttribute('aria-label', 'Blick noch einmal zeigen');
    blick.dataset.tipp = 'Zurück zu diesem Blick';
    const titel = el('h3', 'titelzeile', symbol(zeichen), el('span', '', t.title));
    titel.dataset.art = art;
    titel.dataset.tipp = wort;
    return [
      kopf, ...(t.viewpoints[0] ? [blick] : []), titel, ...(t.description ? [el('p', 'freitext', t.description)] : []), el('small', '', [t.creationAuthor, wann(t.creationDate)].filter(Boolean).join(', ')),
      bildreihe('Status', [...(fremd ? [status] : []), ...STATUS], status[0], w => {
        t.topicStatus = w;
        u.melde('anmerkungen');
      }),
      ...t.comments.map(c => el('div', 'antwort', el('small', '', [c.author, wann(c.date)].filter(Boolean).join(', ')), el('p', 'freitext', c.comment))), form
    ];
  }
}
