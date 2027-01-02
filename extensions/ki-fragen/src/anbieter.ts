/** Anbieter und Schlüssel der KI, ohne Oberfläche. Programmierumgebung, IFC-Modell-Umgebung und Geometrie-Labor benutzen dasselbe: einmal verbinden reicht für alle. */
const ABLAGE = 'binfbench-ki-zugang';

export interface IZugang {
  anbieter: string;
  url: string;
  schluessel: string;
  modell: string;
}

interface IAnbieter {
  name: string;
  /** In Worten, für die Frage, wer etwas bekommt */
  kurz: string;
  url: string;
  schluessel: string;
  hinweis: string;
  /** Das erste Modell, auf das ein Muster passt, wird genommen. */
  modelle: RegExp[];
}

export const ANBIETER: Record<string, IAnbieter> = {
  gwdg: {
    name: 'GWDG Chat AI (für Hochschulen)',
    kurz: 'die GWDG in Göttingen',
    url: 'https://chat-ai.academiccloud.de/v1',
    schluessel: 'https://saia.gwdg.de/keys',
    hinweis: 'Offene Modelle auf Servern der GWDG in Göttingen. Du brauchst ein Konto der Academic Cloud.',
    modelle: [/coder/, /glm/, /deepseek/, /qwen/]
  },
  mistral: {
    name: 'Mistral',
    kurz: 'Mistral in Frankreich',
    url: 'https://api.mistral.ai/v1',
    schluessel: 'https://console.mistral.ai/api-keys',
    hinweis: 'Anbieter aus Frankreich. Du brauchst ein eigenes Konto, die Nutzung kann Geld kosten.',
    modelle: [/^devstral.*latest/, /^devstral/, /^mistral-medium.*latest/, /^mistral/]
  },
  andere: {
    name: 'Anderer Anbieter',
    kurz: '',
    url: '',
    schluessel: '',
    hinweis: 'Jede Schnittstelle, die wie die von OpenAI aufgebaut ist und Aufrufe aus dem Browser erlaubt.',
    modelle: [/coder/]
  }
};

export function lesen(): IZugang | null {
  try {
    return JSON.parse(localStorage.getItem(ABLAGE) ?? 'null');
  } catch {
    return null;
  }
}
export const merken = (z: IZugang): void => localStorage.setItem(ABLAGE, JSON.stringify(z));
export const trennen = (): void => localStorage.removeItem(ABLAGE);

/** Wer die Angaben bekommt, in Worten für die Nachfrage */
export function empfaenger(z = lesen()): string {
  try {
    return (z && ANBIETER[z.anbieter]?.kurz) || (z ? new URL(z.url).hostname : 'den Anbieter deiner KI');
  } catch {
    return 'den Anbieter deiner KI';
  }
}

/** Fragt die Modelle ab, die sich zum Schreiben eignen. Das prüft zugleich, ob der Schlüssel stimmt. */
export async function modelle(z: IZugang): Promise<string[]> {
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
  return ((await antwort.json().catch(() => null))?.data ?? []).map((m: { id: string }) => m.id).filter((id: string) => !/embed|e5-|ocr|moderation|whisper|audio|voxtral/i.test(id));
}
/** Nimmt das eingetragene Modell oder sucht das passendste. */
export async function modellFinden(z: IZugang): Promise<string> {
  const liste = await modelle(z);
  if (z.modell) {
    return z.modell;
  }
  const treffer = ANBIETER[z.anbieter].modelle.map(m => liste.find(id => m.test(id))).find(id => id) ?? liste[0];
  if (!treffer) {
    throw new Error('Der Anbieter bietet mit diesem Schlüssel kein passendes Modell an.');
  }
  return treffer;
}
