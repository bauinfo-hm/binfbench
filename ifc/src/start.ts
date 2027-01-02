/** Die erste Seite: ein Modell öffnen, das Beispielhaus nehmen, über einen Link laden oder an einer Live-Runde teilnehmen */
import { gemerkt, type IArbeit, vergessen } from './ablage.ts';
import { groesse } from './begriffe.ts';
import { el, fragen, knopf, satz, taste } from './oberflaeche.ts';

interface IWege {
  datei(): void;
  beispiel(): void;
  link(adresse: string): void;
  live(): void;
  weiter(a: IArbeit): void;
}

/** Aus der Ansicht einer Datei auf GitHub wird die Datei selbst. */
export function adresse(text: string): string | null {
  try {
    const u = new URL(text.trim());
    if (u.protocol !== 'https:') {
      return null;
    }
    const m = u.hostname === 'github.com' && u.pathname.match(/^\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)$/);
    return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}` : u.href;
  } catch {
    return null;
  }
}
export const dateiname = (adr: string): string => {
  try {
    return decodeURIComponent(new URL(adr).pathname.split('/').pop() || 'Modell.ifc').slice(0, 120);
  } catch {
    return 'Modell.ifc';
  }
};

export async function linkFragen(): Promise<string | null> {
  const feld = el('input');
  Object.assign(feld, { type: 'url', required: true, placeholder: 'https://…/modell.ifc' });
  feld.setAttribute('aria-label', 'Adresse des Modells');
  feld.addEventListener('input', () => feld.setCustomValidity(''));
  return fragen('Modell über einen Link öffnen', ['Die Adresse muss direkt zu einer IFC-Datei führen, zum Beispiel in einem GitHub-Repo. Dein Browser lädt sie dort herunter.', feld], 'Öffnen', feld);
}

/** Der Lernbereich ist eine eigene Seite. Ein neuer Tab, damit hier alles bleibt, wie es ist. */
export function lernen(wort: string): HTMLAnchorElement {
  const a = el('a', '', wort);
  Object.assign(a, { href: '?verstehen', target: '_blank' });
  return a;
}

export function startseite(w: IWege): HTMLElement {
  const weiter = el('div', 'weiter');
  const node = el('section', 'start',
    el('h2', '', 'Sieh in ein Gebäude hinein'),
    satz('Öffne ein IFC-Modell, sieh dir an, woraus es besteht, und prüfe es. Du brauchst kein Programm und keine Anmeldung.', 'einleitung'),
    weiter,
    el('div', 'wege',
      taste('dateien', 'IFC-Datei öffnen', w.datei, '', 'haupt'), taste('haus', 'Beispielhaus ansehen', w.beispiel), taste('live', 'An einer Live-Runde teilnehmen', w.live), taste('link', 'Über einen Link öffnen', async () => {
        const a = await linkFragen();
        if (a) {
          w.link(a);
        }
      })),
    el('p', 'lernen', lernen('IFC verstehen'), ': Übungen zum Aufbau der Datei, zu Merkmalen, Beziehungen und Formen, mit Modell und Text nebeneinander'),
    satz('Du kannst Dateien auch ins Fenster ziehen, mehrere auf einmal. Es gehen .ifc und .ifczip in IFC2x3, IFC4 und IFC4.3. Alles bleibt auf deinem Gerät.'),
    el('details', '', el('summary', '', 'Was ist eine IFC-Datei?'), satz('IFC ist ein offenes Dateiformat für Bauwerksmodelle. Darin steht nicht nur, wie eine Wand aussieht, sondern auch, dass sie eine Wand ist, in welchem Geschoss sie steht, woraus sie besteht und ob sie trägt. Programme wie Revit, Archicad, Allplan oder Tekla können IFC-Dateien schreiben und lesen.'),
      satz('**IDS** beschreibt, welche Angaben ein Modell haben muss. Damit prüfst du ein Modell automatisch. **BCF** ist das Format für Anmerkungen: Blick ins Modell, Bauteil und Text dazu.')));
  void gemerkt().then(a => {
    if (a?.modelle.length) {
      const summe = a.modelle.reduce((n, m) => n + m.daten.size, 0);
      weiter.append(el('p', '', el('strong', '', 'Zuletzt geöffnet: '), a.modelle.map(m => m.name).join(', '), el('small', '', ` ${groesse(summe)}, ${new Date(a.zeit).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}`)),
        el('div', 'leiste', taste('ausfuehren', 'Weiterarbeiten', () => w.weiter(a), '', 'haupt'), knopf('Vergessen', async () => {
          await vergessen();
          weiter.replaceChildren();
        }, '', 'Löscht die Kopie in diesem Browser. Auf gemeinsam genutzten Rechnern sinnvoll.')));
    }
  });
  return node;
}
