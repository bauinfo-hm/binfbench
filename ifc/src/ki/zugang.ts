/** Der eigene Schlüssel zur KI. Er liegt an derselben Stelle wie in der Programmierumgebung: einmal verbinden reicht für beide. */
import { el, fragen, knopf } from '../oberflaeche.ts';

const ABLAGE = 'binfbench-ki-zugang';
export interface IZugang {
  anbieter: string;
  url: string;
  schluessel: string;
  modell: string;
}
interface IAnbieter {
  name: string;
  kurz: string;
  url: string;
  schluessel: string;
  hinweis: string;
  /** Das erste Modell, auf das ein Muster passt, wird genommen. */
  modelle: RegExp[];
}
/** Gleicht der Liste in extensions/ki-fragen/src/verbindung.ts. Ändert sich dort etwas, hier nachziehen. */
const ANBIETER: Record<string, IAnbieter> = {
  gwdg: {
    name: 'GWDG Chat AI (für Hochschulen)', kurz: 'die GWDG in Göttingen', url: 'https://chat-ai.academiccloud.de/v1', schluessel: 'https://saia.gwdg.de/keys',
    hinweis: 'Offene Modelle auf Servern der GWDG in Göttingen. Du brauchst ein Konto der Academic Cloud.', modelle: [/coder/, /glm/, /deepseek/, /qwen/]
  },
  mistral: {
    name: 'Mistral', kurz: 'Mistral in Frankreich', url: 'https://api.mistral.ai/v1', schluessel: 'https://console.mistral.ai/api-keys',
    hinweis: 'Anbieter aus Frankreich. Du brauchst ein eigenes Konto, die Nutzung kann Geld kosten.', modelle: [/^devstral.*latest/, /^devstral/, /^mistral-medium.*latest/, /^mistral/]
  },
  andere: {
    name: 'Anderer Anbieter', kurz: '', url: '', schluessel: '',
    hinweis: 'Jede Schnittstelle, die wie die von OpenAI aufgebaut ist und Aufrufe aus dem Browser erlaubt.', modelle: [/coder/]
  }
};

export function zugang(): IZugang | null {
  try {
    return JSON.parse(localStorage.getItem(ABLAGE) ?? 'null');
  } catch {
    return null;
  }
}
export const trennen = (): void => localStorage.removeItem(ABLAGE);
/** Wer die Angaben bekommt, in Worten für die Nachfrage */
export function empfaenger(z = zugang()): string {
  try {
    return (z && ANBIETER[z.anbieter]?.kurz) || (z ? new URL(z.url).hostname : 'den Anbieter deiner KI');
  } catch {
    return 'den Anbieter deiner KI';
  }
}

/** Fragt die Modelle ab. Das prüft zugleich, ob der Schlüssel stimmt. */
async function modellFinden(z: IZugang): Promise<string> {
  let antwort: Response;
  try {
    antwort = await fetch(`${z.url}/models`, { headers: { Authorization: `Bearer ${z.schluessel}` } });
  } catch {
    throw new Error('Der Anbieter ist nicht erreichbar. Prüfe die Adresse und deine Internetverbindung.');
  }
  if (antwort.status === 401 || antwort.status === 403) {
    throw new Error('Der Anbieter nimmt den Schlüssel nicht an. Hast du ihn vollständig kopiert?');
  }
  if (!antwort.ok) {
    throw new Error(`Der Anbieter meldet einen Fehler (${antwort.status}). Versuch es später noch einmal.`);
  }
  if (z.modell) {
    return z.modell;
  }
  const liste: string[] = ((await antwort.json()).data ?? []).map((m: { id: string }) => m.id).filter((id: string) => !/embed|e5-|ocr|moderation|whisper|audio|voxtral/i.test(id));
  const treffer = ANBIETER[z.anbieter].modelle.map(m => liste.find(id => m.test(id))).find(id => id) ?? liste[0];
  if (!treffer) {
    throw new Error('Der Anbieter bietet mit diesem Schlüssel kein passendes Modell an.');
  }
  return treffer;
}

/** Liefert 'kopieren', wenn jemand lieber ohne Schlüssel fragt. */
export async function verbinden(): Promise<'verbunden' | 'kopieren' | 'abgebrochen'> {
  const wahl = el('select'), url = el('input'), schluessel = el('input'), modell = el('input'), fehler = el('p', 'warnung'), hilfe = el('span'), link = el('a', '', 'Schlüssel holen');
  Object.entries(ANBIETER).forEach(([id, a]) => wahl.add(new Option(a.name, id)));
  Object.assign(url, { type: 'url', placeholder: 'https://…/v1' });
  Object.assign(schluessel, { type: 'password', autocomplete: 'off', spellcheck: false });
  Object.assign(link, { target: '_blank', rel: 'noopener' });
  fehler.setAttribute('role', 'alert');
  const nurAndere = [el('label', '', 'Adresse', url), el('label', '', 'Modell (leer lassen für automatische Auswahl)', modell)];
  const zeigen = () => {
    const a = ANBIETER[wahl.value];
    hilfe.textContent = `${a.hinweis} `;
    link.href = a.schluessel;
    link.hidden = !a.schluessel;
    nurAndere.forEach(x => (x.hidden = wahl.value !== 'andere'));
  };
  wahl.addEventListener('change', zeigen);
  zeigen();
  for (;;) {
    let ohne = false;
    const ja = await fragen('KI verbinden', [
      'Damit die KI hier antworten kann, braucht sie einmal deinen persönlichen Schlüssel (API-Key). Er gilt auch in der Programmierumgebung.', fehler, el('label', '', 'Anbieter', wahl), el('p', '', hilfe, link), nurAndere[0],
      el('label', '', 'Schlüssel', schluessel), nurAndere[1],
      'Der Schlüssel bleibt in diesem Browser, bis du auf „Trennen“ klickst. Verbinde dich deshalb nicht an fremden Rechnern.',
      el('p', '', knopf('Ohne Schlüssel fragen', function () {
        ohne = true;
        schluessel.closest('dialog')!.close();
      }))
    ], 'Verbinden', schluessel);
    if (ohne || ja === null) {
      return ohne ? 'kopieren' : 'abgebrochen';
    }
    const eigen = wahl.value === 'andere', neu: IZugang = { anbieter: wahl.value, url: (eigen ? url.value.trim() : ANBIETER[wahl.value].url).replace(/\/+$/, ''), schluessel: schluessel.value.trim(), modell: eigen ? modell.value.trim() : '' };
    try {
      if (!neu.schluessel || !neu.url) {
        throw new Error('Bitte fülle alle Felder aus.');
      }
      neu.modell = await modellFinden(neu);
      localStorage.setItem(ABLAGE, JSON.stringify(neu));
      return 'verbunden';
    } catch (e) {
      fehler.textContent = (e as Error).message;
    }
  }
}
