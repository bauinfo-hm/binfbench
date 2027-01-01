/**
 * Ein Fotosatz: zwei Gruppen von Bildern samt Begriffen, Fallen und Texten, als eine JSON-Datei.
 * Alles Inhaltliche steht hier, das Werkzeug selbst kennt keines. Beschrieben in docs/nachschlagen.md.
 */
import { MOTIVE } from './motive.js';

export const FORMAT = 'binf-ki-bilder';
export const STATIONEN = ['malen', 'zeigen', 'lernen', 'hineinschauen', 'austricksen', 'mitnehmen'];
/** So viele Bilder braucht jede Gruppe mindestens: 8 zum Sortieren reichen für beide, der Rest zum Lernen und Prüfen. */
export const MINDESTENS = 14;
export const HOECHSTENS = 300;
export const TEXTE = {
  malen: { name: 'Überschrift beim ersten Schritt', vorgabe: 'Lass sie raten' },
  untergrund: { name: 'Knopf für ein anderes Bild', vorgabe: 'Anderes Foto' },
  leicht: { name: 'Hinweis, wenn sie nur mit acht Beispielen gelernt hat', vorgabe: 'Kommt dir das viel oder wenig vor? Probier zum Vergleich alle Fotos.' },
  warum: { name: 'Warum sie auf Fallen hereinfällt', vorgabe: '' },
  abwaegen: { name: 'Frage zum Abwägen der Fehler', vorgabe: 'Welcher der beiden Fehler wäre hier schlimmer?' },
  verantworten: { name: 'Wer das Ergebnis verantwortet', vorgabe: 'Für das Ergebnis bist du verantwortlich, nicht die KI.' }
};

const BILD = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const fehler = text => { throw new Error(text); };
const wort = (w, hoechstens) => typeof w === 'string' && w.trim() && w.length <= hoechstens;

/** Liest einen Fotosatz und sagt verständlich, was daran nicht stimmt. */
export function lesen(text) {
  let s;
  try { s = JSON.parse(text); } catch { fehler('Das ist kein Fotosatz. Die Datei ist beschädigt oder etwas anderes.'); }
  if (s?.format !== FORMAT) fehler('Das ist kein Fotosatz für „KI erleben“.');
  if (s.version !== 1) fehler('Dieser Fotosatz braucht eine neuere Fassung der BINF Bench. Lade die Seite neu.');
  if (!wort(s.titel, 80)) fehler('Dem Fotosatz fehlt ein Titel.');
  const bilder = (liste, wo) => {
    if (!Array.isArray(liste) || !liste.every(b => typeof b === 'string' && BILD.test(b))) fehler(`${wo}: Die Bilder müssen als JPEG, PNG oder WebP in der Datei stehen.`);
    return liste;
  };
  if (!Array.isArray(s.gruppen) || s.gruppen.length !== 2) fehler('Ein Fotosatz hat genau zwei Gruppen.');
  s.gruppen.forEach((g, i) => {
    if (!wort(g?.name, 30)) fehler(`Gruppe ${i + 1} braucht einen Namen mit höchstens 30 Zeichen.`);
    const n = bilder(g.bilder, `Gruppe „${g.name}“`).length;
    if (n < MINDESTENS || n > HOECHSTENS) fehler(`Gruppe „${g.name}“ hat ${n} Bilder. Nötig sind ${MINDESTENS} bis ${HOECHSTENS}.`);
  });
  if (s.gruppen[0].name.trim() === s.gruppen[1].name.trim()) fehler('Die beiden Gruppen brauchen verschiedene Namen.');
  bilder((s.untergrund ??= []), 'Untergrund');
  s.fallen ??= [];
  if (!Array.isArray(s.fallen)) fehler('„fallen“ ist eine Liste.');
  s.fallen.forEach((f, i) => {
    const wo = `Falle ${i + 1}`;
    if (f?.motiv !== undefined ? !Object.hasOwn(MOTIVE, f.motiv) : !wort(f?.name, 30)) fehler(`${wo}: Es fehlt ein Name mit höchstens 30 Zeichen oder ein bekanntes Motiv (${Object.keys(MOTIVE).join(', ')}).`);
    if (f.motiv === undefined && bilder(f.bilder, wo).length < 5) fehler(`${wo}: „${f.name}“ braucht mindestens 5 Bilder.`);
    if (![undefined, 0, 1].includes(f.richtig)) fehler(`${wo}: „richtig“ ist 0 oder 1, die Gruppe, in die das Bild gehört.`);
  });
  if (s.gruppen.some(g => g.motiv !== undefined && !Object.hasOwn(MOTIVE, g.motiv))) fehler('Das Motiv einer Gruppe ist unbekannt.');
  s.stationen ??= STATIONEN;
  if (!Array.isArray(s.stationen) || !s.stationen.length || !s.stationen.every(x => STATIONEN.includes(x))) fehler(`„stationen“ ist eine Auswahl aus ${STATIONEN.join(', ')}.`);
  s.stationen = STATIONEN.filter(x => s.stationen.includes(x));
  s.texte = Object.fromEntries(Object.entries(TEXTE).map(([k, t]) => [k, wort(s.texte?.[k], 400) ? s.texte[k] : t.vorgabe]));
  if (s.quelleLink !== undefined && !/^https:\/\//.test(s.quelleLink)) fehler('„quelleLink“ ist eine Adresse mit https.');
  return s;
}

/** Ohne Vorgaben und leere Felder, damit die Datei kurz bleibt. */
export function schreiben(s) {
  const { format, version, ...rest } = s;
  const texte = Object.fromEntries(Object.entries(s.texte ?? {}).filter(([k, t]) => t?.trim() && t !== TEXTE[k]?.vorgabe));
  const leer = w => w === undefined || w === '' || (Array.isArray(w) && !w.length) || (w?.constructor === Object && !Object.keys(w).length);
  const voll = { format: FORMAT, version: 1, ...rest, texte, stationen: s.stationen?.length === STATIONEN.length ? undefined : s.stationen };
  return `${JSON.stringify(voll, (_, w) => (leer(w) ? undefined : w), 1)}\n`;
}

/** Teilt n Bilder einer Gruppe: vorn zum Lernen, die letzten zwei Siebtel zum Prüfen. */
export const zumPruefen = n => Math.round((n * 2) / 7);
