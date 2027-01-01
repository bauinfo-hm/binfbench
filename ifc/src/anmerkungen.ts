/**
 * Anmerkungen am Modell im offenen Format BCF: Blick, Bauteile, Schnitt, Bild und Text. Der Reihe nach gezeigt sind sie
 * zugleich die Stationen einer Vorführung.
 */
import type { BCFProject, BCFTopic, BCFViewpoint } from '@ifc-lite/bcf';

import { ANFANGS_AUS } from './begriffe.ts';
import { bildknopf, dateiWaehlen, el, fragen, hinweis, knopf, satz, speichern, taste } from './oberflaeche.ts';
import type { Punkt } from './lesen.ts';
import type { Achse, Blick, ITeil } from './szene.ts';
import type { IStand } from './stand.ts';
import type { Umgebung } from './umgebung.ts';

const ARTEN: [string, string][] = [['Issue', 'Fehler'], ['Question', 'Frage'], ['Remark', 'Hinweis'], ['Task', 'Aufgabe']];
const STATUS: [string, string][] = [['Open', 'offen'], ['In Progress', 'in Arbeit'], ['Closed', 'erledigt']];
const wort = (liste: [string, string][], x?: string) => liste.find(([id]) => id.toLowerCase() === x?.toLowerCase())?.[1] ?? x ?? '';
const NAME = 'binf-ifc-name';
const ACHSEN: Achse[] = ['laengs', 'quer', 'hoehe'];
const WINKEL = 45;
const bib = () => import('@ifc-lite/bcf');
const xyz = (p: { x: number; y: number; z: number }): Punkt => [p.x, p.y, p.z];
const alsXyz = ([x, y, z]: number[]) => ({ x, y, z });
const laenge = (v: number[]) => Math.hypot(...v) || 1;

export class Anmerkungen {
  readonly node = el('section', 'tafel');
  private projekt: BCFProject | null = null;
  private offen: string | null = null;
  private bilder = new Map<BCFViewpoint, string>();
  private inhalt = el('div');

  constructor(private u: Umgebung) {
    this.node.append(el('h2', '', 'Anmerkungen'), this.inhalt);
    u.bei(['anmerkungen'], () => this.bauen());
    this.bauen();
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

  private async standpunkt(): Promise<BCFViewpoint> {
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
  async neu(a: { titel: string; text: string; art: string; teile?: ITeil[] }): Promise<void> {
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
    t.viewpoints.push(await this.standpunkt());
    t.header = u.modelle.map(m => ({ filename: m.name, isExternal: true, ifcProject: m.guid(m.baum.id) || undefined }));
    b.addTopicToProject(this.projekt, t);
    u.melde('anmerkungen');
  }
  private get name(): string {
    return localStorage.getItem(NAME) || 'anonym';
  }

  private async schreiben(): Promise<void> {
    const titel = el('input'), text = el('textarea'), art = el('select'), name = el('input');
    Object.assign(titel, { required: true, maxLength: 200 });
    Object.assign(text, { rows: 4, maxLength: 4000 });
    Object.assign(name, { maxLength: 80, value: localStorage.getItem(NAME) ?? '', placeholder: 'bleibt sonst leer' });
    art.append(...ARTEN.map(([id, w]) => new Option(w, id)));
    const n = this.u.auswahl.length;
    if ((await fragen('Neue Anmerkung', [`Gespeichert werden der Blick, wie er jetzt ist, ein Bild und ${n ? (n === 1 ? 'das gewählte Bauteil' : `die ${n} gewählten Bauteile`) : 'kein Bauteil, denn es ist keines gewählt'}.`,
      el('label', '', 'Titel', titel), el('label', '', 'Was fällt dir auf?', text), el('label', '', 'Art', art), el('label', '', 'Dein Name (freiwillig)', name)], 'Anlegen', titel)) === null) {
      return;
    }
    name.value.trim() ? localStorage.setItem(NAME, name.value.trim()) : localStorage.removeItem(NAME);
    await this.neu({ titel: titel.value.trim() || 'Ohne Titel', text: text.value.trim(), art: art.value });
    this.offen = this.themen[this.themen.length - 1].guid;
    this.u.melde('anmerkungen', 'sicht');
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
    const fokus = this.inhalt.contains(document.activeElement) && (document.activeElement as HTMLElement).dataset.merk;
    this.inhalt.replaceChildren(...(t ? this.eine(t, themen) : this.alle(themen)));
    if (fokus) {
      this.inhalt.querySelector<HTMLElement>(`[data-merk="${fokus}"]`)?.focus();
    }
  }

  private alle(themen: BCFTopic[]): HTMLElement[] {
    const laden = taste('einlesen', 'BCF-Datei laden', async () => {
      for (const d of await dateiWaehlen('.bcf,.bcfzip,.zip', true)) {
        await this.laden(d, d.name);
      }
    }, 'Anmerkungen aus einem anderen Programm oder von jemand anderem');
    const neu = taste('plus', 'Neue Anmerkung', () => this.schreiben(), 'Stell zuerst den Blick ein und wähle das Bauteil, um das es geht.', 'haupt');
    if (!themen.length) {
      return [satz('Halte fest, was dir am Modell auffällt: Blick, Bauteil und ein kurzer Text. Andere öffnen die Anmerkung und sehen genau dieselbe Stelle.'), neu, laden,
        el('small', '', 'Gespeichert wird im offenen Format BCF, das auch Revit, Archicad, Solibri und BIMcollab lesen.')];
    }
    return [el('div', 'leiste', neu), ...themen.map((t, i) => {
      const k = knopf('', () => this.zeigen(t), 'anmerkung');
      const bild = this.bild(t);
      if (bild) {
        const b = el('img');
        Object.assign(b, { src: bild, alt: '', loading: 'lazy' });
        k.append(b);
      }
      k.append(el('span', 'name', el('strong', '', `${i + 1}. ${t.title}`), el('small', '', [wort(ARTEN, t.topicType), wort(STATUS, t.topicStatus), t.comments.length ? `${t.comments.length} ${t.comments.length === 1 ? 'Antwort' : 'Antworten'}` : ''].filter(Boolean).join(', '))));
      return k;
    }), el('div', 'leiste', taste('sichern', 'Als BCF speichern', async () => {
      const b = await this.packen();
      if (b) {
        speichern('Anmerkungen.bcfzip', b);
      }
    }, 'Zum Weitergeben oder Abgeben. Gespeichert wird sonst nur in diesem Browser.'), laden)];
  }

  private eine(t: BCFTopic, themen: BCFTopic[]): HTMLElement[] {
    const i = themen.indexOf(t), { u } = this;
    const gehe = (zeichen: string, name: string, n: number) => {
      const k = bildknopf(zeichen, name, () => this.zeigen(themen[n]));
      k.disabled = !themen[n];
      k.dataset.merk = name;
      return k;
    };
    const status = el('select'), antwort = el('textarea');
    status.append(...(STATUS.some(([id]) => id === t.topicStatus) ? STATUS : [[t.topicStatus ?? '', t.topicStatus ?? 'ohne Status'] as [string, string], ...STATUS]).map(([id, w]) => new Option(w, id)));
    status.value = t.topicStatus ?? '';
    status.addEventListener('change', () => {
      t.topicStatus = status.value;
      u.melde('anmerkungen');
    });
    Object.assign(antwort, { rows: 2, maxLength: 2000, placeholder: 'Antwort schreiben' });
    antwort.setAttribute('aria-label', 'Antwort');
    const form = el('form', '', antwort, el('button', '', 'Hinzufügen'));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (antwort.value.trim()) {
        t.comments.push((await bib()).createBCFComment({ author: this.name, comment: antwort.value.trim() }));
        u.melde('anmerkungen');
      }
    });
    const wann = (d?: string) => (d && !Number.isNaN(Date.parse(d)) ? new Date(d).toLocaleDateString('de-DE') : '');
    const vorher = gehe('links', 'Vorige Anmerkung', i - 1), nachher = gehe('weiter', 'Nächste Anmerkung', i + 1);
    return [
      el('div', 'leiste', taste('ablauf', 'Alle', () => this.zeigen(undefined)), el('span', 'name', `${i + 1} von ${themen.length}`), vorher, nachher),
      el('h3', '', t.title), ...(t.description ? [el('p', 'freitext', t.description)] : []),
      el('small', '', [wort(ARTEN, t.topicType), t.creationAuthor, wann(t.creationDate)].filter(Boolean).join(', ')),
      taste('kamera', 'Blick noch einmal zeigen', () => t.viewpoints[0] && this.anwenden(t.viewpoints[0]), 'Zurück zur Stelle, um die es geht'),
      el('label', '', 'Status', status),
      ...t.comments.map(c => el('div', 'antwort', el('small', '', [c.author, wann(c.date)].filter(Boolean).join(', ')), el('p', 'freitext', c.comment))), form,
      taste('loeschen', 'Löschen', async () => {
        if ((await fragen('Anmerkung löschen?', [`„${t.title}“ wird gelöscht. Das lässt sich nicht zurücknehmen.`], 'Löschen')) !== null) {
          this.projekt!.topics.delete(t.guid);
          this.offen = null;
          u.melde('anmerkungen', 'sicht');
        }
      })
    ];
  }
}
