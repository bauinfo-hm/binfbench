import type { Contents } from '@jupyterlab/services';

import { abrufen, anmeldbar, angemeldet, AnmeldungNoetig } from './gitlab';
import { auflisten, Bytes, lesen, mitZusatz, schreiben, zeitstempel } from './dateien';
import { inhalt, NichtErreichbar } from './netz';
import { LinkNoetig, paketHolen, paketZu } from './paket';

/** Merkt sich je Ordner, woher die Dateien kommen und wie sie beim Laden aussahen. */
export const MERKDATEI = '.binf-git.json';
const HOECHSTENS = 50 * 1024 * 1024;
/** Größere Dateien kommen nach allen anderen, damit man früher anfangen kann. */
const SPAETER = 5 * 1024 * 1024;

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
  /** Material, das schon da ist, zum Beispiel aus einem ZIP */
  daten?(pfad: string): Bytes | Promise<Bytes>;
}
type Melden = (text: string) => void;

const teileKodieren = (pfad: string) => pfad.split('/').map(encodeURIComponent).join('/');

async function json(url: string): Promise<any> {
  const antwort = await abrufen(url);
  if (!antwort.ok) {
    throw Object.assign(new Error(`${new URL(url).host} antwortet mit Fehler ${antwort.status}.`), { status: antwort.status });
  }
  return JSON.parse(new TextDecoder().decode(await inhalt(antwort)));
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
  const github = /(^|\.)github\.com$/.test(url.hostname);
  const adresse = `${github ? 'https://github.com' : url.origin}/${pfadname}`;
  const paket = paketZu(adresse);
  if (paket) {
    return {
      url: adresse,
      name,
      adresse: () => adresse,
      liste: async () => {
        const { kennung, liste } = await paketHolen(paket.id, paket.name, true);
        return liste.map(e => ({ ...e, kennung }));
      },
      daten: async pfad => (await paketHolen(paket.id, paket.name)).daten(pfad)
    };
  }
  if (github) {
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
          const stand = await json(`${basis}@HEAD?structure=flat`);
          return stand.files.map((e: any) => ({ pfad: e.name.slice(1), kennung: e.hash, groesse: e.size }));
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
          if (fehler.status !== 404 && fehler.status !== 401) {
            throw fehler;
          }
          if (anmeldbar(url.host) && !angemeldet(url.host)) {
            throw new AnmeldungNoetig(url.host);
          }
          throw new Error(
            angemeldet(url.host)
              ? `Dein Konto auf ${url.host} darf das Repo ${pfadname} nicht sehen, oder es gibt es nicht. Frag im Kurs nach.`
              : `Das Repo ${pfadname} gibt es auf ${url.host} nicht, oder es ist nicht öffentlich.`
          );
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

export async function merkLesen(contents: Contents.IManager, ordner: string): Promise<IMerk | null> {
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

class ZuGross extends Error {}

async function holen(q: IQuelle, pfad: string, grenze = Infinity): Promise<Bytes> {
  if (q.daten) {
    const daten = await q.daten(pfad);
    if (daten.length > grenze) {
      throw new ZuGross();
    }
    return daten;
  }
  for (let versuch = 0; ; versuch++) {
    try {
      const antwort = await abrufen(q.adresse(pfad));
      if (antwort.ok) {
        // GitLab nennt die Größe erst hier.
        if (Number(antwort.headers.get('Content-Length')) > grenze) {
          void antwort.body?.cancel();
          throw new ZuGross();
        }
        return await inhalt(antwort);
      }
      throw new Error(`Fehler ${antwort.status}`);
    } catch (fehler) {
      if (versuch >= (fehler instanceof NichtErreichbar ? 1 : 2) || fehler instanceof ZuGross) {
        throw fehler;
      }
      await new Promise(r => setTimeout(r, 500 * (versuch + 1)));
    }
  }
}

/** Lädt ein Repo oder bringt es auf den neuen Stand. Eigene Änderungen bleiben immer erhalten. */
async function abgleichen(
  contents: Contents.IManager, q: IQuelle, ordner: string, merk: IMerk, melden: Melden, grossesSpaeter?: (rest: Promise<void>) => void
) {
  const fern = await q.liste(melden);
  const vorhanden = new Set((await auflisten(contents, ordner).catch(() => [])).map(e => e.pfad));
  const ergebnis = { neu: 0, behalten: [] as string[], fehler: [] as string[], gross: [] as string[], geschrieben: [] as string[] };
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
  const namen = new Map<string, string>();
  // Herunterladen darf gleichzeitig laufen, geschrieben wird nacheinander.
  let schlange: Promise<unknown> = Promise.resolve();
  const spaeter: typeof fern = [];
  let weg: NichtErreichbar | null = null;
  const eine = async (datei: (typeof fern)[number], grenze: number) => {
    const { pfad, kennung } = datei;
    let daten: Bytes;
    try {
      if (weg) {
        throw weg; // nicht bei jeder Datei von Neuem auf den Server warten
      }
      daten = await holen(q, pfad, grenze);
    } catch (fehler) {
      weg = fehler instanceof NichtErreichbar ? fehler : weg;
      if (fehler instanceof ZuGross) {
        if (grenze < HOECHSTENS) {
          spaeter.push(datei);
        } else {
          ergebnis.gross.push(pfad);
        }
        return;
      }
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
        if (jetzt === fernSumme) {
          merk.dateien[pfad] = [kennung, jetzt, fernSumme]; // liegt schon genau so da
          return;
        }
        if (jetzt !== merk.dateien[pfad]?.[1]) {
          wohin = mitZusatz(ziel, 'neu');
          const daneben = vorhanden.has(wohin) ? await pruefsumme(await lesen(contents, wohin), pfad) : null;
          if (daneben === fernSumme) {
            merk.dateien[pfad] = [kennung, merk.dateien[pfad]?.[1] ?? '', fernSumme];
            return;
          }
          if (daneben !== null && daneben !== merk.dateien[pfad]?.[2]) {
            wohin = mitZusatz(ziel, zeitstempel()); // auch an der letzten neuen Fassung wurde schon gearbeitet
          }
          namen.set(pfad, wohin.split('/').pop()!);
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
      ergebnis.geschrieben.push(wohin);
      if (++fertig % 10 === 0) {
        melden(`${fertig} von ${arbeit.length} Dateien …`);
      }
    }));
  };
  const alle = async (dateien: typeof fern, grenze: number, gleichzeitig: number) => {
    const offen = [...dateien];
    await Promise.all(Array.from({ length: gleichzeitig }, async () => {
      for (let d = offen.shift(); d; d = offen.shift()) {
        await eine(d, grenze);
      }
    }));
  };
  const merken = (geprueft: number) =>
    schreiben(contents, zusammen(ordner, MERKDATEI), new TextEncoder().encode(JSON.stringify({ ...merk, geprueft })));
  const berichten = () => {
    for (const pfad of ergebnis.behalten) {
      melden(`Deine Änderungen in ${pfad} bleiben. Die neue Fassung liegt daneben als ${namen.get(pfad)}.`);
    }
    if (ergebnis.gross.length) {
      melden(`Nicht geladen, weil größer als 50 MB: ${ergebnis.gross.join(', ')}`);
    }
    if (ergebnis.fehler.length) {
      const viele = ergebnis.fehler.length > 5 ? ` und ${ergebnis.fehler.length - 5} weitere` : '';
      melden(`Nicht geladen: ${ergebnis.fehler.slice(0, 5).join(', ')}${viele}. ${weg?.message ?? 'Öffne den Kurs später noch einmal, dann kommt der Rest.'}`);
    }
  };
  if (arbeit.length) {
    await merken(0); // Bricht das Laden ab, macht das nächste Mal hier weiter statt von vorn.
  }
  await alle(arbeit, SPAETER, 8);
  // Fehlt noch etwas, sieht der nächste Start gleich wieder nach.
  const rest = async () => {
    await alle(spaeter, HOECHSTENS, 2);
    await merken(ergebnis.fehler.length ? 0 : Date.now());
  };
  if (spaeter.length && grossesSpaeter) {
    await merken(0);
    berichten();
    ergebnis.behalten = [];
    ergebnis.fehler = [];
    grossesSpaeter(rest().then(berichten));
  } else {
    await rest();
    berichten();
  }
  return { ...ergebnis, weg: weg as NichtErreichbar | null };
}

const gleicheUrl = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Alle Ordner, in denen dieses Repo liegt, auch umbenannte und verschobene. Der erste gilt, weitere sind Kopien. */
export async function finden(contents: Contents.IManager, url: string): Promise<string[]> {
  const q = quelle(url);
  const ordner: string[] = [];
  for (const { pfad } of await auflisten(contents)) {
    if (pfad.endsWith(`/${MERKDATEI}`)) {
      const o = pfad.slice(0, -MERKDATEI.length - 1);
      const merk = await merkLesen(contents, o);
      if (merk && gleicheUrl(merk.url, q.url)) {
        ordner.push(o);
      }
    }
  }
  const rang = (o: string) => (o === q.name ? 0 : o.split('/').length);
  return ordner.sort((x, y) => rang(x) - rang(y) || x.localeCompare(y));
}

/** Zwei Klicks oder zwei Tabs sollen dasselbe Repo nicht gleichzeitig laden. */
async function nacheinander<T>(tun: () => Promise<T>, melden?: Melden): Promise<T> {
  const abbruch = new AbortController();
  const uhren = [
    setTimeout(() => melden?.('Gerade lädt noch etwas anderes. Danach geht es hier weiter …'), 2000),
    setTimeout(() => abbruch.abort(), 45_000)
  ];
  const los = () => uhren.forEach(clearTimeout);
  try {
    return (await navigator.locks.request('binfbench-git', { signal: abbruch.signal }, () => {
      los();
      return tun();
    })) as T;
  } catch (fehler) {
    throw abbruch.signal.aborted
      ? new Error('In einem anderen Tab lädt die BINF Bench noch. Schließe die anderen Tabs und versuch es noch einmal.')
      : fehler;
  } finally {
    los();
  }
}

export const clone = (contents: Contents.IManager, url: string, ziel: string, melden: Melden): Promise<string> =>
  nacheinander(() => _clone(contents, url, ziel, melden), melden);
export const pull = (contents: Contents.IManager, pfad: string, melden: Melden): Promise<string[]> =>
  nacheinander(() => _pull(contents, pfad, melden), melden);

async function _clone(
  contents: Contents.IManager, url: string, ziel: string, melden: Melden,
  grossesSpaeter?: (rest: Promise<void>) => void, ergaenzen = false
): Promise<string> {
  const q = quelle(url);
  const [da] = await finden(contents, url);
  if (da) {
    melden(`Dieses Repo liegt schon im Ordner „${da}“ und wird dort aktualisiert.`);
    await _pull(contents, da, melden);
    return da;
  }
  const ordner = ziel || q.name;
  const gibtEs = await contents.get(ordner, { content: true }).catch(() => null);
  if (gibtEs && (gibtEs.type !== 'directory' || (gibtEs.content.length && !ergaenzen))) {
    throw new Error(`„${ordner}“ gibt es schon. Gib einen anderen Namen an: git clone ${url} anderer_name`);
  }
  melden(`Lade ${q.url} in den Ordner „${ordner}“ …`);
  const { neu, weg } = await abgleichen(contents, q, ordner, { url: q.url, geprueft: 0, dateien: {} }, melden, grossesSpaeter);
  if (weg && !neu) {
    // Einen leeren Ordner hielte die Startseite für den geladenen Kurs.
    await (gibtEs ? contents.delete(zusammen(ordner, MERKDATEI)) : entfernen(contents, ordner));
    throw weg;
  }
  melden(`Fertig, ${neu} Dateien geladen.`);
  return ordner;
}

/** Holt Eigenes aus einer zweiten Kopie desselben Repos in die erste und entfernt danach die Kopie. */
export const zusammenfuehren = (contents: Contents.IManager, haupt: string, kopie: string): Promise<string[]> =>
  nacheinander(async () => {
    if (haupt === kopie || haupt.startsWith(`${kopie}/`)) {
      throw new Error('Diese Ordner lassen sich nicht zusammenführen.');
    }
    const [merkHaupt, merkKopie] = [await merkLesen(contents, haupt), await merkLesen(contents, kopie)];
    const uebernommen: string[] = [];
    const dateien = (await auflisten(contents, kopie)).map(e => e.pfad);
    for (const pfad of dateien) {
      const rel = pfad.slice(kopie.length + 1);
      const daten = await lesen(contents, pfad);
      const summe = await pruefsumme(daten, rel);
      if (rel === MERKDATEI || merkKopie?.dateien[rel]?.[1] === summe) {
        continue; // unverändert aus dem Repo
      }
      let ziel = zusammen(haupt, rel);
      const dort = await lesen(contents, ziel).then(d => pruefsumme(d, rel), () => null);
      if (dort === summe) {
        continue;
      }
      if (dort !== null && dort !== merkHaupt?.dateien[rel]?.[1]) {
        ziel = mitZusatz(ziel, `Kopie_${zeitstempel()}`); // beide bearbeitet: beide behalten
      }
      await schreiben(contents, ziel, daten);
      uebernommen.push(ziel);
    }
    await entfernen(contents, kopie);
    return uebernommen;
  });

/** Löscht einen Ordner samt Inhalt. */
async function entfernen(contents: Contents.IManager, ordner: string): Promise<void> {
  for (const kind of (await contents.get(ordner, { content: true })).content as Contents.IModel[]) {
    await (kind.type === 'directory' ? entfernen(contents, kind.path) : contents.delete(kind.path));
  }
  await contents.delete(ordner);
}

/** Gibt die geschriebenen Dateien zurück. */
async function _pull(
  contents: Contents.IManager, pfad: string, melden: Melden, grossesSpaeter?: (rest: Promise<void>) => void
): Promise<string[]> {
  const repo = await repoOrdner(contents, pfad);
  if (!repo) {
    throw new Error('Dieser Ordner stammt aus keinem Repo. Wechsle zuerst hinein, zum Beispiel mit: cd mein_repo');
  }
  const { neu, fehler, geschrieben } = await abgleichen(
    contents, quelle(repo.merk.url), repo.ordner, repo.merk, melden, grossesSpaeter
  );
  melden(neu || fehler.length ? `${neu} ${neu === 1 ? 'Datei' : 'Dateien'} aktualisiert.` : 'Alles ist auf dem neuesten Stand.');
  return geschrieben;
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
    const daten = await holen(quelle(merk.url), pfad).catch(fehler => {
      throw fehler instanceof NichtErreichbar || fehler instanceof AnmeldungNoetig ? fehler : new Error(`Die Datei „${pfad}“ gibt es in ${merk.url} nicht. Stimmt der Link?`);
    });
    await schreiben(contents, ziel, daten);
    merk.dateien[pfad] = ['', await pruefsumme(daten, pfad), await pruefsumme(daten, pfad)];
    await schreiben(contents, zusammen(ordner, MERKDATEI), new TextEncoder().encode(JSON.stringify(merk)));
  }
}

/** Für Kurse und Moodle-Links: laden oder höchstens alle zehn Minuten nach Neuem sehen. */
export const bereitstellen = (
  contents: Contents.IManager, url: string, melden: Melden, grossesSpaeter?: (rest: Promise<void>) => void, nurVorhandenes = false
): Promise<{ ordner: string; neu: boolean; geschrieben: string[]; kopien: string[] }> =>
  nacheinander(async () => {
    const q = quelle(url);
    const [ordner, ...kopien] = await finden(contents, url);
    if (!ordner) {
      if (nurVorhandenes) {
        const paket = paketZu(q.url);
        throw paket ? new LinkNoetig(paket.id, paket.name) : new AnmeldungNoetig(new URL(q.url).host);
      }
      // Liegt unter dem Namen schon ein anderes Repo, kommt der Besitzer in den Ordnernamen.
      const name = (await merkLesen(contents, q.name)) ? `${q.name}_${q.url.split('/').slice(-2)[0]}` : q.name;
      return { ordner: await _clone(contents, url, name, melden, grossesSpaeter, true), neu: true, geschrieben: [], kopien };
    }
    let geschrieben: string[] = [];
    const merk = await merkLesen(contents, ordner);
    if (!nurVorhandenes && Date.now() - (merk?.geprueft ?? 0) > 10 * 60_000) {
      geschrieben = await _pull(contents, ordner, melden, grossesSpaeter).catch(fehler => {
        if (fehler instanceof AnmeldungNoetig) {
          throw fehler;
        }
        melden(`Nicht aktualisiert: ${fehler.message}`);
        return [];
      });
    }
    return { ordner, neu: false, geschrieben, kopien };
  }, melden);

/** Ordner, in den GitLab, GitHub oder Moodle beim Herunterladen alles gepackt haben */
export function ohneHuelle(dateien: Record<string, Bytes>): { huelle: string; inhalt: Record<string, Bytes> } {
  const pfade = Object.keys(dateien);
  const huelle = pfade[0]?.split('/')[0] ?? '';
  return pfade.length && pfade.every(p => p.startsWith(`${huelle}/`))
    ? { huelle, inhalt: Object.fromEntries(pfade.map(p => [p.slice(huelle.length + 1), dateien[p]])) }
    : { huelle: '', inhalt: dateien };
}
/** GitLab und GitHub nennen das ZIP eines Repos „name-main“. */
export const passtZu = (huelle: string, url: string): boolean => {
  const { name } = quelle(url);
  return huelle === name || huelle.startsWith(`${name}-`);
};

/** Übernimmt Kursmaterial aus einem ZIP so, als käme es aus dem Repo. Der nächste Abgleich macht dort weiter. */
export const ausZip = (
  contents: Contents.IManager, url: string, dateien: Record<string, Bytes>, melden: Melden
): Promise<{ ordner: string; geschrieben: string[] }> =>
  nacheinander(async () => {
    const q: IQuelle = {
      ...quelle(url),
      daten: pfad => dateien[pfad],
      liste: async () =>
        Promise.all(Object.entries(dateien).map(async ([pfad, daten]) => (
          { pfad, kennung: `zip-${await pruefsumme(daten, pfad)}`, groesse: daten.length }
        )))
    };
    const ordner = (await finden(contents, url))[0] ?? q.name;
    const merk = (await merkLesen(contents, ordner)) ?? { url: q.url, geprueft: 0, dateien: {} };
    if (!gleicheUrl(merk.url, q.url)) {
      throw new Error(`Im Ordner „${ordner}“ liegt schon ein anderes Repo.`);
    }
    const { geschrieben } = await abgleichen(contents, q, ordner, merk, melden);
    return { ordner, geschrieben };
  }, melden);
