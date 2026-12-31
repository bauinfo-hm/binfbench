import type { Contents } from '@jupyterlab/services';

import { auflisten, Bytes, lesen, mitZusatz, schreiben } from './dateien';

/** Merkt sich je Ordner, woher die Dateien kommen und wie sie beim Laden aussahen. */
export const MERKDATEI = '.binf-git.json';
const HOECHSTENS = 25 * 1024 * 1024;

interface IMerk {
  url: string;
  geprueft: number;
  /** Pfad im Repo: [Kennung im Repo, Prüfsumme der übernommenen Fassung, Prüfsumme der zuletzt geladenen Fassung] */
  dateien: Record<string, [string, string, string]>;
}
interface IQuelle {
  url: string;
  name: string;
  liste(melden: Melden): Promise<{ pfad: string; kennung: string; groesse: number }[]>;
  adresse(pfad: string): string;
}
type Melden = (text: string) => void;

const teileKodieren = (pfad: string) => pfad.split('/').map(encodeURIComponent).join('/');

async function json(url: string): Promise<any> {
  let antwort: Response;
  try {
    antwort = await fetch(url, { cache: 'no-cache' });
  } catch {
    throw new Error(`${new URL(url).host} ist nicht erreichbar. Besteht eine Internetverbindung?`);
  }
  if (!antwort.ok) {
    throw Object.assign(new Error(`${new URL(url).host} antwortet mit Fehler ${antwort.status}.`), { status: antwort.status });
  }
  return antwort.json();
}

export function quelle(eingabe: string): IQuelle {
  let text = eingabe.trim();
  const ssh = text.match(/^git@([^:]+):(.+)$/);
  text = ssh ? `https://${ssh[1]}/${ssh[2]}` : text;
  text = /^https?:\/\//.test(text) ? text : /^[\w.-]+\/[\w.-]+$/.test(text) ? `https://github.com/${text}` : `https://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`„${eingabe}“ ist keine gültige Adresse. Beispiel: https://github.com/name/repo`);
  }
  let teile = url.pathname.split('/').filter(Boolean);
  if (url.hostname === 'github.com' || url.hostname === 'www.github.com') {
    teile = teile.slice(0, 2);
  } else if (teile.includes('-')) {
    teile = teile.slice(0, teile.indexOf('-'));
  }
  if (teile.length < 2) {
    throw new Error(`In „${eingabe}“ fehlt der Name des Repos. Beispiel: https://github.com/name/repo`);
  }
  teile[teile.length - 1] = teile[teile.length - 1].replace(/\.git$/, '');
  const name = teile[teile.length - 1];
  const pfadname = teile.join('/');
  if (/(^|\.)github\.com$/.test(url.hostname)) {
    return {
      url: `https://github.com/${pfadname}`,
      name,
      adresse: pfad => `https://raw.githubusercontent.com/${pfadname}/HEAD/${teileKodieren(pfad)}`,
      liste: async melden => {
        try {
          const baum = await json(`https://api.github.com/repos/${pfadname}/git/trees/HEAD?recursive=1`);
          return baum.tree
            .filter((e: any) => e.type === 'blob')
            .map((e: any) => ({ pfad: e.path, kennung: e.sha, groesse: e.size }));
        } catch (fehler) {
          const status = (fehler as any).status;
          if (status === 404) {
            throw new Error(`Das Repo ${pfadname} gibt es nicht, oder es ist privat. Hier gehen nur öffentliche Repos.`);
          }
          if (status !== 403 && status !== 429) {
            throw fehler;
          }
          // GitHub erlaubt je Internetanschluss nur 60 Anfragen pro Stunde. Im EDV-Labor reicht das nicht.
          const basis = `https://data.jsdelivr.com/v1/packages/gh/${pfadname}`;
          melden('GitHub nimmt gerade keine Anfragen mehr an. Die Dateiliste kommt von jsDelivr und kann einige Stunden alt sein.');
          const inhalt = await json(`${basis}@HEAD?structure=flat`);
          return inhalt.files.map((e: any) => ({ pfad: e.name.slice(1), kennung: e.hash, groesse: e.size }));
        }
      }
    };
  }
  const api = `${url.origin}/api/v4/projects/${encodeURIComponent(pfadname)}/repository`;
  return {
    url: `${url.origin}/${pfadname}`,
    name,
    adresse: pfad => `${api}/files/${encodeURIComponent(pfad)}/raw?ref=HEAD`,
    liste: async () => {
      const alle: { pfad: string; kennung: string; groesse: number }[] = [];
      for (let seite = 1; ; seite++) {
        const teil: any[] = await json(`${api}/tree?recursive=true&per_page=100&page=${seite}`).catch(fehler => {
          throw fehler.status === 404
            ? new Error(`Das Repo ${pfadname} gibt es auf ${url.host} nicht, oder es ist nicht öffentlich.`)
            : fehler;
        });
        alle.push(...teil.filter(e => e.type === 'blob').map(e => ({ pfad: e.path, kennung: e.id, groesse: 0 })));
        if (teil.length < 100) {
          return alle;
        }
      }
    }
  };
}

/** Bei Notebooks zählen nur die Zellen. Ausgaben und Metadaten ändern sich schon beim Öffnen und Ausführen. */
async function pruefsumme(daten: Bytes, pfad: string): Promise<string> {
  if (pfad.endsWith('.ipynb')) {
    try {
      const { cells } = JSON.parse(new TextDecoder().decode(daten));
      const zellen = cells.map((z: any) => [z.cell_type, [z.source].flat().join('')]);
      daten = new TextEncoder().encode(JSON.stringify(zellen));
    } catch {
      // Beschädigtes Notebook als Ganzes vergleichen
    }
  }
  const summe = new Uint8Array(await crypto.subtle.digest('SHA-256', daten));
  return [...summe.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const zusammen = (...teile: string[]) => teile.filter(Boolean).join('/');

async function merkLesen(contents: Contents.IManager, ordner: string): Promise<IMerk | null> {
  try {
    return JSON.parse(new TextDecoder().decode(await lesen(contents, zusammen(ordner, MERKDATEI))));
  } catch {
    return null;
  }
}

/** Der nächste Ordner nach oben, der aus einem Repo stammt. */
export async function repoOrdner(contents: Contents.IManager, pfad: string): Promise<{ ordner: string; merk: IMerk } | null> {
  const teile = pfad.split('/').filter(Boolean);
  for (let n = teile.length; n > 0; n--) {
    const ordner = teile.slice(0, n).join('/');
    const merk = await merkLesen(contents, ordner);
    if (merk) {
      return { ordner, merk };
    }
  }
  return null;
}

async function holen(q: IQuelle, pfad: string): Promise<Bytes> {
  for (let versuch = 0; ; versuch++) {
    try {
      const antwort = await fetch(q.adresse(pfad), { cache: 'no-cache' });
      if (antwort.ok) {
        return new Uint8Array(await antwort.arrayBuffer());
      }
      throw new Error(`Fehler ${antwort.status}`);
    } catch (fehler) {
      if (versuch >= 2) {
        throw fehler;
      }
      await new Promise(r => setTimeout(r, 500 * (versuch + 1)));
    }
  }
}

/** Lädt ein Repo oder bringt es auf den neuen Stand. Eigene Änderungen bleiben immer erhalten. */
async function abgleichen(contents: Contents.IManager, q: IQuelle, ordner: string, merk: IMerk, melden: Melden) {
  const fern = await q.liste(melden);
  const vorhanden = new Set((await auflisten(contents, ordner).catch(() => [])).map(e => e.pfad));
  const ergebnis = { neu: 0, behalten: [] as string[], fehler: [] as string[], gross: [] as string[] };
  const arbeit = fern.filter(({ pfad, kennung, groesse }) => {
    if (/(^|\/)\./.test(pfad)) {
      return false; // versteckte Dateien wie .gitignore braucht hier niemand
    }
    if (groesse > HOECHSTENS) {
      ergebnis.gross.push(pfad);
      return false;
    }
    return !(merk.dateien[pfad]?.[0] === kennung && vorhanden.has(zusammen(ordner, pfad)));
  });
  let fertig = 0;
  // Herunterladen darf gleichzeitig laufen, geschrieben wird nacheinander.
  let schlange: Promise<unknown> = Promise.resolve();
  const eine = async ({ pfad, kennung }: (typeof fern)[number]) => {
    let daten: Bytes;
    try {
      daten = await holen(q, pfad);
    } catch {
      ergebnis.fehler.push(pfad);
      return;
    }
    await (schlange = schlange.then(async () => {
      const ziel = zusammen(ordner, pfad);
      const fernSumme = await pruefsumme(daten, pfad);
      let wohin = ziel;
      if (vorhanden.has(ziel) && merk.dateien[pfad]?.[2] === fernSumme) {
        merk.dateien[pfad][0] = kennung; // im Repo hat sich nichts geändert
        return;
      }
      if (vorhanden.has(ziel)) {
        const jetzt = await pruefsumme(await lesen(contents, ziel), pfad);
        if (jetzt !== merk.dateien[pfad]?.[1]) {
          wohin = mitZusatz(ziel, 'neu');
          ergebnis.behalten.push(pfad);
        }
      }
      try {
        await schreiben(contents, wohin, daten);
      } catch (fehler) {
        console.error(fehler);
        ergebnis.fehler.push(pfad);
        return;
      }
      merk.dateien[pfad] = [kennung, wohin === ziel ? await pruefsumme(await lesen(contents, ziel), pfad) : merk.dateien[pfad]?.[1] ?? '', fernSumme];
      ergebnis.neu++;
      if (++fertig % 25 === 0) {
        melden(`${fertig} von ${arbeit.length} Dateien …`);
      }
    }));
  };
  const offen = [...arbeit];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let d = offen.shift(); d; d = offen.shift()) {
      await eine(d);
    }
  }));
  merk.geprueft = Date.now();
  await schreiben(contents, zusammen(ordner, MERKDATEI), new TextEncoder().encode(JSON.stringify(merk)));
  for (const pfad of ergebnis.behalten) {
    melden(`Deine Änderungen in ${pfad} bleiben. Die neue Fassung liegt daneben als ${mitZusatz(pfad, 'neu').split('/').pop()}.`);
  }
  if (ergebnis.gross.length) {
    melden(`Nicht geladen, weil größer als 25 MB: ${ergebnis.gross.join(', ')}`);
  }
  if (ergebnis.fehler.length) {
    melden(`Nicht geladen: ${ergebnis.fehler.join(', ')}. Mit „git pull“ versuchst du es noch einmal.`);
  }
  return ergebnis;
}

export async function clone(contents: Contents.IManager, url: string, ziel: string, melden: Melden): Promise<string> {
  const q = quelle(url);
  const ordner = ziel || q.name;
  const merk = await merkLesen(contents, ordner);
  if (merk?.url === q.url) {
    melden(`„${ordner}“ ist schon da und wird aktualisiert.`);
    await pull(contents, ordner, melden);
    return ordner;
  }
  const gibtEs = await contents.get(ordner, { content: true }).catch(() => null);
  if (gibtEs && (gibtEs.type !== 'directory' || gibtEs.content.length)) {
    throw new Error(`„${ordner}“ gibt es schon. Gib einen anderen Namen an: git clone ${url} anderer_name`);
  }
  melden(`Lade ${q.url} in den Ordner „${ordner}“ …`);
  const { neu } = await abgleichen(contents, q, ordner, { url: q.url, geprueft: 0, dateien: {} }, melden);
  melden(`Fertig, ${neu} Dateien geladen.`);
  return ordner;
}

export async function pull(contents: Contents.IManager, pfad: string, melden: Melden): Promise<void> {
  const repo = await repoOrdner(contents, pfad);
  if (!repo) {
    throw new Error('Dieser Ordner stammt aus keinem Repo. Wechsle zuerst hinein, zum Beispiel mit: cd mein_repo');
  }
  const { neu, fehler } = await abgleichen(contents, quelle(repo.merk.url), repo.ordner, repo.merk, melden);
  melden(neu || fehler.length ? `${neu} ${neu === 1 ? 'Datei' : 'Dateien'} aktualisiert.` : 'Alles ist auf dem neuesten Stand.');
}

export async function status(contents: Contents.IManager, pfad: string, melden: Melden): Promise<void> {
  const repo = await repoOrdner(contents, pfad);
  if (!repo) {
    throw new Error('Dieser Ordner stammt aus keinem Repo.');
  }
  melden(`${repo.ordner} kommt von ${repo.merk.url}`);
  const zeilen: string[] = [];
  const da = new Set<string>();
  for (const { pfad: datei } of await auflisten(contents, repo.ordner)) {
    const rel = datei.slice(repo.ordner.length + 1);
    da.add(rel);
    const alt = repo.merk.dateien[rel];
    if (rel === MERKDATEI) {
      continue;
    }
    if (!alt) {
      zeilen.push(`  neu:       ${rel}`);
    } else if (alt[1] !== (await pruefsumme(await lesen(contents, datei), rel))) {
      zeilen.push(`  geändert:  ${rel}`);
    }
  }
  melden(zeilen.length ? zeilen.join('\n') : 'Du hast nichts geändert.');
}

/** Unveränderte Datei aus einem Repo? Dann muss sie nicht in die Sicherung. */
export async function unveraendert(contents: Contents.IManager, pfad: string, daten: Bytes): Promise<boolean> {
  const repo = await repoOrdner(contents, pfad.split('/').slice(0, -1).join('/'));
  const alt = repo?.merk.dateien[pfad.slice(repo.ordner.length + 1)];
  return !!alt && alt[1] === (await pruefsumme(daten, pfad));
}

export async function originalAusRepo(contents: Contents.IManager, pfad: string): Promise<Bytes | null> {
  const repo = await repoOrdner(contents, pfad.split('/').slice(0, -1).join('/'));
  const rel = repo ? pfad.slice(repo.ordner.length + 1) : '';
  return repo?.merk.dateien[rel] ? holen(quelle(repo.merk.url), rel) : null;
}

/** Holt eine einzelne Datei nach, die in einer veralteten Dateiliste noch fehlt. */
export async function nachholen(contents: Contents.IManager, ordner: string, pfad: string): Promise<void> {
  const merk = await merkLesen(contents, ordner);
  const ziel = zusammen(ordner, pfad);
  if (merk && !(await contents.get(ziel, { content: false }).catch(() => null))) {
    const daten = await holen(quelle(merk.url), pfad).catch(() => {
      throw new Error(`Die Datei „${pfad}“ gibt es in ${merk.url} nicht. Stimmt der Link?`);
    });
    await schreiben(contents, ziel, daten);
    merk.dateien[pfad] = ['', await pruefsumme(daten, pfad), await pruefsumme(daten, pfad)];
    await schreiben(contents, zusammen(ordner, MERKDATEI), new TextEncoder().encode(JSON.stringify(merk)));
  }
}

/** Für Moodle-Links: laden oder höchstens alle zehn Minuten nach Neuem sehen. */
export async function bereitstellen(contents: Contents.IManager, url: string, melden: Melden): Promise<string> {
  const q = quelle(url);
  const merk = await merkLesen(contents, q.name);
  if (merk?.url !== q.url) {
    return clone(contents, url, merk ? `${q.name}_${q.url.split('/').slice(-2)[0]}` : '', melden);
  }
  if (Date.now() - merk.geprueft > 10 * 60_000) {
    await pull(contents, q.name, melden).catch(fehler => melden(`Nicht aktualisiert: ${fehler.message}`));
  }
  return q.name;
}
