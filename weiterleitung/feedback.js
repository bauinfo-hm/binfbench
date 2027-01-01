/**
 * Nimmt Feedback aus der BINF Bench entgegen und legt daraus ein Issue bei GitHub an.
 * Läuft als Cloudflare Worker, speichert selbst nichts. Einrichten: siehe README.md daneben.
 *
 * Nötig sind zwei Angaben in den Einstellungen des Workers:
 *   GITHUB_TOKEN (geheim)  Zugang nur zu REPO, mit „Issues“ und „Contents“ zum Schreiben
 *   REPO                   zum Beispiel bauinfo-hm/binfbench-feedback
 */
const ERLAUBT = ['https://bauinfo-hm.github.io'];
const ARTEN = ['Problem', 'Idee', 'Lob'];
const AM_TAG = 100;
const GROESSTE_ANFRAGE = 5_000_000;
const NUMMER = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Nimmt Text aus dem Netz die Wirkung als Markdown, HTML, Erwähnung (@name) oder Verweis (#12). */
const entschaerfen = text => text
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/[\\`*_{}[\]()<>#+\-.!|~&$=:]/g, '\\$&')
  .replace(/@/g, '@\u2060');
const zitat = text => text.split('\n').map(z => `> ${entschaerfen(z)}`).join('  \n');
const kurz = (wert, hoechstens) => (typeof wert === 'string' ? wert.trim().slice(0, hoechstens) : '');

async function github(env, pfad, angaben = {}) {
  const antwort = await fetch(`https://api.github.com/repos/${env.REPO}/${pfad}`, {
    ...angaben,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      'User-Agent': 'binfbench-feedback',
      'X-GitHub-Api-Version': '2022-11-28'
    }
  });
  if (!antwort.ok) {
    throw Object.assign(new Error(`GitHub ${antwort.status} bei ${pfad.split('?')[0]}: ${(await antwort.text()).slice(0, 300)}`), { status: antwort.status });
  }
  return antwort.json();
}

async function annehmen(anfrage, env) {
  if (Number(anfrage.headers.get('Content-Length') ?? 0) > GROESSTE_ANFRAGE) {
    return 413;
  }
  const roh = await anfrage.text();
  if (roh.length > GROESSTE_ANFRAGE) {
    return 413;
  }
  let inhalt;
  try {
    inhalt = JSON.parse(roh);
  } catch {
    return 400;
  }
  const text = kurz(inhalt?.text, 4000);
  const { art, nummer, bild } = inhalt ?? {};
  // Ein JPEG beginnt in Base64 immer mit „/9j/“.
  if (!text || !ARTEN.includes(art) || !NUMMER.test(nummer) || (bild !== undefined && !(typeof bild === 'string' && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(bild)))) {
    return 400;
  }

  const heute = new Date().toISOString().slice(0, 10);
  const schonDa = await github(env, `issues?state=all&since=${heute}T00:00:00Z&per_page=100`);
  if (schonDa.length >= AM_TAG) {
    return 429;
  }

  let zeile = '';
  if (bild) {
    const pfad = `bilder/${heute}-${nummer}.jpg`;
    try {
      await github(env, `contents/${pfad}`, { method: 'PUT', body: JSON.stringify({ message: `Bild ${nummer.slice(0, 8)}`, content: bild }) });
    } catch (fehler) {
      if (fehler.status !== 422) { // 422: liegt vom ersten Versuch schon da
        throw fehler;
      }
    }
    const url = `https://github.com/${env.REPO}/blob/HEAD/${pfad}`;
    zeile = `[![Screenshot](${url}?raw=true)](${url})`;
  }

  const angaben = Object.entries(typeof inhalt.angaben === 'object' && inhalt.angaben ? inhalt.angaben : {})
    .slice(0, 8)
    .map(([was, wert]) => `- ${entschaerfen(kurz(was, 30).replace(/\s+/g, ' '))}: ${entschaerfen(kurz(wert, 200).replace(/\s+/g, ' '))}`);
  const name = kurz(inhalt.name, 100).replace(/\s+/g, ' ');
  const ersteZeile = text.split('\n')[0];
  await github(env, 'issues', {
    method: 'POST',
    body: JSON.stringify({
      title: `${art}: ${(ersteZeile.length > 80 ? `${ersteZeile.slice(0, 79)}…` : ersteZeile).replace(/@/g, '@\u2060')}`,
      body: [zitat(text), `**Von:** ${name ? entschaerfen(name) : 'ohne Namen'}`, zeile, angaben.join('\n')].filter(Boolean).join('\n\n'),
      labels: [art]
    })
  });
  return 201;
}

export default {
  async fetch(anfrage, env) {
    const herkunft = anfrage.headers.get('Origin') ?? '';
    const kopf = { 'Access-Control-Allow-Origin': ERLAUBT[0], Vary: 'Origin' };
    if (!ERLAUBT.includes(herkunft)) {
      return new Response(null, { status: 403 });
    }
    if (anfrage.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...kopf, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
    }
    if (anfrage.method !== 'POST') {
      return new Response(null, { status: 405, headers: kopf });
    }
    try {
      return new Response(null, { status: await annehmen(anfrage, env), headers: kopf });
    } catch (fehler) {
      console.error(fehler.message); // steht im Protokoll des Workers, ohne den Inhalt des Feedbacks
      return new Response(null, { status: 502, headers: kopf });
    }
  }
};
