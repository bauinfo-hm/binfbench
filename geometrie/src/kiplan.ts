/**
 * Die Sprache zwischen KI und Geometrie-Labor: ein Bauplan aus einfachen Angaben (JSON). Die KI schreibt also keinen Code, und es läuft auch keiner.
 * Aus den Angaben werden dieselben Skizzen und Körper, die man von Hand zeichnet. Deshalb lässt sich danach alles ändern.
 */
import { bogenbahn, bedingung, kreis, neuer, ordnen, zusammen, type IKoerper } from './formung.ts';
import type { V2 } from './helfer.ts';
import { rechnen } from './kern.ts';
import { bestimmen, loesen, umriss, type IElement, type ISkizze } from './skizze.ts';

export interface IRueckfrage { frage: string; antworten: string[] }
export interface IKiPlan { titel: string; erklaerung: string; vorschlaege: string[]; koerper: IKoerper[] }
type Roh = Record<string, unknown>;

const zahl = (v: unknown, sonst = 0): number => { const n = typeof v === 'string' && v.trim() ? +v.replace(',', '.') : v; return typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 2000 ? +n.toFixed(4) : sonst; };
const text = (v: unknown, lang: number): string => typeof v === 'string' ? v.trim().slice(0, lang) : '';
const liste = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const gleich = (a: V2, b: V2): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-5;

/* ---------- Angaben zu Skizzen ---------- */
class Zeichner {
  s: ISkizze = { punkte: [[0, 0]], elemente: [], bedingungen: [] };
  constructor(private stufe: number) {}
  punkt(p: V2): number { const i = this.s.punkte.findIndex(q => gleich(p, q)); return i >= 0 ? i : this.s.punkte.push(p) - 1; }
  neu(art: string, p: number[], r = 0, hilf = false): number { return this.s.elemente.push({ art, p: [p[0], p[1] ?? -1, p[2] ?? -1], r, hilf } as IElement) - 1; }
  /** Strecken und Bögen hintereinander. Ein Eintrag mit vier Zahlen ist ein Bogen durch einen Zwischenpunkt. */
  zug(roh: unknown[], zu: boolean): void {
    const l = roh.map(p => liste(p).map(v => zahl(v))).filter(p => p.length === 2 || p.length === 4);
    if (zu && l.length > 1 && l.at(-1)!.length === 2 && gleich(l[0] as V2, l.at(-1) as V2)) l.pop();
    const n = l.length;
    if (n < 2) return;
    for (let i = 1; i < (zu ? n + 1 : n); i++) {
      const a = l[i - 1].slice(0, 2) as V2, ziel = l[i % n], b = ziel.slice(0, 2) as V2;
      if (gleich(a, b)) continue;
      const A = this.punkt(a), B = this.punkt(b), c = ziel.length === 4 ? ziel.slice(2) as V2 : null, d = c ? 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])) : 0;
      if (!c || Math.abs(d) < 1e-6) { this.neu('linie', [A, B]); continue; }
      const q = [a, b, c].map(p => p[0] ** 2 + p[1] ** 2), m: V2 = [(q[0] * (b[1] - c[1]) + q[1] * (c[1] - a[1]) + q[2] * (a[1] - b[1])) / d, (q[0] * (c[0] - b[0]) + q[1] * (a[0] - c[0]) + q[2] * (b[0] - a[0])) / d];
      const M = this.punkt(m), rechts = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
      this.neu('bogen', rechts ? [M, A, B] : [M, B, A]);
    }
  }
  form(f: Roh): void {
    const x = zahl(f.x), y = zahl(f.y), b = Math.abs(zahl(f.b)), h = Math.abs(zahl(f.h)), r = Math.abs(zahl(f.r));
    if (f.form === 'kreis' && r) this.neu('kreis', [this.punkt([x, y])], r);
    else if (f.form === 'rechteck' && b && h) {
      const [l, u, re, o] = [x - b / 2, y - h / 2, x + b / 2, y + h / 2], e = Math.min(r, b / 2 - 1e-3, h / 2 - 1e-3), k = e * (1 - Math.SQRT1_2);
      if (e > 1e-4) { this.zug([[l + e, u], [re - e, u], [re, u + e, re - k, u + k], [re, o - e], [re - e, o, re - k, o - k], [l + e, o], [l, o - e, l + k, o - k], [l, u + e], [l + e, u, l + k, u + k]], false); return; }
      const nr = this.s.elemente.length;
      this.zug([[l, u], [re, u], [re, o], [l, o]], true);
      // Liegt die Mitte auf einem Punkt, der schon da ist, hält eine Hilfslinie das Rechteck mittig.
      if (!x && !y) { const d = this.neu('linie', [this.s.elemente[nr].p[0], this.s.elemente[nr + 1].p[1]], 0, true); this.s.bedingungen.push(bedingung('mitte', [0, d])); }
    } else if (f.form === 'vieleck') this.zug(liste(f.punkte).slice(0, 80), true);
    else if (f.form === 'regelvieleck' && r) {
      const n = Math.min(24, Math.max(3, Math.round(zahl(f.n, 6)))), w0 = zahl(f.drehung) * Math.PI / 180;
      this.zug(Array.from({ length: n }, (_, i) => [x + r * Math.cos(w0 + 2 * Math.PI * i / n), y + r * Math.sin(w0 + 2 * Math.PI * i / n)]), true);
    }
  }
  fertig(): ISkizze { const s = this.s, l = s.bedingungen.length ? loesen(s) : s; return bestimmen(l ?? { ...s, bedingungen: [] }, this.stufe); }
}
const profil = (v: unknown, stufe: number): ISkizze => { const z = new Zeichner(stufe); for (const f of (Array.isArray(v) ? v : [v]).slice(0, 30)) if (f && typeof f === 'object') z.form(f as Roh); return z.fertig(); };
const bahn = (v: unknown, stufe: number): ISkizze => { const z = new Zeichner(stufe), l = liste(v), zu = l.length > 2 && gleich((l[0] as number[]).slice(0, 2).map(x => zahl(x)) as V2, (l.at(-1) as number[]).slice(0, 2).map(x => zahl(x)) as V2); z.zug(zu ? l.slice(0, -1) : l, zu); return z.fertig(); };

export function ausPlan(roh: Roh, einheit: string): IKiPlan {
  const stufe = einheit === 'mm' ? 0.1 : 0.01, grund = einheit === 'mm' ? { bahn: bogenbahn(30, 30), ende: kreis(10) } : {};
  const koerper = liste(roh.koerper).filter((k): k is Roh => !!k && typeof k === 'object').map(k => neuer({
    ...grund, name: text(k.name, 40), op: text(k.op, 10) || 'plus', art: text(k.art, 12) || 'extrusion', skizze: profil(k.profil, stufe),
    ...(k.bahn ? { bahn: bahn(k.bahn, stufe) } : {}), ...(k.ende ? { ende: profil(k.ende, stufe), oberkante: 'skizze' } : {}),
    laenge: Math.abs(zahl(k.laenge, 1)) || 1, neigung: zahl(k.neigung), oben: zahl(k.oben, 100), verdrehung: zahl(k.verdrehung), winkel: zahl(k.winkel, 360) || 360,
    richtung: text(k.richtung, 10) || 'hoch', x: zahl(k.x), y: zahl(k.y), z: zahl(k.z), w: ((zahl(k.w) + 180) % 360 + 360) % 360 - 180
  }));
  if (!koerper.length) throw new Error('In der Antwort steckt kein Körper.');
  return { titel: text(roh.titel, 80) || 'Modell', erklaerung: text(roh.erklaerung, 700), vorschlaege: liste(roh.vorschlaege).map(v => text(v, 70)).filter(Boolean).slice(0, 4), koerper: ordnen(koerper) };
}
const rund = (v: number): number => +v.toFixed(3);
/** Der umgekehrte Weg: was gerade dasteht, in der Sprache der KI. Auch was von Hand geändert wurde, kennt sie damit. */
export function alsPlan(l: IKoerper[]): object[] {
  const zug = (s: ISkizze, offen = false): object[] => {
    const aus: object[] = [], e = s.elemente.filter(x => !x.hilf), P = (i: number) => s.punkte[i].map(rund);
    for (const k of e) if (k.art === 'kreis') aus.push({ form: 'kreis', r: rund(k.r), x: P(k.p[0])[0], y: P(k.p[0])[1] });
    const rest = e.filter(x => x.art !== 'kreis'), ende = (x: IElement) => x.art === 'linie' ? [x.p[0], x.p[1]] : [x.p[1], x.p[2]];
    while (rest.length) {
      const los = offen ? Math.max(0, rest.findIndex(x => ende(x).some(p => rest.filter(y => ende(y).includes(p)).length === 1))) : 0, x0 = rest[los], [a, b] = ende(x0), anfang = offen && rest.filter(y => ende(y).includes(a)).length > 1 ? b : a;
      let jetzt = anfang, n = los;
      const punkte: number[][] = [P(anfang)];
      while (n >= 0) {
        const [x] = rest.splice(n, 1), [u, v] = ende(x), ziel = u === jetzt ? v : u, q = P(ziel);
        if (x.art === 'bogen') { const m = s.punkte[x.p[0]], A = s.punkte[x.p[1]], B = s.punkte[x.p[2]], r = Math.hypot(A[0] - m[0], A[1] - m[1]), w = Math.atan2(A[1] - m[1], A[0] - m[0]); let d = Math.atan2(B[1] - m[1], B[0] - m[0]) - w; while (d <= 1e-9) d += 2 * Math.PI; q.push(rund(m[0] + r * Math.cos(w + d / 2)), rund(m[1] + r * Math.sin(w + d / 2))); }
        punkte.push(q); jetzt = ziel;
        n = rest.findIndex(y => ende(y).includes(jetzt));
      }
      // Der letzte Punkt ist wieder der erste. Nur wenn ein Bogen dorthin führt, muss er dastehen.
      if (!offen && punkte.at(-1)!.length === 2) punkte.pop(); else if (!offen) punkte[0] = punkte.pop()!;
      aus.push(offen ? punkte : { form: 'vieleck', punkte });
    }
    return aus;
  };
  return l.filter(k => k.an).map(k => ({
    name: k.name || undefined, op: k.op, art: k.art, profil: zug(k.skizze), ...(k.art === 'bahn' ? { bahn: zug(k.bahn, !umriss(k.bahn).ringKette)[0] } : {}), ...(k.art === 'loft' && k.oberkante === 'skizze' ? { ende: zug(k.ende) } : {}),
    ...(k.art === 'rotation' ? { winkel: k.winkel } : k.art === 'bahn' ? {} : { laenge: rund(k.laenge) }), ...(k.oben !== 100 ? { oben: k.oben } : {}), ...(k.verdrehung ? { verdrehung: k.verdrehung } : {}), ...(k.neigung ? { neigung: k.neigung } : {}), richtung: k.richtung, x: rund(k.x), y: rund(k.y), z: rund(k.z), ...(k.w ? { w: k.w } : {})
  }));
}

/** Holt das JSON aus der Antwort. Manche Modelle denken vorher laut oder setzen Zäune darum. */
export function antwortLesen(a: string, einheit: string): { fragen: IRueckfrage[] } | { plan: IKiPlan } {
  const t = a.replace(/<think>[\s\S]*?(<\/think>|$)/g, ''), von = t.indexOf('{'), bis = t.lastIndexOf('}');
  let roh: Roh;
  try { roh = JSON.parse(t.slice(von, bis + 1).replace(/,\s*([}\]])/g, '$1')) as Roh; if (von < 0 || !roh || typeof roh !== 'object') throw new Error(); } catch { throw new Error('Die Antwort ist kein vollständiger Bauplan.'); }
  const fragen = liste(roh.fragen).flatMap((f): IRueckfrage[] => { const q = f as Roh, frage = text(q?.frage, 160), antworten = liste(q?.antworten).map(x => text(x, 60)).filter(Boolean).slice(0, 5); return frage && antworten.length > 1 ? [{ frage, antworten }] : []; }).slice(0, 3);
  return !roh.koerper && fragen.length ? { fragen } : { plan: ausPlan(roh, einheit) };
}
/** Rechnet den Bauplan durch und nennt, was nicht stimmt, in Worten für die KI. */
export function maengel(l: IKoerper[], einStueck: boolean): string[] {
  return rechnen(() => {
    const aus: string[] = [], { k, formen: f } = zusammen(l);
    f.forEach((x, i) => {
      const name = `Körper ${i + 1}${l[i].name ? ` (${l[i].name})` : ''}`;
      if (x.fehler) { aus.push(`${name}: ${x.fehler}`); return; }
      if (!x.k || !i) return;
      const rest = zusammen([...l.slice(0, i)]).k;
      if (!rest) return;
      const schnitt = rest.intersect(x.k).volume(), v = Math.abs(x.k.volume()) || 1;
      if (l[i].op === 'minus' && schnitt < v * 1e-4) aus.push(`${name} ist ein Abzug, trifft aber kein Material.`);
    });
    if (!aus.length && (!k || k.isEmpty())) aus.push('Es bleibt kein Körper übrig.');
    if (!aus.length && einStueck && k) { const n = k.decompose().length; if (n > 1) aus.push(`Das Modell zerfällt in ${n} lose Teile. Teile, die zusammengehören, müssen sich ein Stück überlappen.`); }
    return aus;
  });
}

export const anweisung = (einheit: string, rueckfragen: boolean): string => `Du bist Konstrukteur und hilfst Studierenden des Bauingenieurwesens, aus einer Beschreibung ein 3D-Modell zu machen. Du antwortest NUR mit einem JSON-Objekt, ohne Text davor oder danach. Alle Texte darin sind deutsch, einfach und kurz.

${einheit === 'mm' ? 'Alle Längen in MILLIMETERN. Das Modell kommt aus einem üblichen 3D-Drucker (Bauraum 220 x 220 x 220, Düse 0,4): Wände mindestens 1,6 dick, große ebene Standfläche bei z = 0, möglichst kein Überhang flacher als 45 Grad, Spiel von 0,3 für alles, was hineingesteckt wird, ein einziges zusammenhängendes Stück. Brücken, Häuser und andere große Dinge baust du als Modell, das in den Bauraum passt.' : 'Alle Längen in METERN, in wirklicher Größe wie am Bau. Nimm übliche Abmessungen für Wände, Decken, Träger und Stützen.'}

Aufbau: {"titel": "…", "erklaerung": "zwei Sätze: wie es aufgebaut ist und welche Maße du angenommen hast", "vorschlaege": ["drei kurze, sinnvolle nächste Änderungen, als Auftrag formuliert"], "koerper": [ … ]}

Die Körper werden der Reihe nach verrechnet. Höchstens 30. Jeder hat:
- "name": kurz, was es ist
- "op": "plus" (dazu), "minus" (vom bisherigen abziehen) oder "schnitt" (nur das Gemeinsame behalten). Der erste ist immer "plus".
- "profil": Liste ebener Formen. Liegt eine in einer anderen, ist sie ein Loch. Formen dürfen sich nicht kreuzen.
  {"form":"rechteck","b":40,"h":20,"x":0,"y":0,"r":0} x, y ist die MITTE, r rundet die Ecken
  {"form":"kreis","r":5,"x":0,"y":0}
  {"form":"regelvieleck","n":6,"r":10,"x":0,"y":0,"drehung":0}
  {"form":"vieleck","punkte":[[0,0],[30,0],[30,10],[0,10]]} der Reihe nach außen herum, schließt sich von selbst. Ein Punkt mit vier Zahlen [x,y,mx,my] wird über einen Kreisbogen erreicht, der durch (mx,my) geht.
- "art" und was dazugehört:
  "extrusion": "laenge". Freiwillig "oben" (Größe am Ende in Prozent, 100 ist gleich), "verdrehung" in Grad.
  "rotation": "winkel" (360 ist ganz herum). Im Profil ist x der Abstand von der Drehachse (nie negativ) und y die Höhe.
  "bahn": führt das Profil an "bahn" entlang, einer Liste von Punkten wie beim Vieleck. Ist der letzte gleich dem ersten, schließt sie sich. Der Punkt (0,0) des Profils läuft auf der Bahn, x zeigt in Laufrichtung nach rechts, y steht senkrecht auf der Ebene der Bahn.
  "loft": vom "profil" zum Profil "ende" über "laenge".
- "richtung" und Lage "x", "y", "z", dazu freiwillig "w" (Drehung um die Hochachse in Grad). Die Welt: x nach rechts, y nach hinten, z nach oben. (x,y,z) ist der Ort, an dem der Punkt (0,0) des Profils liegt.
  "hoch": Profil liegt flach, Profil-x nach rechts, Profil-y nach hinten, gezogen wird nach oben. Drehachse senkrecht.
  "vorn": Profil steht aufrecht von vorn gesehen, Profil-x nach rechts, Profil-y nach OBEN, gezogen wird nach vorn, also von y bis y minus laenge.
  "seite": Profil steht aufrecht, Profil-x nach hinten, Profil-y nach OBEN, gezogen wird nach rechts, von x bis x plus laenge.

Regeln:
- Rechne jede Lage nach, bevor du antwortest. Was verbunden sein soll, überlappt sich um mindestens ${einheit === 'mm' ? '0,5' : '0,01'}.
- Abzüge ragen auf beiden Seiten ${einheit === 'mm' ? '1' : '0,1'} über das Material hinaus, sonst bleibt eine Haut stehen.
- Lieber ein gutes Profil mit Rundungen als viele Klötze. Seitenansichten wie Winkel, Haken und Halter zeichnest du als ein Vieleck und ziehst es nach vorn oder zur Seite.
- Gib jedem Teil einen Namen, den man versteht.

Beispiel, eine Platte mit Loch und Rohrstutzen: {"titel":"Platte mit Stutzen","erklaerung":"…","vorschlaege":["Mach die Platte dicker"],"koerper":[{"name":"Platte","op":"plus","art":"extrusion","profil":[{"form":"rechteck","b":60,"h":40,"r":4}],"laenge":5,"richtung":"hoch","x":0,"y":0,"z":0},{"name":"Stutzen","op":"plus","art":"extrusion","profil":[{"form":"kreis","r":12}],"laenge":20,"richtung":"hoch","x":0,"y":0,"z":4},{"name":"Bohrung","op":"minus","art":"extrusion","profil":[{"form":"kreis","r":9}],"laenge":26,"richtung":"hoch","x":0,"y":0,"z":-1}]}
${rueckfragen ? '\nFehlt dir etwas Entscheidendes, etwa das Maß eines Gegenstands, der hineinpassen soll, oder der Zweck, dann frag zuerst und antworte nur mit {"fragen":[{"frage":"Wie breit ist dein Telefon?","antworten":["bis 75 mm","bis 85 mm","Ich weiß es nicht"]}]}. Höchstens drei Fragen mit je zwei bis vier kurzen Antworten zum Anklicken. Ist die Beschreibung klar genug, baust du sofort.' : '\nStell keine Fragen. Was fehlt, nimmst du sinnvoll an und nennst es in der Erklärung.'}`;
