/**
 * Die Inhaltsdatei: welche Übungen es gibt, an welchem Modell, mit welchen Schritten und Aufgaben. Alles Inhaltliche steht dort,
 * die Seite ist nur das Werkzeug dazu. Das Format beschreibt docs/nachschlagen.md.
 */
import type { IZiel, Vergleich } from './step.ts';

export const FORMAT = 'binf-ifc-verstehen';
export interface IFrage { frage: string; antworten: string[]; richtig: number; danach?: string }
export interface ISchritt {
  text: string;
  /** Diese Zeilen sind markiert, die erste ist gewählt. */
  zeilen?: number[];
  /** Bild der Beziehungen: Spalten von links nach rechts. Ohne Angabe zeigt es die Nachbarn der gewählten Zeile. */
  netz?: number[][];
  /** Diese Bauteile heranholen */
  hin?: number[];
  /** Der Schritt beginnt wieder mit dem ursprünglichen Text. */
  neu?: boolean;
  frage?: IFrage;
  /** Eine dieser Zeilen soll gefunden werden, im Text oder im Modell. */
  finde?: number[];
  ziele?: IZiel[];
  tipp?: string;
  /** Zeilen, wie sie danach aussehen können. Ein leerer Text löscht die Zeile, eine neue Nummer kommt dazu. */
  loesung?: { zeile: number; text: string }[];
  danach?: string;
}
export interface IUebung { titel: string; kurz?: string; modell: string; schritte: ISchritt[]; mitnehmen?: string; begriffe?: { wort: string; heisst: string }[] }
export interface IKapitel { titel: string; text?: string; uebungen: IUebung[] }
export interface IQuelle { name: string; /** neben der Inhaltsdatei … */ datei?: string; /** … oder gleich hier */ text?: string }
export interface ISatz { format: typeof FORMAT; version: 1; titel: string; ueberschrift?: string; text?: string; modelle: Record<string, IQuelle>; kapitel: IKapitel[] }

type Roh = Record<string, unknown>;
const fehler = (t: string): never => {
  throw new Error(t);
};
const ding = (w: unknown, wo: string): Roh => (w && typeof w === 'object' && !Array.isArray(w) ? (w as Roh) : fehler(`${wo}: Hier fehlen Angaben.`));
const liste = (w: unknown, wo: string, bis: number): unknown[] => (w === undefined ? [] : Array.isArray(w) && w.length <= bis ? w : fehler(`${wo}: Hier gehört eine Liste mit höchstens ${bis} Einträgen hin.`));
const text = (w: unknown, wo: string, bis = 900): string => (typeof w === 'string' && w.trim() && w.length <= bis ? w : fehler(`${wo}: Hier gehört ein Text mit höchstens ${bis} Zeichen hin.`));
const frei = (w: unknown, wo: string, bis = 900): string | undefined => (w === undefined || w === '' ? undefined : text(w, wo, bis));
const nummern = (w: unknown, wo: string): number[] | undefined => {
  const l = liste(w, wo, 60).map(x => (Number.isInteger(x) && (x as number) > 0 ? (x as number) : fehler(`${wo}: Hier gehören Zeilennummern ohne # hin.`)));
  return l.length ? l : undefined;
};
const VERGLEICHE: Vergleich[] = ['genau', 'mindestens', 'hoechstens', 'enthaelt', 'ohne', 'fehlt'];

function ziel(w: unknown, wo: string): IZiel {
  const z = ding(w, wo), zahl = (x: unknown) => (x === undefined ? undefined : Number.isInteger(x) ? (x as number) : fehler(`${wo}: „zeile“, „bauteil“ und „stelle“ sind ganze Zahlen.`));
  const r: IZiel = { zeile: zahl(z.zeile), attribut: frei(z.attribut, wo, 60), klasse: frei(z.klasse, wo, 60), bauteil: zahl(z.bauteil), satz: frei(z.satz, wo, 120), merkmal: frei(z.merkmal, wo, 120), stelle: zahl(z.stelle), ist: z.ist as Vergleich, wert: z.wert as IZiel['wert'] };
  if (!VERGLEICHE.includes(r.ist) || [r.zeile, r.klasse, r.bauteil].filter(x => x !== undefined).length !== 1 || (r.bauteil !== undefined && !r.satz)) {
    fehler(`${wo}: Ein Ziel nennt „zeile“, „klasse“ oder „bauteil“ mit „satz“ und dazu „ist“ (${VERGLEICHE.join(', ')}).`);
  }
  if (r.ist !== 'fehlt' && typeof r.wert !== 'number' && typeof r.wert !== 'string') {
    fehler(`${wo}: Zu „${r.ist}“ gehört „wert“.`);
  }
  return r;
}
function schritt(w: unknown, wo: string): ISchritt {
  const s = ding(w, wo), f = s.frage === undefined ? undefined : ding(s.frage, `${wo}, frage`);
  return {
    text: text(s.text, `${wo}, text`, 1500), zeilen: nummern(s.zeilen, `${wo}, zeilen`), hin: nummern(s.hin, `${wo}, hin`), neu: s.neu === true || undefined, finde: nummern(s.finde, `${wo}, finde`),
    netz: s.netz === undefined ? undefined : liste(s.netz, `${wo}, netz`, 8).map(x => nummern(x, `${wo}, netz`) ?? []),
    frage: f && (() => {
      const a = liste(f.antworten, `${wo}, antworten`, 6).map(x => text(x, `${wo}, antworten`, 200));
      if (a.length < 2 || !Number.isInteger(f.richtig) || !a[f.richtig as number]) {
        fehler(`${wo}, frage: Es braucht zwei bis sechs Antworten, und „richtig“ muss eine davon nennen (0 ist die erste).`);
      }
      return { frage: text(f.frage, `${wo}, frage`, 400), antworten: a, richtig: f.richtig as number, danach: frei(f.danach, `${wo}, danach`) };
    })(),
    ziele: s.ziele === undefined ? undefined : liste(s.ziele, `${wo}, ziele`, 8).map(z => ziel(z, `${wo}, ziele`)), tipp: frei(s.tipp, `${wo}, tipp`), danach: frei(s.danach, `${wo}, danach`),
    loesung: s.loesung === undefined ? undefined : liste(s.loesung, `${wo}, loesung`, 20).map(x => {
      const l = ding(x, `${wo}, loesung`);
      return Number.isInteger(l.zeile) && typeof l.text === 'string' && l.text.length < 5000 ? { zeile: l.zeile as number, text: l.text } : fehler(`${wo}, loesung: Hier gehören „zeile“ und „text“ hin.`);
    })
  };
}

export function lesen(quelle: string): ISatz {
  let s: Roh = {};
  try {
    s = JSON.parse(quelle) as Roh;
  } catch { /* die nächste Abfrage sagt es */ }
  if (s?.format !== FORMAT) {
    fehler('Das ist keine Datei mit Übungen für „IFC verstehen“.');
  }
  if (s.version !== 1) {
    fehler('Diese Datei braucht eine neuere Fassung der Seite. Lade sie neu.');
  }
  const modelle = Object.fromEntries(Object.entries(ding(s.modelle, 'modelle')).slice(0, 30).map(([k, w]) => {
    const m = ding(w, `Modell ${k}`), q: IQuelle = { name: text(m.name, `Modell ${k}, name`, 120), datei: frei(m.datei, `Modell ${k}, datei`, 200), text: frei(m.text, `Modell ${k}, text`, 5e6) };
    // Nur eine Datei daneben. Adressen auf anderen Servern holt die Seite nicht von selbst.
    return [k, q.text || (q.datei && /^[\w.-]+$/.test(q.datei)) ? q : fehler(`Modell ${k}: Hier fehlt „datei“ oder „text“.`)];
  }));
  const kapitel = liste(s.kapitel, 'kapitel', 20).map((k0, i): IKapitel => {
    const wk = `Kapitel ${i + 1}`, k = ding(k0, wk);
    return { titel: text(k.titel, `${wk}, titel`, 80), text: frei(k.text, `${wk}, text`), uebungen: liste(k.uebungen, `${wk}, uebungen`, 40).map((u0, j): IUebung => {
      const wo = `${wk}, Übung ${j + 1}`, u = ding(u0, wo), modell = text(u.modell, `${wo}, modell`, 60);
      if (!Object.hasOwn(modelle, modell)) {
        fehler(`${wo}: Das Modell „${modell}“ steht nicht unter „modelle“.`);
      }
      const schritte = liste(u.schritte, `${wo}, schritte`, 30).map((x, n) => schritt(x, `${wo}, Schritt ${n + 1}`));
      return {
        titel: text(u.titel, `${wo}, titel`, 80), kurz: frei(u.kurz, `${wo}, kurz`, 200), modell, schritte: schritte.length ? schritte : fehler(`${wo}: Hier fehlen Schritte.`), mitnehmen: frei(u.mitnehmen, `${wo}, mitnehmen`),
        begriffe: liste(u.begriffe, `${wo}, begriffe`, 20).map(x => {
          const b = ding(x, `${wo}, begriffe`);
          return { wort: text(b.wort, `${wo}, begriffe`, 80), heisst: text(b.heisst, `${wo}, begriffe`) };
        })
      };
    }) };
  }).filter(k => k.uebungen.length);
  if (!kapitel.length) {
    fehler('In dieser Datei steht keine Übung.');
  }
  return { format: FORMAT, version: 1, titel: text(s.titel, 'titel', 80), ueberschrift: frei(s.ueberschrift, 'ueberschrift', 120), text: frei(s.text, 'text'), modelle, kapitel };
}
/** Leeres bleibt weg, damit die Datei lesbar ist. Nur „text“ darf leer sein: In einer Lösung löscht das die Zeile. */
export const schreiben = (s: ISatz): string => JSON.stringify(s, (k, w) => ((w === '' && k !== 'text') || (Array.isArray(w) && !w.length) ? undefined : w), 2);
