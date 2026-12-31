// Prüft Anmeldung und Abgleich mit einem nachgebildeten Microsoft und OneDrive, je Prüfung mit zwei Geräten:
//   node tests/onedrive.spec.mjs [chromium|firefox|webkit] [dist] [Titel]
// Das echte OneDrive verhält sich im Detail vielleicht anders. Dafür braucht es ein Hochschulkonto.
import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
const wurzel = resolve(dist);
const APP = '11111111-2222-3333-4444-555555555555';
const MANDANT = 'dd4505a9-6cd4-4946-8469-fe3f198364fd';
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const pfad = decodeURIComponent(new URL(anfrage.url, 'http://x').pathname);
  const datei = normalize(join(wurzel, pfad));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) {
    antwort.statusCode = 404;
    return antwort.end();
  }
  antwort.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  if (pfad === '/jupyter-lite.json') {
    const text = JSON.parse(readFileSync(datei, 'utf8'));
    Object.assign(text['jupyter-config-data'], { binfOnedriveApp: APP, binfOnedriveMandant: MANDANT, exposeAppInBrowser: true });
    return antwort.end(JSON.stringify(text));
  }
  createReadStream(datei).pipe(antwort);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}`;

const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const KOPF = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

/** Nachbau von Microsoft-Anmeldung und OneDrive. Groß- und Kleinschreibung ist egal, wie im echten. */
class Wolke {
  dateien = new Map(); // klein geschriebener Pfad → { pfad, daten, v, zeit }
  papierkorb = [];
  protokoll = [];
  person = 'anna';
  v = 0;
  /** (methode, pfad) => 'offline' | 'verschluckt' | Zahl | undefined */
  stoerung = () => undefined;
  gesperrt = false;

  text = pfad => this.dateien.get(pfad.toLowerCase())?.daten.toString();
  pfade = () => [...this.dateien.values()].map(d => d.pfad).filter(p => !p.endsWith('.json')).sort();
  setzen(pfad, daten) {
    const alt = this.dateien.get(pfad.toLowerCase());
    const neu = { pfad: alt?.pfad ?? pfad, daten: Buffer.from(daten), v: ++this.v, zeit: new Date(Date.UTC(2027, 0, 1) + this.v * 1000).toISOString() };
    this.dateien.set(pfad.toLowerCase(), neu);
    return neu;
  }
  eintrag = d => ({
    id: d.pfad, name: d.pfad.split('/').pop(), size: d.daten.length, file: {}, eTag: `"{e},${d.v}"`, cTag: `"c:{e},${d.v}"`,
    lastModifiedDateTime: d.zeit, '@microsoft.graph.downloadUrl': `https://hm-my.sharepoint.com/laden?p=${encodeURIComponent(d.pfad)}`
  });

  async anschliessen(kontext) {
    await kontext.route('https://login.microsoftonline.com/**', r => this.anmeldung(r));
    await kontext.route('https://graph.microsoft.com/**', r => this.graph(r));
    await kontext.route('https://hm-my.sharepoint.com/**', r => {
      if (r.request().headers().authorization) return r.abort();
      const d = this.dateien.get(new URL(r.request().url()).searchParams.get('p').toLowerCase());
      return d ? r.fulfill({ body: d.daten, headers: KOPF }) : r.fulfill({ status: 404, headers: KOPF });
    });
  }
  async anmeldung(r) {
    const url = new URL(r.request().url());
    if (url.pathname.endsWith('/authorize')) {
      if (this.haengt) return r.fulfill({ contentType: 'text/html', body: 'Kennwort eingeben' });
      const q = url.searchParams;
      if (q.get('client_id') !== APP || q.get('code_challenge_method') !== 'S256') return r.abort();
      this.recht = q.get('scope');
      const ziel = new URL(q.get('redirect_uri'));
      if (ziel.pathname !== '/anmelden.html') return r.abort();
      const antwort = this.gesperrt && q.get('prompt') === 'none'
        ? { error: 'login_required', error_description: 'AADSTS50058', state: q.get('state') }
        : { code: b64({ nonce: q.get('nonce'), person: this.person }), client_info: b64({ uid: this.person, utid: MANDANT }), state: q.get('state') };
      return r.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${ziel}#${new URLSearchParams(antwort)}`)})</script>` });
    }
    if (url.pathname.endsWith('/token')) {
      const q = new URLSearchParams(r.request().postData());
      if (this.gesperrt) {
        return r.fulfill({ status: 400, headers: KOPF, json: { error: 'invalid_grant', error_description: 'AADSTS700084: refresh token expired', suberror: '' } });
      }
      const { nonce, person } = JSON.parse(Buffer.from(q.get('code') ?? q.get('refresh_token'), 'base64url'));
      const jetzt = Math.floor(Date.now() / 1000);
      const id = {
        aud: APP, iss: `https://login.microsoftonline.com/${MANDANT}/v2.0`, iat: jetzt, nbf: jetzt, exp: jetzt + 3600, ver: '2.0',
        name: person === 'anna' ? 'Anna Beispiel' : 'Ben Muster', preferred_username: `${person}@hm.edu`, oid: person, sub: person, tid: MANDANT, nonce
      };
      return r.fulfill({
        headers: KOPF,
        json: {
          token_type: 'Bearer', scope: 'openid profile Files.ReadWrite.AppFolder', expires_in: 3600, ext_expires_in: 3600,
          access_token: `zugang-${person}`, refresh_token: b64({ person }), client_info: b64({ uid: person, utid: MANDANT }),
          id_token: `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(id)}.x`
        }
      });
    }
    return r.abort();
  }
  async graph(r) {
    const a = r.request();
    const url = new URL(a.url());
    const methode = a.method();
    if (methode === 'OPTIONS') return r.fulfill({ status: 200, headers: KOPF });
    const rest = decodeURIComponent(url.pathname.slice('/v1.0/me/drive/special/approot'.length));
    if (!/^\/v1\.0\/me\/drive\/special\/approot/.test(url.pathname) || !a.headers().authorization?.startsWith('Bearer zugang-')) return r.abort();
    const [, pfad = '', aktion = ''] = rest.match(/^:\/(.*?)(?::\/(content|children))?$/) ?? [, '', rest.slice(1)];
    this.protokoll.push(`${methode} ${pfad}${aktion ? `:${aktion}` : ''}`);
    const fehler = (status, code) => r.fulfill({ status, headers: { ...KOPF, 'access-control-expose-headers': '*', 'retry-after': '1' }, json: { error: { code, message: code } } });
    const stoerung = this.stoerung(methode, pfad, aktion);
    if (stoerung === 'offline') return r.abort('internetdisconnected');
    if (typeof stoerung === 'number') return fehler(stoerung, 'gestoert');
    const d = this.dateien.get(pfad.toLowerCase());
    if (aktion === 'children') {
      const vorsatz = pfad ? `${pfad.toLowerCase()}/` : '';
      const kinder = new Map();
      for (const [k, e] of this.dateien) {
        if (!k.startsWith(vorsatz)) continue;
        const teile = e.pfad.slice(vorsatz.length).split('/');
        kinder.set(teile[0], teile.length > 1 ? { id: teile[0], name: teile[0], folder: {} } : this.eintrag(e));
      }
      // Kleine Seiten, damit auch das Blättern geprüft ist
      const ab = Number(url.searchParams.get('ab') ?? 0);
      const alle = [...kinder.values()];
      const weiter = new URL(url);
      weiter.searchParams.set('ab', ab + 2);
      return r.fulfill({ headers: KOPF, json: { value: alle.slice(ab, ab + 2), ...(alle.length > ab + 2 ? { '@odata.nextLink': weiter.href } : {}) } });
    }
    const passt = a.headers()['if-match'];
    if (passt && d && passt !== this.eintrag(d).eTag) return fehler(412, 'resourceModified');
    if (methode === 'PUT') {
      const teil = pfad.split('/').pop();
      if (/["*:<>?\\|]/.test(teil)) return fehler(400, 'invalidRequest');
      if (d && url.searchParams.get('@microsoft.graph.conflictBehavior') === 'fail') return fehler(409, 'nameAlreadyExists');
      const neu = this.setzen(pfad, a.postDataBuffer() ?? Buffer.alloc(0));
      return stoerung === 'verschluckt' ? r.abort() : r.fulfill({ status: d ? 200 : 201, headers: KOPF, json: this.eintrag(neu) });
    }
    if (methode === 'DELETE') {
      if (!d) return fehler(404, 'itemNotFound');
      this.papierkorb.push(d.pfad);
      this.dateien.delete(pfad.toLowerCase());
      return r.fulfill({ status: 204, headers: KOPF });
    }
    if (!pfad) return r.fulfill({ headers: KOPF, json: { id: 'wurzel', folder: {}, webUrl: 'https://hm-my.sharepoint.com/apps' } });
    return d ? r.fulfill({ headers: KOPF, json: this.eintrag(d) }) : fehler(404, 'itemNotFound');
  }
}

const browser = await playwright[name].launch();
class Geraet {
  static async neu(wolke, { vorher, popups = true, ...optionen } = {}) {
    const g = new Geraet();
    g.kontext = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE', serviceWorkers: 'allow', ...optionen });
    await wolke.anschliessen(g.kontext);
    if (vorher) await vorher(g.kontext);
    if (!popups) await g.kontext.addInitScript(() => { window.open = () => null; });
    g.seite = await g.kontext.newPage();
    g.fehler = [];
    g.seite.on('pageerror', e => g.fehler.push(e.message));
    await g.laden();
    return g;
  }
  async laden(suche = '') {
    await this.seite.goto(`${basis}/lab/index.html${suche}`);
    await this.seite.waitForFunction(() => window.jupyterapp?.shell.widgets('main').next().value, null, { timeout: 90_000 });
    await this.knopf().waitFor({ timeout: 60_000 });
  }
  knopf = () => this.seite.locator('#binf-onedrive button');
  stand = (text, timeout = 45_000) => this.seite.locator(`#binf-onedrive button[aria-label="${text}"]`).waitFor({ timeout });
  dialog = text => this.seite.locator('.jp-Dialog button', { hasText: text }).click();
  async verbinden() {
    await this.stand('OneDrive verbinden');
    await this.knopf().click();
    await this.dialog('Mit HM-Konto anmelden');
  }
  async verbunden() {
    await this.verbinden();
    await this.stand('✓ Im OneDrive gesichert');
  }
  /** Stößt den vollen Abgleich an und wartet auf sein Ende. */
  async sichern(ende = '✓ Im OneDrive gesichert') {
    await this.knopf().click();
    await this.dialog('Jetzt sichern');
    await this.stand('Wird gesichert …', 5000).catch(() => {});
    await this.stand(ende);
  }
  schreiben = (pfad, text) => this.seite.evaluate(async ([p, t]) => {
    const c = window.jupyterapp.serviceManager.contents;
    const teile = p.split('/');
    for (let n = 1; n < teile.length; n++) {
      const o = teile.slice(0, n).join('/');
      await c.get(o, { content: false }).catch(() => c.save(o, { type: 'directory', name: teile[n - 1], path: o }));
    }
    const nb = p.endsWith('.ipynb');
    await c.save(p, { type: nb ? 'notebook' : 'file', format: nb ? 'json' : 'text', content: nb ? JSON.parse(t) : t, name: teile.at(-1), path: p });
  }, [pfad, text]);
  lesen = pfad => this.seite.evaluate(p => window.jupyterapp.serviceManager.contents.get(p, { content: true })
    .then(m => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)), () => null), pfad);
  loeschen = pfad => this.seite.evaluate(p => window.jupyterapp.serviceManager.contents.delete(p), pfad);
  umbenennen = (a, b) => this.seite.evaluate(([x, y]) => window.jupyterapp.serviceManager.contents.rename(x, y), [a, b]);
  liste = (ordner = '') => this.seite.evaluate(async o => (await window.jupyterapp.serviceManager.contents.get(o, { content: true }))
    .content.map(e => e.name).filter(n => !n.startsWith('.')).sort(), ordner);
}

const gleich = (ist, soll, was) => {
  if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${was}: erwartet ${JSON.stringify(soll)}, bekommen ${JSON.stringify(ist)}`);
};
const wahr = (b, was) => { if (!b) throw new Error(was); };
const heft = (quelle, ausgabe = '', meta = {}) => JSON.stringify({
  cells: [{ cell_type: 'code', id: 'a', execution_count: null, metadata: {}, source: quelle, outputs: ausgabe ? [{ output_type: 'stream', name: 'stdout', text: ausgabe }] : [] }],
  metadata: meta, nbformat: 4, nbformat_minor: 5
});

let fehler = 0;
const faelle = [];
const pruefe = (titel, tun) => titel.includes(nur) && faelle.push(async () => {
  const geraete = [];
  const wolke = new Wolke();
  const start = Date.now();
  try {
    await tun(wolke, async optionen => { const g = await Geraet.neu(wolke, optionen); geraete.push(g); return g; });
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    const n = ++fehler;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 10).join('\n        ')}\n        ${wolke.protokoll.slice(-12).join(' | ')}`);
    for (const [i, g] of geraete.entries()) await g.seite.screenshot({ path: `test-results/onedrive-${name}-${n}-${i}.png` }).catch(() => {});
  }
  for (const g of geraete) await g.kontext.close();
});

pruefe('Anmelden, sichern und auf dem zweiten Gerät weiterarbeiten', async (wolke, geraet) => {
  const a = await geraet();
  await a.schreiben('Übung 1/meine rechnung #2.py', 'x = 1\n');
  await a.verbunden();
  gleich(wolke.recht.split(' ').includes('Files.ReadWrite.AppFolder'), true, 'Recht');
  gleich(wolke.pfade(), ['Übung 1/meine rechnung #2.py'], 'nur eigene Dateien im OneDrive');
  const b = await geraet();
  await b.verbunden();
  gleich(await b.lesen('Übung 1/meine rechnung #2.py'), 'x = 1\n', 'Datei auf Gerät B');
  await b.schreiben('Übung 1/meine rechnung #2.py', 'x = 2\n');
  await b.sichern();
  gleich(wolke.text('Übung 1/meine rechnung #2.py'), 'x = 2\n', 'Änderung von B im OneDrive');
  // Nach dem Neuladen ohne Rückfrage verbunden, mit dem Stand von B
  await a.laden();
  await a.stand('✓ Im OneDrive gesichert');
  gleich(await a.lesen('Übung 1/meine rechnung #2.py'), 'x = 2\n', 'Änderung von B auf A');
  gleich([...a.fehler, ...b.fehler], [], 'Fehler auf der Seite');
});

pruefe('Datenbanken kommen unverändert an, Zwischenstände bleiben hier', async (wolke, geraet) => {
  const [a, b] = await Promise.all([geraet(), geraet()]);
  const inhalt = Buffer.from([...Buffer.from('SQLite format 3\0'), 0, 255, 128, 13, 10, 200]);
  await a.seite.evaluate(async t => {
    for (const name of ['bau.db', 'bau.db-journal']) {
      await window.jupyterapp.serviceManager.contents.save(name, { type: 'file', format: 'base64', content: t, name, path: name });
    }
  }, inhalt.toString('base64'));
  await a.verbunden();
  gleich(wolke.pfade(), ['bau.db'], 'OneDrive');
  gleich(wolke.dateien.get('bau.db').daten.equals(inhalt), true, 'Bytes im OneDrive');
  await b.verbunden();
  gleich((await b.lesen('bau.db')).trim(), inhalt.toString('base64'), 'Bytes auf Gerät B');
});

pruefe('Vor dem Neuladen sichern, ohne Anmeldung still', async (wolke, geraet) => {
  const a = await geraet();
  const sichern = () => a.seite.evaluate(() => window.jupyterapp.commands.execute('binfbench:onedrive-sichern'));
  await a.stand('OneDrive verbinden');
  gleich([await sichern(), await a.seite.locator('.jp-Dialog').count(), wolke.protokoll.length], [false, 0, 0], 'ohne Anmeldung');
  await a.verbunden();
  await a.schreiben('eben.py', '1');
  gleich([await sichern(), wolke.text('eben.py')], [true, '1'], 'mit Anmeldung');
  // Neu geladen, bevor die Antwort da ist: der nächste Start holt es nach, ohne Kopie
  wolke.stoerung = methode => (methode === 'PUT' ? 'verschluckt' : undefined);
  await a.schreiben('eben.py', '2');
  gleich(await sichern(), false, 'gescheitert');
  wolke.stoerung = () => undefined;
  await a.laden();
  await a.stand('✓ Im OneDrive gesichert');
  gleich([wolke.text('eben.py'), wolke.pfade()], ['2', ['eben.py']], 'nach dem Neuladen');
});

pruefe('Änderungen gehen von allein ins OneDrive', async (wolke, geraet) => {
  const a = await geraet();
  await a.verbunden();
  await a.schreiben('auto.py', '1');
  for (let i = 0; wolke.text('auto.py') !== '1'; i++) {
    wahr(i < 50, 'Datei kam nicht von allein an');
    await a.seite.waitForTimeout(1000);
  }
});

pruefe('Zwei Geräte ändern dieselbe Datei: beide Fassungen bleiben', async (wolke, geraet) => {
  const [a, b] = await Promise.all([geraet(), geraet()]);
  await a.schreiben('heft.ipynb', heft('start = 0'));
  await a.schreiben('neu_auf_beiden.py', 'A');
  await a.verbunden();
  await b.schreiben('neu_auf_beiden.py', 'B');
  await b.verbunden();
  const kopieNeu = (await b.liste()).find(n => n.startsWith('neu_auf_beiden_anderes_Geraet_'));
  gleich([await b.lesen('neu_auf_beiden.py'), await b.lesen(kopieNeu)], ['B', 'A'], 'auf beiden Geräten neu angelegt');
  await a.schreiben('heft.ipynb', heft('von_a = 1'));
  await b.schreiben('heft.ipynb', heft('von_b = 2'));
  await a.sichern();
  await b.sichern();
  await b.seite.locator('.Toastify__toast', { hasText: '„heft.ipynb“ wurde auf zwei Geräten geändert' }).waitFor();
  await a.sichern();
  for (const [wo, lesen, liste] of [['A', a.lesen, await a.liste()], ['B', b.lesen, await b.liste()], ['OneDrive', wolke.text, wolke.pfade()]]) {
    const kopien = liste.filter(n => n.startsWith('heft_anderes_Geraet_'));
    gleich(kopien.length, 1, `Kopien auf ${wo}`);
    wahr((await lesen('heft.ipynb')).includes('von_b') && (await lesen(kopien[0])).includes('von_a'), `Fassungen auf ${wo}`);
  }
});

pruefe('Nur neue Ausgaben sind kein Konflikt', async (wolke, geraet) => {
  const [a, b] = await Promise.all([geraet(), geraet()]);
  await a.schreiben('heft.ipynb', heft('print(1)'));
  await a.verbunden();
  await b.verbunden();
  await a.schreiben('heft.ipynb', heft('print(1)\nprint(2)', '1\n2\n'));
  await b.schreiben('heft.ipynb', heft('print(1)', '1\n', { kernelspec: { name: 'python' } }));
  await a.sichern();
  await b.sichern();
  wahr((await b.lesen('heft.ipynb')).includes('print(2)'), 'Änderung von A fehlt auf B');
  gleich(wolke.pfade(), ['heft.ipynb'], 'keine Kopie');
});

pruefe('Löschen und Umbenennen, der Papierkorb behält alles', async (wolke, geraet) => {
  const [a, b] = await Promise.all([geraet(), geraet()]);
  for (const n of ['weg.py', 'alt.py', 'bleibt.py', 'groesse.py']) await a.schreiben(n, n);
  await a.verbunden();
  await b.verbunden();
  await a.loeschen('weg.py');
  await a.umbenennen('alt.py', 'neu.py');
  await a.umbenennen('groesse.py', 'Groesse.py');
  await a.loeschen('bleibt.py');
  await b.schreiben('bleibt.py', 'auf B geändert');
  await b.sichern();
  await a.sichern();
  await b.sichern();
  gleich(wolke.pfade(), ['Groesse.py', 'bleibt.py', 'neu.py'], 'OneDrive');
  gleich(wolke.papierkorb.sort(), ['alt.py', 'groesse.py', 'weg.py'], 'Papierkorb');
  gleich(await a.lesen('bleibt.py'), 'auf B geändert', 'Änderung schlägt Löschen');
  for (const g of [a, b]) gleich((await g.liste()).filter(n => n.endsWith('.py')), ['Groesse.py', 'bleibt.py', 'neu.py'], 'Geräte');
});

pruefe('OneDrive-Ordner gelöscht: auf dem Gerät bleibt alles', async (wolke, geraet) => {
  const a = await geraet();
  await a.schreiben('eins.py', '1');
  await a.schreiben('zwei.py', '2');
  await a.verbunden();
  wolke.dateien.clear();
  await a.sichern();
  gleich([await a.lesen('eins.py'), await a.lesen('zwei.py')], ['1', '2'], 'Gerät');
  gleich(wolke.pfade(), ['eins.py', 'zwei.py'], 'wieder gesichert');
});

pruefe('Aussetzer, Drosselung und fremde Änderung mitten im Hochladen', async (wolke, geraet) => {
  const a = await geraet();
  await a.schreiben('heft.py', '1');
  await a.verbunden();
  wolke.stoerung = () => 'offline';
  await a.schreiben('heft.py', '2');
  await a.sichern('Noch nicht gesichert');
  gleich(wolke.text('heft.py'), '1', 'offline');
  // Der Server speichert, aber die Antwort geht verloren
  wolke.stoerung = methode => (methode === 'PUT' ? 'verschluckt' : undefined);
  await a.sichern('Noch nicht gesichert');
  gleich(wolke.text('heft.py'), '2', 'angekommen');
  let gedrosselt = 0;
  wolke.stoerung = () => (gedrosselt++ < 2 ? 429 : undefined);
  await a.sichern();
  gleich(wolke.pfade(), ['heft.py'], 'keine unnötige Kopie');
  // Ein anderes Gerät schreibt genau zwischen Prüfung und Hochladen
  let einmal = true;
  wolke.stoerung = (methode, pfad) => {
    if (einmal && methode === 'PUT' && pfad === 'heft.py') {
      einmal = false;
      wolke.setzen('heft.py', 'vom anderen Gerät');
    }
  };
  await a.schreiben('heft.py', '3');
  await a.sichern();
  const kopie = wolke.pfade().find(p => p.includes('anderes_Geraet'));
  gleich([wolke.text('heft.py'), wolke.text(kopie ?? '-')], ['3', 'vom anderen Gerät'], 'beide Fassungen');
});

pruefe('Unerlaubte Namen halten die anderen Dateien nicht auf', async (wolke, geraet) => {
  const a = await geraet();
  await a.schreiben('was?.py', 'x');
  await a.schreiben('gut.py', 'x');
  await a.verbinden();
  await a.stand('Nicht alles gesichert');
  gleich(wolke.pfade(), ['gut.py'], 'OneDrive');
  await a.knopf().click();
  await a.seite.locator('.jp-Dialog', { hasText: '„was?.py“' }).waitFor();
});

pruefe('Abgelaufene Anmeldung: ein Klick genügt', async (wolke, geraet) => {
  const a = await geraet();
  await a.schreiben('a.py', '1');
  await a.verbunden();
  wolke.gesperrt = true;
  // Zugang und Verlängerung ungültig, wie nach einem Tag Pause
  await a.seite.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('msal')) localStorage.removeItem(k); });
  await a.laden();
  await a.stand('Wieder anmelden');
  await a.schreiben('a.py', '2');
  wolke.gesperrt = false;
  await a.knopf().click();
  await a.stand('✓ Im OneDrive gesichert');
  gleich(wolke.text('a.py'), '2', 'inzwischen Geändertes');
});

pruefe('Anmeldefenster geschlossen: der nächste Klick geht wieder', async (wolke, geraet) => {
  const a = await geraet();
  wolke.haengt = true;
  const [fenster] = await Promise.all([a.kontext.waitForEvent('page'), a.verbinden()]);
  await fenster.getByText('Kennwort eingeben').waitFor();
  await fenster.close();
  wolke.haengt = false;
  await a.verbunden();
  gleich(await a.seite.locator('.jp-Dialog').count(), 0, 'keine Fehlermeldung');
});

pruefe('Blockiertes Anmeldefenster: die Seite geht zu Microsoft und zurück', async (wolke, geraet) => {
  const a = await geraet({ popups: false });
  await a.schreiben('a.py', '1');
  await a.verbinden();
  await a.seite.waitForURL('**/anmelden.html*', { timeout: 20_000 }).catch(() => {});
  await a.seite.waitForURL('**/lab/index.html*', { timeout: 30_000 });
  await a.stand('✓ Im OneDrive gesichert', 90_000);
  gleich(wolke.text('a.py'), '1', 'gesichert');
});

pruefe('Fremder Rechner: abmelden entfernt die Dateien, ein anderes Konto übernimmt nichts ungefragt', async (wolke, geraet) => {
  const a = await geraet();
  await a.schreiben('Ordner/geheim.py', 'x');
  await a.verbunden();
  wolke.stoerung = methode => (methode === 'PUT' ? 'offline' : undefined);
  await a.schreiben('Ordner/geheim.py', 'y');
  const abmelden = async () => {
    await a.knopf().click();
    await a.dialog('Abmelden');
    await a.seite.locator('.binf-wahl input').check();
    await a.dialog('Abmelden');
  };
  await abmelden();
  await a.seite.locator('.jp-Dialog', { hasText: 'Noch nicht abgemeldet' }).waitFor({ timeout: 30_000 });
  await a.dialog('Verstanden');
  gleich(await a.lesen('Ordner/geheim.py'), 'y', 'nichts entfernt, solange nicht alles gesichert ist');
  wolke.stoerung = () => undefined;
  await abmelden();
  await a.stand('OneDrive verbinden');
  await a.seite.locator('.Toastify__toast', { hasText: 'nicht mehr auf diesem Gerät' }).waitFor();
  gleich(wolke.text('Ordner/geheim.py'), 'y', 'im OneDrive');
  wahr(!(await a.liste()).includes('Ordner'), 'Dateien sind noch auf dem Gerät');

  // Gleiches Gerät, Abmelden ohne Entfernen, dann ein anderes Konto
  await a.verbunden();
  await a.knopf().click();
  await a.dialog('Abmelden');
  await a.dialog('Abmelden');
  await a.stand('OneDrive verbinden');
  const ben = new Wolke();
  wolke.dateien = ben.dateien;
  wolke.person = 'ben';
  await a.verbinden();
  await a.seite.locator('.jp-Dialog', { hasText: 'gehören. Du bist als Ben Muster' }).waitFor({ timeout: 20_000 });
  await a.dialog('Nicht verbinden');
  await a.stand('OneDrive verbinden');
  gleich(ben.dateien.size, 0, 'nichts ins fremde OneDrive');
});

pruefe('Kursmaterial kommt aus dem Repo, nur Eigenes aus dem OneDrive', async (wolke, geraet) => {
  const repo = { 'Aufgabe.ipynb': heft('aufgabe = 1'), 'daten/werte.csv': 'a;b\n1;2\n', 'Lies mich.md': 'Hallo' };
  const vorher = async k => {
    await k.route('https://api.github.com/**', r => r.fulfill({
      headers: KOPF, json: { tree: Object.entries(repo).map(([path, t]) => ({ type: 'blob', path, sha: `s${t.length}`, size: t.length })) }
    }));
    await k.route('https://raw.githubusercontent.com/**', r => {
      const pfad = decodeURIComponent(new URL(r.request().url()).pathname.split('/HEAD/')[1]);
      return r.fulfill({ headers: KOPF, body: repo[pfad] });
    });
  };
  const a = await geraet({ vorher });
  await a.laden('?repo=https://github.com/hm/kurs&datei=Aufgabe.ipynb');
  await a.seite.locator('.jp-Dialog button', { hasText: 'Laden' }).click({ timeout: 30_000 });
  await a.seite.locator('.Toastify__toast', { hasText: 'Kursmaterial ist da' }).waitFor({ timeout: 30_000 });
  await a.verbunden();
  gleich(wolke.pfade(), [], 'unverändertes Material bleibt draußen');
  wahr(wolke.text('kurs/.binf-git.json'), 'Herkunft fehlt');
  await a.seite.evaluate(async t => {
    const c = window.jupyterapp.serviceManager.contents;
    await c.save('kurs/Aufgabe.ipynb', { type: 'notebook', format: 'json', content: JSON.parse(t) });
  }, heft('meine_loesung = 42'));
  await a.seite.evaluate(() => { for (const w of window.jupyterapp.shell.widgets('main')) w.context?.revert(); });
  await a.sichern();
  gleich(wolke.pfade(), ['kurs/Aufgabe.ipynb'], 'nur die bearbeitete Aufgabe');
  const b = await geraet({ vorher });
  await b.verbunden();
  gleich(await b.liste('kurs'), ['Aufgabe.ipynb', 'Lies mich.md', 'daten'], 'Kurs auf Gerät B');
  wahr((await b.lesen('kurs/Aufgabe.ipynb')).includes('meine_loesung'), 'eigene Lösung fehlt');
  await b.sichern();
  gleich(wolke.pfade(), ['kurs/Aufgabe.ipynb'], 'B lädt kein Material hoch');
});

pruefe('Offenes Notebook zeigt den Stand vom anderen Gerät', async (wolke, geraet) => {
  const [a, b] = await Promise.all([geraet(), geraet()]);
  await a.schreiben('heft.ipynb', heft('alt = 1'));
  await a.verbunden();
  await b.verbunden();
  await b.seite.evaluate(() => { void window.jupyterapp.commands.execute('docmanager:open', { path: 'heft.ipynb' }); });
  await b.seite.locator('.jp-Notebook .cm-content', { hasText: 'alt = 1' }).waitFor({ timeout: 30_000 });
  await a.schreiben('heft.ipynb', heft('neu = 2'));
  await a.sichern();
  await b.sichern();
  await b.seite.locator('.jp-Notebook .cm-content', { hasText: 'neu = 2' }).waitFor({ timeout: 10_000 });
});

pruefe('Alle Knöpfe der Kopfzeile sind in beiden Ansichten erreichbar', async (wolke, geraet) => {
  const a = await geraet();
  await a.verbunden();
  for (const ansicht of ['einfach', 'experte']) {
    if (ansicht === 'experte') await a.seite.click('#binf-umschalter');
    else wahr(await a.seite.locator('#jp-top-panel .binf-symbol').first().isVisible(), 'Symbole der einfachen Ansicht fehlen');
    for (const breite of [1100, 1366, 1440, 1536, 1570, 1750, 1920]) {
      await a.seite.setViewportSize({ width: breite, height: 850 });
      await a.seite.waitForTimeout(300);
      const rechts = await a.seite.evaluate(() => Math.max(...[...document.querySelectorAll('#jp-top-panel button')]
        .filter(k => k.offsetParent).map(k => k.getBoundingClientRect().right)));
      wahr(rechts <= breite, `${ansicht}, ${breite} px breit: Knöpfe reichen bis ${Math.round(rechts)} px`);
    }
  }
});

// Die Prüfungen warten viel und rechnen wenig, deshalb laufen einige gleichzeitig.
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let f = faelle.shift(); f; f = faelle.shift()) await f();
}));
await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
