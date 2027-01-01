// Prüft die gebaute Seite im echten Browser: node tests/bench.spec.mjs [chromium|firefox|webkit] [dist]
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { createRequire } from 'node:module';
import * as playwright from 'playwright';

const { strToU8, zipSync } = createRequire(new URL('../extension/package.json', import.meta.url))('fflate');

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
const wurzel = resolve(dist);
const PFAD = '/binfbench/'; // wie auf GitHub Pages in einem Unterordner
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const pfad = decodeURIComponent(new URL(anfrage.url, 'http://x').pathname);
  if (pfad === '/moodle') {
    antwort.setHeader('Content-Type', 'text/html');
    return antwort.end(`<a id="a" target="_blank" rel="noopener" href="${PFAD}lab/index.html?path=Willkommen.ipynb">Öffnen</a>`);
  }
  let datei = normalize(join(wurzel, pfad.slice(PFAD.length - 1)));
  try {
    if (!pfad.startsWith(PFAD) || !datei.startsWith(wurzel)) throw 0;
    if (statSync(datei).isDirectory()) datei = join(datei, 'index.html');
    statSync(datei);
  } catch {
    antwort.statusCode = 404;
    return antwort.end();
  }
  antwort.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  createReadStream(datei).pipe(antwort);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}`;

const browser = await playwright[name].launch();
const kontext = await browser.newContext({ acceptDownloads: true, viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
const fremd = new Set();
kontext.on('request', r => {
  const h = new URL(r.url());
  if (h.protocol.startsWith('http') && h.host !== new URL(basis).host) fremd.add(h.host);
});
let fehler = 0;
const pruefe = async (titel, tun) => {
  if (nur && !titel.includes(nur)) return;
  const start = Date.now();
  try {
    await tun();
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 12).join('\n        ')}`);
    await kontext.pages().at(-1)?.screenshot({ path: `test-results/${name}-${fehler}.png` }).catch(() => {});
  }
};
const gleich = (ist, soll, was) => {
  if (ist !== soll) throw new Error(`${was}: erwartet ${JSON.stringify(soll)}, bekommen ${JSON.stringify(ist)}`);
};
/** Wählt in der einfachen Ansicht einen Eintrag unter „Mehr“. */
const mehr = async (seite, text) => {
  await seite.click('#binf-mehr');
  await seite.locator('.binf-mehr .lm-Menu-item', { hasText: text }).click();
};
const oeffnen = async (pfad, app = 'lab') => {
  const seite = await kontext.newPage();
  await seite.goto(`${basis}${PFAD}${app}/index.html?ansicht=experte${pfad ? `&path=${encodeURIComponent(pfad)}` : ''}`);
  await seite.locator('#binf-leiste').waitFor({ timeout: 60_000 });
  if (pfad) await seite.locator('.jp-Notebook:visible .jp-CodeCell').first().waitFor({ timeout: 60_000 });
  return seite;
};
const zelle = (seite, n) => seite.locator('.jp-Notebook:visible .jp-CodeCell').nth(n);
const ausfuehren = async (seite, n, eingaben = []) => {
  const z = zelle(seite, n);
  await z.locator('.cm-content').click();
  await seite.keyboard.press('Shift+Enter');
  for (const text of eingaben) {
    const feld = z.locator('input.jp-Stdin-input').last();
    await feld.waitFor({ timeout: 90_000 });
    await feld.fill(text);
    await feld.press('Enter');
    await seite.waitForTimeout(500);
  }
  await seite.waitForFunction(
    i => {
      const nb = [...document.querySelectorAll('.jp-Notebook')].find(e => e.offsetParent);
      const p = nb.querySelectorAll('.jp-CodeCell')[i].querySelector('.jp-InputPrompt').textContent;
      return /\[\d+\]/.test(p);
    }, n, { timeout: 180_000 });
  await seite.waitForTimeout(300);
  if (await z.locator('.jp-OutputArea-output[data-mime-type="application/vnd.jupyter.error"], .jp-RenderedText[data-mime-type="application/vnd.jupyter.stderr"]').count()) {
    throw new Error(`Zelle ${n}: ${(await z.locator('.jp-OutputArea').innerText()).slice(-900)}`);
  }
  return (await z.locator('.jp-OutputArea').innerText().catch(() => '')).trim();
};

await pruefe('Startseite und Links für Moodle', async () => {
  const seite = await kontext.newPage();
  await seite.goto(basis + PFAD);
  gleich(await seite.locator('a.knopf').first().getAttribute('href'), 'lab/index.html', 'Startknopf');
  await seite.goto(basis + PFAD + 'moodle.html');
  gleich(await seite.locator('#url').inputValue(), `${basis}${PFAD}lab/index.html`, 'Link');
  for (const name of ['Datenschutz', 'Lizenzen', 'Impressum']) {
    await seite.click(`footer >> text=${name}`);
    gleich(await seite.locator('h1').innerText(), name, 'Seite');
  }
  await seite.goto(basis + PFAD + 'lab/index.html?ansicht=einfach');
  await seite.locator('#binf-mehr').waitFor({ timeout: 60_000 });
  const [impressum] = await Promise.all([kontext.waitForEvent('page'), mehr(seite, 'Impressum und Datenschutz')]);
  await impressum.waitForLoadState();
  gleich(await impressum.locator('h1').innerText(), 'Impressum', 'aus der Umgebung');
  await impressum.close();
  await seite.close();
});

await pruefe('Klick in Moodle öffnet das Notebook', async () => {
  const moodle = await kontext.newPage();
  await moodle.goto(basis + '/moodle');
  const [seite] = await Promise.all([kontext.waitForEvent('page'), moodle.click('#a')]);
  await zelle(seite, 0).waitFor({ timeout: 60_000 });
  gleich(await ausfuehren(seite, 0), 'Fläche: 16.0 m²', 'Ausgabe');
  await seite.close();
  await moodle.close();
});

// Notebooks unter tests/material hochladen, wie Studierende es über die Dateiliste tun.
const hochladen = async dateien => {
  const seite = await oeffnen('');
  const [wahl] = await Promise.all([
    seite.waitForEvent('filechooser'),
    seite.locator('.jp-FileBrowser jp-button:has(svg[data-icon="ui-components:file-upload"])').first().click()
  ]);
  await wahl.setFiles(dateien.map(d => join('tests/material', d)));
  const nb = dateien[0].split('/').pop();
  await seite.locator('.jp-DirListing-item', { hasText: nb }).dblclick();
  await zelle(seite, 0).waitFor({ timeout: 30_000 });
  return seite;
};
for (const [datei, eingaben, danach] of [
  ['kurs/Eingabe.ipynb', { 0: ['Stütze', '98.1'] }],
  ['kurs/Regler.ipynb', {}, '.widget-slider, .jupyter-widgets'],
  ['kurs/Punktwolken.ipynb', {}, '.js-plotly-plot'],
  ['Pakete.ipynb', {}, '.tkf button.el']
]) {
  await pruefe(`${datei} läuft durch`, async () => {
    const seite = await hochladen([datei]);
    const zellen = JSON.parse(readFileSync(join('tests/material', datei))).cells.filter(z => z.cell_type === 'code');
    for (let i = 0; i < zellen.length; i++) await ausfuehren(seite, i, eingaben[i]);
    if (danach) await seite.locator(danach).first().waitFor({ timeout: 30_000 });
    if (datei === 'Pakete.ipynb') {
      await seite.click('.tkf button.el');
      await seite.locator('.tkf .label', { hasText: '1' }).waitFor();
      await seite.locator('.tkf > pre', { hasText: 'Klick 1' }).waitFor();
    }
    await seite.close();
  });
}

const tippen = async (seite, n, text) => {
  await zelle(seite, n).locator('.cm-content').click();
  await seite.keyboard.press('ControlOrMeta+a');
  await seite.keyboard.type(text);
};
const NB = 'Willkommen.ipynb';
let sicherung;

await pruefe('Einfache Ansicht und Expertenansicht', async () => {
  const frisch = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
  const seite = await frisch.newPage();
  await seite.goto(`${basis}${PFAD}lab/index.html`);
  await seite.locator('.binf-start button', { hasText: 'Einführung öffnen' }).click({ timeout: 40_000 });
  const zelle = seite.locator('.jp-Notebook .jp-CodeCell').first();
  await zelle.locator('.jp-InputPrompt').click();
  await zelle.locator('.jp-OutputArea', { hasText: 'Fläche: 16.0' }).waitFor({ timeout: 60_000 });
  const sichtbar = async (was, soll) => gleich(await seite.locator(was).first().isVisible(), soll, was);
  const einfach = async ja => {
    await sichtbar('#jp-MainMenu', !ja);
    await sichtbar('#jp-main-statusbar', !ja);
    await sichtbar('.jp-NotebookPanel-toolbar', !ja);
    await sichtbar('.binf-notebookleiste', ja);
  };
  await einfach(true);
  gleich(await seite.locator('#binf-marke img').evaluate(i => i.complete && i.naturalWidth > 0), true, 'Logo oben links');
  const ki = seite.locator('#binf-seiten button', { hasText: 'Fragen' });
  await ki.click();
  await seite.locator('#binf-ki-leiste').waitFor();
  const neu = await seite.locator('.binf-rechts button').boundingBox();
  const leiste = await seite.locator('.binf-notebookleiste').boundingBox();
  if (neu.x + neu.width > leiste.x + leiste.width) throw new Error('„Neustart“ ist abgeschnitten');
  await ki.click();
  await seite.locator('#binf-ki-leiste').waitFor({ state: 'hidden' });
  const anzahl = await seite.locator('.jp-Notebook .jp-Cell').count();
  await seite.locator('.binf-notebookleiste button', { hasText: 'Text' }).click();
  gleich(await seite.locator('.jp-Notebook .jp-Cell').count(), anzahl + 1, 'Zellen');
  await seite.waitForTimeout(700); // kürzer aufeinander gilt beides als ein Schritt
  await seite.locator('.jp-Cell.jp-mod-active [data-jp-item-name="delete-cell"]').click();
  await seite.locator('.Toastify button', { hasText: 'Rückgängig' }).click();
  await seite.waitForFunction(n => document.querySelectorAll('.jp-Notebook .jp-Cell').length === n, anzahl + 1);
  await seite.locator('#binf-umschalter').click();
  await einfach(false);
  await seite.reload();
  await seite.locator('#jp-MainMenu').waitFor({ timeout: 40_000 });
  await seite.locator('#binf-umschalter', { hasText: 'Einfache Ansicht' }).click();
  await seite.locator('#jp-MainMenu').waitFor({ state: 'hidden' });
  await frisch.close();
});

await pruefe('Moodle-Link macht das sichtbare Notebook zum aktiven', async () => {
  const frisch = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
  const seite = await frisch.newPage();
  const link = `${basis}${PFAD}lab/index.html?path=${NB}`;
  await seite.goto(link);
  await seite.locator('.jp-Notebook .jp-CodeCell').first().waitFor({ timeout: 40_000 });
  await seite.click('#binf-einfach-links button:has-text("Neues Notebook")');
  await seite.locator('.lm-DockPanel-tabBar .lm-TabBar-tab', { hasText: 'Untitled' }).waitFor();
  await seite.waitForTimeout(3000); // so lange sammelt JupyterLab Änderungen am Arbeitsbereich
  await seite.goto(link);
  await seite.locator('.jp-Notebook:visible .jp-CodeCell').first().waitFor({ timeout: 40_000 });
  await seite.waitForTimeout(1500);
  await mehr(seite, 'zurücksetzen');
  const text = await seite.locator('.jp-Dialog').innerText();
  if (text.includes('Öffne zuerst')) throw new Error(text);
  await frisch.close();
});

// Nachgebildetes GitHub, damit die Prüfung ohne Netz und ohne Anfragelimit läuft
const notebook = text => JSON.stringify({
  cells: [{ cell_type: 'code', id: 'a', metadata: {}, execution_count: null, outputs: [], source: text }],
  metadata: {}, nbformat: 4, nbformat_minor: 5
});
const repo = {
  'README.md': '# Kurs', 'teil 1/Übung.ipynb': notebook('print(6*7)'), 'eigen.py': 'print(1)',
  'aus.py': 'import netz\nprint("Flächen", netz.f())', 'netz.py': 'import trimesh\ndef f(): return len(trimesh.creation.box().faces)'
};
let gesperrt = false;
const githubNachbilden = async k => {
  await k.route('https://api.github.com/repos/hm/**', r => gesperrt ? r.fulfill({ status: 403, json: {} }) : r.fulfill({
    json: { tree: Object.entries(repo).map(([path, t]) => ({ path, type: 'blob', size: t.length, sha: Buffer.from(t).toString('hex') })) }
  }));
  await k.route('https://data.jsdelivr.com/**', r => r.fulfill({
    json: { files: Object.entries(repo).map(([n, t]) => ({ name: `/${n}`, size: t.length, hash: `j${Buffer.from(t).toString('hex')}` })) }
  }));
  await k.route('https://raw.githubusercontent.com/hm/**', r => {
    const inhalt = repo[decodeURIComponent(new URL(r.request().url()).pathname).split('/HEAD/')[1]];
    return inhalt === undefined ? r.fulfill({ status: 404 }) : r.fulfill({ body: inhalt });
  });
};
await githubNachbilden(kontext);
/** Material, das nicht zu den Kursen gehört, kommt erst nach einem Ja. */
const linkErlauben = async seite => {
  const frage = seite.locator('.jp-Dialog', { hasText: 'Material aus diesem Link laden?' });
  await frage.waitFor({ timeout: 60_000 });
  await frage.locator('button', { hasText: 'Laden' }).click();
};

// In Firefox und WebKit gehen Anfragen am nachgebildeten GitHub vorbei, weil der Service Worker sie weiterreicht.
if (name === 'chromium') await pruefe('Git-Repo per Moodle-Link und im Terminal', async () => {
  const seite = await kontext.newPage();
  const link = `${basis}${PFAD}lab/index.html?ansicht=experte&repo=${encodeURIComponent('https://github.com/hm/kurs')}&datei=${encodeURIComponent('teil 1/Übung.ipynb')}`;
  await seite.goto(link);
  await linkErlauben(seite);
  await seite.locator('.jp-Notebook .cm-content', { hasText: 'print(6*7)' }).waitFor({ timeout: 40_000 });
  await seite.locator('button', { hasText: /^Terminal$/ }).click();
  const ausgabe = seite.locator('.binf-terminal pre');
  const befehl = async text => {
    const vorher = (await ausgabe.innerText()).length;
    await seite.locator('.binf-terminal input').fill(text);
    await seite.locator('.binf-terminal input').press('Enter');
    await seite.waitForFunction(
      n => document.querySelector('.binf-terminal pre').innerText.length > n && /\$/.test(document.querySelector('.binf-terminal > div > span').textContent),
      vorher, { timeout: 60_000 });
    return (await ausgabe.innerText()).slice(vorher);
  };
  const enthaelt = async (text, soll) => {
    const ist = await befehl(text);
    if (!ist.includes(soll)) throw new Error(`${text}: erwartet ${soll}, bekommen ${ist}`);
  };
  await befehl('cd kurs');
  await enthaelt('git status', 'nichts geändert');
  await enthaelt('python aus.py', 'Flächen 12');
  await befehl('rm eigen.py');
  await befehl('cp README.md eigen.py');
  repo['eigen.py'] = 'print(2)';
  repo['README.md'] = '# Neu';
  await enthaelt('git pull', '2 Dateien aktualisiert');
  await enthaelt('cat README.md', '# Neu');
  await enthaelt('cat eigen.py', '# Kurs');
  await enthaelt('cat eigen_neu.py', 'print(2)');
  gesperrt = true; // Anfragelimit erreicht: gleiche Dateien, andere Kennungen
  await enthaelt('git pull', 'neuesten Stand');
  gesperrt = false;

  // Dasselbe Repo noch einmal: kein zweiter Ordner, auch bei anderer Schreibweise und anderem Namen
  await befehl('cd ..');
  await enthaelt('git clone https://GitHub.com/HM/Kurs.git zweiter', 'liegt schon im Ordner „kurs“');
  if ((await befehl('ls')).includes('zweiter')) throw new Error('zweiter Ordner angelegt');
  // Kopie aus früheren Fassungen mit eigener Arbeit, dazu im ersten Ordner die Herkunft verloren
  await befehl('mkdir alt');
  await befehl('cp kurs/.binf-git.json alt/.binf-git.json');
  await befehl('cp kurs/README.md alt/README.md');
  await befehl('cp kurs/aus.py alt/notiz.py');
  await befehl('cp kurs/eigen.py alt/netz.py');
  const vorher = await befehl('ls kurs');
  await seite.goto(link);
  await seite.locator('.Toastify__toast button', { hasText: 'Zusammenführen' }).click({ timeout: 40_000 });
  await seite.locator('.Toastify__toast', { hasText: 'nur noch in „kurs“' }).waitFor();
  await seite.locator('button', { hasText: /^Terminal$/ }).click();
  if (/\balt\b/.test(await befehl('ls'))) throw new Error('Kopie noch da');
  await enthaelt('cat kurs/notiz.py', 'import netz');
  await enthaelt('cat kurs/netz.py', '# Kurs');
  await befehl('rm kurs/notiz.py');
  await befehl('rm kurs/.binf-git.json');
  await seite.goto(link);
  await linkErlauben(seite);
  await seite.locator('.Toastify__toast', { hasText: 'Kursmaterial ist da' }).waitFor({ timeout: 40_000 });
  await seite.locator('button', { hasText: /^Terminal$/ }).click();
  const nachher = await befehl('ls kurs');
  gleich(nachher.replace(/netz_neu\.py\s*/, '').trim(), vorher.trim(), 'Dateien nach verlorener Herkunft');
  await seite.close();

  const frisch = await browser.newContext({ locale: 'de-DE' });
  await githubNachbilden(frisch);
  const tabs = await Promise.all([frisch.newPage(), frisch.newPage()]);
  await Promise.all(tabs.map(t => t.goto(link)));
  for (const t of tabs) await linkErlauben(t);
  for (const t of tabs) await t.locator('.jp-Notebook .cm-content', { hasText: 'print(6*7)' }).waitFor({ timeout: 60_000 });
  gleich(await tabs[0].locator('.jp-DirListing-item', { hasText: '_neu' }).count(), 0, 'Doppeltes aus zwei Tabs');
  await frisch.close();
});

if (name === 'chromium') await pruefe('Fremdes Notebook führt beim Öffnen nichts aus, eigenes bleibt vertraut', async () => {
  const boese = { output_type: 'display_data', metadata: {}, data: { 'text/html': '<b class="probe">da</b><script>window.boese = true</script><img src="x" onerror="window.boese = true">' } };
  const zelle = (id, source, metadata = {}, outputs = []) => ({ cell_type: 'code', id, metadata, execution_count: 1, outputs, source });
  const heft = (cells, metadata = {}) => JSON.stringify({ cells, metadata, nbformat: 4, nbformat_minor: 5 });
  repo['fremd.ipynb'] = heft([zelle('a', '1', { trusted: true }, [boese])]);
  const schritt = titel => ({ art: 'erklaeren', titel });
  repo['lektion.ipynb'] = heft(
    [zelle('a', 'open("/drive/gelaufen.txt", "w").write("x")', { binf_lektion: { schritt: 0 } }), zelle('b', '2', { binf_lektion: { schritt: 1 } })],
    { binf_lektion: { titel: 'L', ziele: [], quelle: 'x', fassung: '1', schritte: [schritt('Eins'), schritt('Zwei')], schritt: 1, vorhersagen: {}, geschafft: [] } }
  );
  const frisch = await browser.newContext({ locale: 'de-DE' });
  await githubNachbilden(frisch);
  await frisch.route(`${basis}${PFAD}jupyter-lite.json`, async r => {
    const inhalt = await (await r.fetch()).json();
    inhalt['jupyter-config-data'].exposeAppInBrowser = true;
    return r.fulfill({ json: inhalt });
  });
  const seite = await frisch.newPage();
  const link = datei => `${basis}${PFAD}lab/index.html?ansicht=experte&repo=${encodeURIComponent('https://github.com/hm/kurs')}&datei=${datei}`;
  const da = (s, text) => s.locator(`.jp-Notebook:visible ${text}`).first().waitFor({ timeout: 60_000 });
  const harmlos = async (s, wo) => {
    await s.waitForTimeout(1500);
    gleich(await s.evaluate(() => window.boese), undefined, wo);
  };
  await seite.goto(link('fremd.ipynb'));
  await linkErlauben(seite);
  await da(seite, '.probe');
  await harmlos(seite, 'aus einem Repo');
  // Dieselbe Datei hochgeladen und in der Notebook-Ansicht geöffnet
  await seite.evaluate(async t => {
    await window.jupyterapp.serviceManager.contents.save('hoch.ipynb', { type: 'file', format: 'base64', content: btoa(t) });
  }, repo['fremd.ipynb']);
  const zweite = await frisch.newPage();
  await zweite.goto(`${basis}${PFAD}notebooks/index.html?path=hoch.ipynb`);
  await da(zweite, '.probe');
  await harmlos(zweite, 'hochgeladen');
  await zweite.close();
  // Nach eigenem Ausführen und Speichern gilt das Notebook in diesem Browser als vertraut.
  const eigen = heft([zelle('a', 'from IPython.display import HTML\nHTML("<b class=\\"selbst\\">da</b><script>window.eigenes = true</script>")')]);
  await seite.evaluate(async t => {
    const { serviceManager, commands } = window.jupyterapp;
    await serviceManager.contents.save('eigen.ipynb', { type: 'file', format: 'base64', content: btoa(t) });
    await commands.execute('docmanager:open', { path: 'eigen.ipynb' });
  }, eigen);
  await seite.locator('.jp-Notebook:visible .cm-content', { hasText: 'selbst' }).click();
  await seite.keyboard.press('Shift+Enter');
  await da(seite, '.selbst');
  await seite.evaluate(() => window.jupyterapp.commands.execute('docmanager:save'));
  await seite.goto(`${basis}${PFAD}lab/index.html?ansicht=experte&path=eigen.ipynb`);
  await da(seite, '.selbst');
  await seite.waitForFunction(() => window.eigenes, null, { timeout: 5000 });
  // Eine fremde Lektion, die mittendrin beginnt, fragt vor dem Ausführen.
  await seite.goto(link('lektion.ipynb'));
  const frage = seite.locator('.Toastify__toast', { hasText: 'nicht in diesem Browser begonnen' });
  await frage.waitFor({ timeout: 60_000 });
  const gelaufen = () => seite.evaluate(() => window.jupyterapp.serviceManager.contents.get('gelaufen.txt').then(() => true, () => false));
  await seite.waitForTimeout(1500);
  gleich(await gelaufen(), false, 'Code ohne Zustimmung gelaufen');
  await frage.locator('button', { hasText: 'Ja, ausführen' }).click();
  await seite.waitForTimeout(3000);
  delete repo['fremd.ipynb'];
  delete repo['lektion.ipynb'];
  await frisch.close();
});

const echteKurse = JSON.parse(readFileSync(new URL('../kurse.json', import.meta.url), 'utf8'));

await pruefe('Kurs lädt nicht: Meldung statt endlosem Warten, weiter mit ZIP', async () => {
  const frisch = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
  const seite = await frisch.newPage();
  let tot = true;
  const start = 'teil/eins.ipynb';
  const kurs = { [start]: notebook('print("aus dem ZIP")'), 'daten.csv': 'a;b' };
  await frisch.route('**/kurse.json', r => r.fulfill({
    json: {
      hinweise: { 'gitlab.lrz.de': { ...echteKurse.hinweise['gitlab.lrz.de'], aktuell: { bis: '2000-01-01', text: 'Längst vorbei.' } } },
      kurse: [{ id: 'probe', name: 'Probekurs', beschreibung: 'Zum Testen', repo: 'https://gitlab.lrz.de/hm/probe', start }]
    }
  }));
  await frisch.route('https://gitlab.lrz.de/**', r => {
    if (tot) return new Promise(() => {}); // antwortet nie
    const url = new URL(r.request().url());
    return url.pathname.endsWith('/tree')
      ? r.fulfill({ json: Object.keys(kurs).map(path => ({ path, type: 'blob', id: `${kurs[path].length}` })) })
      : r.fulfill({ body: kurs[decodeURIComponent(url.pathname.split('/files/')[1].replace(/\/raw$/, ''))] });
  });
  await seite.goto(`${basis}${PFAD}lab/index.html`);
  await seite.locator('.binf-start button', { hasText: 'Kurs laden' }).click({ timeout: 40_000 });
  await seite.locator('.Toastify__toast', { hasText: 'dauert länger als sonst' }).waitFor({ timeout: 9000 });
  const dialog = seite.locator('.jp-Dialog');
  await dialog.locator('text=/LRZ-\u2060?GitLab antwortet nicht/').waitFor({ timeout: 10_000 });
  await dialog.locator('p', { hasText: 'eduVPN' }).waitFor();
  gleich(await dialog.locator('text=Längst vorbei').count(), 0, 'abgelaufener Hinweis');
  await seite.locator('.Toastify__toast', { hasText: 'Probekurs' }).waitFor({ state: 'detached', timeout: 5000 });
  // Geführte Fehlersuche, danach geht es über die Kurskarte weiter
  await dialog.locator('button', { hasText: 'Fehler suchen' }).click();
  await seite.locator('.binf-hilfe-schritt').first().waitFor({ timeout: 30_000 });
  await seite.locator('.binf-start button', { hasText: 'Kurs laden' }).click();
  await dialog.locator('p', { hasText: 'eduVPN' }).waitFor({ timeout: 20_000 });
  // Fremdes ZIP wird abgelehnt, das richtige landet im Kursordner
  const zip = dateien => Buffer.from(zipSync(Object.fromEntries(Object.entries(dateien).map(([p, t]) => [p, strToU8(t)]))));
  const oeffne = async (dateiname, dateien) => {
    const [wahl] = await Promise.all([seite.waitForEvent('filechooser'), dialog.locator('button', { hasText: 'ZIP öffnen' }).click()]);
    await wahl.setFiles({ name: dateiname, mimeType: 'application/zip', buffer: zip(dateien) });
  };
  await oeffne('fremd.zip', { 'anderes/x.txt': 'x' });
  await dialog.locator('text=nicht das Material').waitFor();
  await oeffne('probe-main.zip', Object.fromEntries(Object.entries(kurs).map(([p, t]) => [`probe-main/${p}`, t])));
  await seite.locator('.jp-Notebook:visible .cm-content', { hasText: 'aus dem ZIP' }).waitFor({ timeout: 20_000 });
  // Der Server ist wieder da: gleicher Ordner, neue Fassung, keine zweite Kopie
  await seite.waitForTimeout(3000); // JupyterLab merkt sich offene Tabs verzögert
  tot = false;
  kurs[start] = notebook('print("vom Server")');
  await seite.addInitScript(() => { const jetzt = Date.now; Date.now = () => jetzt() + 11 * 60_000; });
  await seite.reload();
  await seite.locator('.jp-Notebook:visible .cm-content', { hasText: 'vom Server' }).waitFor({ timeout: 40_000 });
  gleich(await seite.locator('.jp-DirListing-item', { hasText: '_neu' }).count(), 0, 'doppelte Fassung');
  await frisch.close();
});

await pruefe('Kurs mit Link aus Moodle: verschlüsseln, öffnen, aktualisieren', async () => {
  const start = 'teil/eins.ipynb';
  const repo = 'https://gitlab.lrz.de/hm/probe';
  const zip = stand => Buffer.from(zipSync({
    [`probe-main/${start}`]: strToU8(notebook(`print("${stand}")`)), 'probe-main/daten.csv': strToU8('a;b')
  }));
  let paket = null;
  const kontext = async () => {
    const k = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
    await k.route('**/kurse.json', r => r.fulfill({
      json: { hinweise: echteKurse.hinweise, kurse: [{ id: 'probe', name: 'Probekurs', beschreibung: 'Zum Testen', repo, start, paket: true }] }
    }));
    await k.route('**/kurse/probe.binf', r => r.fulfill({ body: paket }));
    await k.route('https://gitlab.lrz.de/**', () => { throw new Error('GitLab wird hier nicht gebraucht'); });
    return k;
  };
  const lehrend = await kontext();
  const werkzeug = await lehrend.newPage();
  await werkzeug.goto(`${basis}${PFAD}kurspaket.html`);
  const verschluesseln = async stand => {
    await werkzeug.locator('#zip').setInputFiles({ name: 'probe-main.zip', mimeType: 'application/zip', buffer: zip(stand) });
    const [datei] = await Promise.all([werkzeug.waitForEvent('download'), werkzeug.click('#los')]);
    gleich(datei.suggestedFilename(), 'probe.binf', 'Dateiname');
    paket = readFileSync(await datei.path());
    gleich(paket.includes('daten.csv'), false, 'lesbarer Inhalt');
    await werkzeug.locator('#fertig').waitFor();
    return werkzeug.inputValue('#url');
  };
  const link = await verschluesseln('alt');

  const studi = await kontext();
  const seite = await studi.newPage();
  const code = text => seite.locator('.jp-Notebook:visible .cm-content', { hasText: text });
  // Ohne Link fragt die Startseite danach, ein abgeschnittener Link fällt auf
  await seite.goto(`${basis}${PFAD}lab/index.html`);
  await seite.locator('.binf-start button', { hasText: 'Kurs laden' }).click({ timeout: 40_000 });
  const dialog = seite.locator('.jp-Dialog');
  await dialog.locator('input').fill(link.slice(0, -5));
  await dialog.locator('button', { hasText: 'Öffnen' }).click();
  await dialog.locator('text=nicht der ganze Link').waitFor();
  await dialog.locator('button', { hasText: 'Schließen' }).click();
  await dialog.waitFor({ state: 'detached' });
  // Ein Klick in Moodle genügt, der Schlüssel verschwindet aus der Adresszeile
  await seite.goto('about:blank');
  await seite.goto(link);
  await code('print("alt")').waitFor({ timeout: 40_000 });
  gleich(seite.url().includes('schluessel'), false, 'Schlüssel in der Adresse');
  await seite.waitForTimeout(3000);
  // Neue Fassung mit demselben Link
  gleich(await verschluesseln('neu'), link, 'Link');
  await seite.addInitScript(() => { const jetzt = Date.now; Date.now = () => jetzt() + 11 * 60_000; });
  await seite.reload();
  await code('print("neu")').waitFor({ timeout: 40_000 });
  // Neuer Link: Der alte öffnet nichts mehr
  await werkzeug.fill('#link', '');
  gleich((await verschluesseln('geheim')) === link, false, 'neuer Link');
  const fremd = await kontext();
  const andere = await fremd.newPage();
  await andere.goto(link);
  await andere.locator('.jp-Dialog', { hasText: 'gilt nicht mehr' }).waitFor({ timeout: 40_000 });
  await Promise.all([lehrend, studi, fremd].map(k => k.close()));
});

await pruefe('Kurs wählen, bearbeiten und aktualisieren', async () => {
  const frisch = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
  const seite = await frisch.newPage();
  // Nachgebildetes GitLab. Die Größe einer Datei steht dort nur in der Antwort.
  const kurs = {
    'README.md': '# Kurs', 'teil/eins.ipynb': notebook('print("alt")'), 'teil/zwei.ipynb': notebook('zwei = 2'),
    'gross.xml': 'x'.repeat(6e6), 'riesig.xml': 'riesig'
  };
  await frisch.route('**/kurse.json', r => r.fulfill({
    json: {
      anmeldung: { 'gitlab.lrz.de': 'app1' },
      hinweise: echteKurse.hinweise,
      kurse: [{ id: 'probe', name: 'Probekurs', beschreibung: 'Zum Testen', repo: 'https://gitlab.lrz.de/hm/probe', start: 'teil/eins.ipynb' }]
    }
  }));
  // Nachgebildete Anmeldung mit PKCE. Beim Erneuern wird der alte Schlüssel ungültig.
  let token = null, aufgabe = '', erneuert = 0;
  await frisch.route('https://gitlab.lrz.de/oauth/authorize**', r => {
    const s = new URL(r.request().url()).searchParams;
    gleich(s.get('scope'), 'read_api', 'Rechte');
    aufgabe = s.get('code_challenge');
    return r.fulfill({ status: 302, headers: { Location: `${s.get('redirect_uri')}?code=c1&state=${s.get('state')}` } });
  });
  await frisch.route('https://gitlab.lrz.de/oauth/token', r => {
    const s = new URLSearchParams(r.request().postData());
    if (s.get('grant_type') === 'refresh_token') {
      if (s.get('refresh_token') !== `r${token}`) return r.fulfill({ status: 400, json: { error: 'invalid_grant' } });
      erneuert++;
    } else {
      gleich(createHash('sha256').update(s.get('code_verifier')).digest('base64url'), aufgabe, 'PKCE');
    }
    token = `t${erneuert}`;
    return r.fulfill({ json: { access_token: token, refresh_token: `r${token}`, expires_in: 600 } });
  });
  await frisch.route('https://gitlab.lrz.de/api/v4/projects/hm%2Fprobe/repository/**', r => {
    const url = new URL(r.request().url());
    if (r.request().headers().authorization !== `Bearer ${token}`) return r.fulfill({ status: 404, json: { message: '404 Project Not Found' } });
    if (url.pathname.endsWith('/tree')) {
      return r.fulfill({ json: Object.entries(kurs).map(([path, t]) => ({ path, type: 'blob', id: `${t.length}-${Buffer.from(t.slice(0, 400)).toString('hex')}` })) });
    }
    const pfad = decodeURIComponent(url.pathname.split('/files/')[1].replace(/\/raw$/, ''));
    return r.fulfill({ body: kurs[pfad], headers: pfad === 'riesig.xml' ? { 'Content-Length': String(9e7) } : {} });
  });
  await seite.goto(`${basis}${PFAD}lab/index.html`);
  await seite.locator('.binf-start button', { hasText: 'Kurs laden' }).click({ timeout: 40_000 });
  await seite.locator('.jp-Dialog li', { hasText: /hm-\u2060?abcd12ef/ }).waitFor();
  await seite.locator('.jp-Dialog button', { hasText: 'Anmelden' }).click();
  const code = seite.locator('.jp-Notebook:visible .jp-CodeCell .cm-content').first();
  await seite.locator('.jp-Notebook:visible .cm-content', { hasText: 'print("alt")' }).waitFor({ timeout: 30_000 });
  await seite.locator('.jp-DirListing-item', { hasText: 'gross.xml' }).waitFor({ timeout: 20_000 });
  gleich(await seite.locator('.jp-DirListing-item', { hasText: 'riesig.xml' }).count(), 0, 'zu große Datei');
  // Zweites Notebook bearbeiten, das erste nur geöffnet lassen
  await seite.locator('.jp-DirListing-item', { hasText: 'teil' }).dblclick();
  await seite.locator('.jp-DirListing-item', { hasText: 'zwei.ipynb' }).dblclick();
  await seite.locator('.jp-Notebook:visible .cm-content', { hasText: 'zwei = 2' }).waitFor();
  await code.click();
  await seite.keyboard.press('ControlOrMeta+a');
  await seite.keyboard.type('meins = 3');
  await seite.keyboard.press('ControlOrMeta+s');
  await seite.waitForTimeout(3000);
  kurs['teil/eins.ipynb'] = notebook('print("neu")');
  kurs['teil/zwei.ipynb'] = notebook('zwei = 22');
  // Als wäre die letzte Prüfung länger als zehn Minuten her
  await seite.addInitScript(() => { const jetzt = Date.now; Date.now = () => jetzt() + 11 * 60_000; });
  await seite.reload();
  await seite.locator('.Toastify__toast', { hasText: 'zwei_neu.ipynb' }).waitFor({ timeout: 40_000 });
  await seite.locator('.lm-DockPanel-tabBar .lm-TabBar-tab', { hasText: 'zwei.ipynb' }).click();
  await seite.locator('.jp-Notebook:visible .cm-content', { hasText: 'meins = 3' }).waitFor();
  await seite.locator('.lm-DockPanel-tabBar .lm-TabBar-tab', { hasText: 'eins.ipynb' }).click();
  await seite.locator('.jp-Notebook:visible .cm-content', { hasText: 'print("neu")' }).waitFor();
  gleich(erneuert, 1, 'Schlüssel erneuert');
  await mehr(seite, 'abmelden');
  await seite.locator('.Toastify__toast', { hasText: 'abgemeldet' }).waitFor();
  gleich(await seite.evaluate(() => localStorage.getItem('binfbench-gitlab')), '{}', 'gespeicherter Zugang');
  await frisch.close();
});

await pruefe('Eigene Änderungen überstehen das Neuladen', async () => {
  let seite = await oeffnen(NB);
  await tippen(seite, 1, 'mein_stand = 42');
  await seite.keyboard.press('ControlOrMeta+s');
  await seite.waitForTimeout(1500);
  await seite.close();
  seite = await oeffnen(NB);
  // Der Editor füllt sich erst kurz nach dem Aufbau der Zelle.
  await zelle(seite, 1).locator('.cm-content', { hasText: /^mein_stand = 42$/ }).waitFor({ timeout: 10_000 });
  const [laden] = await Promise.all([
    seite.waitForEvent('download'),
    seite.click('#binf-leiste button:text-is("Sichern")')
  ]);
  sicherung = `test-results/${name}-sicherung.zip`;
  await laden.saveAs(sicherung);
  await seite.close();
});

await pruefe('Neue Version: Hinweis, sichern und neu laden', async () => {
  const frisch = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
  const seite = await frisch.newPage();
  const fragen = [];
  seite.on('dialog', d => (fragen.push(d.type()), d.accept()));
  let online = null;
  await frisch.route('**/version.json', async r => {
    const echt = await (await r.fetch()).json();
    return r.fulfill({ json: { ...echt, version: online ?? echt.version } });
  });
  // Moodle-Link auf ein Notebook, gearbeitet wird aber in einem anderen
  await seite.goto(`${basis}${PFAD}lab/index.html?path=Willkommen.ipynb`);
  await seite.locator('.jp-Notebook:visible').waitFor({ timeout: 60_000 });
  await seite.locator('#binf-einfach-links button', { hasText: 'Neues Notebook' }).click();
  const zelle = seite.locator('.jp-Notebook:visible .jp-CodeCell .cm-content').first();
  await seite.locator('.lm-TabBar-tab.jp-mod-current', { hasText: /Unbenannt|Untitled/ }).waitFor();
  gleich(await seite.locator('#binf-version').isVisible(), false, 'Knopf ohne neue Version');
  online = 'neu';
  await seite.evaluate(() => {
    const jetzt = Date.now;
    Date.now = () => jetzt() + 11 * 60_000;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await seite.locator('#binf-version button').waitFor();
  await zelle.click();
  await seite.keyboard.type('ungesichert = 7');
  await seite.click('#binf-version button');
  await seite.locator('.jp-Dialog', { hasText: 'Variablen sind dann leer' }).locator('button', { hasText: 'Später' }).click();
  await seite.click('#binf-version button');
  online = null; // nach dem Neuladen läuft die neue Fassung
  await Promise.all([seite.waitForEvent('load'), seite.locator('.jp-Dialog button', { hasText: 'Speichern und laden' }).click()]);
  await seite.locator('.jp-Notebook:visible .cm-content', { hasText: 'ungesichert = 7' }).waitFor({ timeout: 60_000 });
  gleich(await seite.locator('.lm-DockPanel-tabBar .lm-TabBar-tab', { hasText: 'Willkommen' }).count(), 1, 'zweites Dokument');
  gleich(await seite.locator('#binf-version').isVisible(), false, 'Knopf nach dem Laden');
  gleich(fragen.length, 0, 'Rückfragen des Browsers');
  await frisch.close();
});

await pruefe('Ring zeigt rechnende und wartende Zellen, Anhalten geht', async () => {
  const seite = await oeffnen(NB);
  await tippen(seite, 1, 'while True: pass');
  await tippen(seite, 2, '1 + 1');
  const lauf = stand => seite.locator(`.binf-lauf[data-stand="${stand}"]`);
  await zelle(seite, 1).locator('.cm-content').click();
  await seite.keyboard.press('Shift+Enter');
  await zelle(seite, 2).locator('.cm-content').click();
  await seite.keyboard.press('Shift+Enter');
  await lauf('rechnet').waitFor({ timeout: 60_000 });
  await lauf('wartet').waitFor();
  await seite.locator('.binf-lauf-zeit', { hasText: /^3 s$/ }).waitFor();
  gleich(await lauf('rechnet').count(), 1, 'rechnende Zellen');
  if (process.env.BILD) await seite.screenshot({ path: process.env.BILD });
  await lauf('rechnet').locator('button').click();
  await seite.locator('.jp-Dialog button', { hasText: 'Anhalten' }).click();
  await seite.waitForFunction(() => !document.querySelector('.binf-lauf'), null, { timeout: 30_000 });
  await tippen(seite, 2, '20 + 3');
  await seite.keyboard.press('Shift+Enter');
  await seite.locator('.jp-OutputArea-output', { hasText: /^\s*23\s*$/ }).waitFor({ timeout: 60_000 });
  await seite.close();
});

await pruefe('Zurücksetzen holt die Kursfassung und behält eine Kopie', async () => {
  const seite = await oeffnen(NB);
  await seite.click('#binf-leiste button:text-is("Zurücksetzen")');
  await seite.click('.jp-Dialog button:has-text("Zurücksetzen")');
  await seite.waitForFunction(() => !document.querySelector('.jp-Notebook')?.innerText.includes('mein_stand'), null, { timeout: 15_000 });
  await seite.click('.jp-BreadCrumbs-home'); // die Dateiliste steht noch im zuletzt geöffneten Ordner
  await seite.locator('.jp-DirListing-item', { hasText: /Willkommen_\d{4}/ }).first().waitFor({ timeout: 15_000, state: 'attached' });
  await seite.close();
});

await pruefe('Sicherung lässt sich in einem frischen Browser laden', async () => {
  const frisch = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
  const seite = await frisch.newPage();
  await seite.goto(`${basis}${PFAD}lab/index.html?path=${encodeURIComponent(NB)}`);
  await zelle(seite, 1).waitFor({ timeout: 60_000 });
  const [wahl] = await Promise.all([seite.waitForEvent('filechooser'), mehr(seite, 'Sicherung laden')]);
  await wahl.setFiles(sicherung);
  await seite.waitForFunction(() => document.querySelector('.jp-Notebook')?.innerText.includes('mein_stand'), null, { timeout: 15_000 });
  await frisch.close();
});

if (name === 'chromium') {
  await pruefe('Verbundener Ordner bekommt Änderungen und wird eingelesen', async () => {
    // Den Auswahldialog kann kein Test bedienen, deshalb steht hier ein Ordner im Browserspeicher.
    const frisch = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
    const seite = await frisch.newPage();
    await seite.addInitScript(() => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Test', { create: true });
    });
    await seite.goto(`${basis}${PFAD}lab/index.html?path=${encodeURIComponent(NB)}`);
    await zelle(seite, 1).waitFor({ timeout: 60_000 });
    await seite.evaluate(async () => {
      let o = await window.showDirectoryPicker();
      o = await o.getDirectoryHandle('BINF-Bench', { create: true });
      const s = await (await o.getFileHandle('von_zuhause.py', { create: true })).createWritable();
      await s.write('x = 1\n');
      await s.close();
    });
    await mehr(seite, 'verbinden');
    await seite.locator('#binf-leiste button:text-is("Ordner verbunden")').waitFor({ timeout: 20_000 });
    await tippen(seite, 1, 'im_ordner = 7');
    await seite.keyboard.press('ControlOrMeta+s');
    const lesen = pfad => seite.evaluate(async p => {
      let o = await (await window.showDirectoryPicker()).getDirectoryHandle('BINF-Bench');
      const teile = p.split('/');
      const letzter = teile.pop();
      try {
        for (const t of teile) o = await o.getDirectoryHandle(t);
        return await (await (await o.getFileHandle(letzter)).getFile()).text();
      } catch { return ''; }
    }, pfad);
    for (let i = 0; !(await lesen(NB)).includes('im_ordner = 7'); i++) {
      if (i > 20) throw new Error('Änderung kam nicht im Ordner an');
      await seite.waitForTimeout(500);
    }
    gleich(await lesen('gibt_es_nicht.ipynb'), '', 'fehlende Datei');
    const inhalt = await seite.evaluate(() => fetch('about:blank').catch(() => null).then(() => new Promise(r => {
      const o = indexedDB.open('binfbench-inhalte');
      o.onsuccess = () => {
        const db = o.result;
        const q = db.transaction('files').objectStore('files').getAllKeys();
        q.onsuccess = () => r(q.result);
      };
    })));
    if (!inhalt.includes('von_zuhause.py')) throw new Error(`Datei aus dem Ordner fehlt: ${inhalt}`);
    await frisch.close();
  });

  await pruefe('Zweiter Computer mit demselben Ordner', async () => {
    const computer = async () => {
      const k = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
      await k.route(`${basis}${PFAD}jupyter-lite.json`, async r => {
        const inhalt = await (await r.fetch()).json();
        inhalt['jupyter-config-data'].exposeAppInBrowser = true;
        return r.fulfill({ json: inhalt });
      });
      const seite = await k.newPage();
      await seite.addInitScript(() => {
        window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Abgleich', { create: true });
      });
      await seite.goto(`${basis}${PFAD}lab/index.html`);
      await seite.locator('.binf-start').waitFor({ timeout: 60_000 });
      return { k, seite };
    };
    // Steht für ein Abgleichprogramm: überträgt eine Datei von einem Computer auf den anderen.
    const aussen = (seite, pfad, text) => seite.evaluate(async ([p, t]) => {
      const o = await (await window.showDirectoryPicker()).getDirectoryHandle('BINF-Bench', { create: true });
      if (t !== undefined) {
        const s = await (await o.getFileHandle(p, { create: true })).createWritable();
        await s.write(t);
        await s.close();
      }
      return o.getFileHandle(p).then(g => g.getFile()).then(d => d.text(), () => '');
    }, [pfad, text]);
    const innen = (seite, pfad, text) => seite.evaluate(async ([p, t]) => {
      const c = window.jupyterapp.serviceManager.contents;
      if (t !== undefined) await c.save(p, { name: p, path: p, type: 'file', format: 'text', content: t });
      return (await c.get(p, { content: true })).content;
    }, [pfad, text]);
    const bis = async (was, soll) => {
      for (let i = 0; (await was().catch(() => '')) !== soll; i++) {
        if (i > 30) throw new Error(`erwartet: ${soll}, da: ${await was()}`);
        await new Promise(f => setTimeout(f, 300));
      }
    };
    const verbunden = seite => seite.locator('.Toastify__toast', { hasText: 'Verbunden.' }).waitFor({ timeout: 20_000 });
    const a = await computer();
    const b = await computer();
    await innen(a.seite, 'meins.py', 'x = 1\n');
    await mehr(a.seite, 'Ordner auf diesem Rechner verbinden');
    await verbunden(a.seite);
    await bis(() => aussen(a.seite, 'meins.py'), 'x = 1\n');

    await aussen(b.seite, 'meins.py', 'x = 1\n');
    await mehr(b.seite, 'Ordner auf diesem Rechner verbinden');
    await verbunden(b.seite);
    gleich(await innen(b.seite, 'meins.py'), 'x = 1\n', 'zweiter Computer');
    await innen(b.seite, 'meins.py', 'x = 2\n');
    await bis(() => aussen(b.seite, 'meins.py'), 'x = 2\n');

    // Zurück am ersten Computer: Dort hat niemand etwas geändert, also kommt der neue Stand ohne Rückfrage.
    await a.seite.goto('about:blank');
    const hilfsseite = await a.k.newPage();
    await hilfsseite.goto(`${basis}${PFAD}impressum.html`);
    await hilfsseite.evaluate(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Abgleich'); });
    await aussen(hilfsseite, 'meins.py', 'x = 2\n');
    await a.seite.goto(`${basis}${PFAD}lab/index.html`);
    await verbunden(a.seite);
    gleich(await innen(a.seite, 'meins.py'), 'x = 2\n', 'erster Computer');

    // Das Programm fasst nur den Zeitstempel an: keine zweite Fassung
    await aussen(a.seite, 'meins.py', 'x = 2\n');
    await innen(a.seite, 'meins.py', 'x = 3\n');
    await bis(() => aussen(a.seite, 'meins.py'), 'x = 3\n');

    // Beide Seiten geändert, während die Bench offen ist: Der fremde Stand bleibt unberührt.
    await aussen(a.seite, 'meins.py', 'x = 4\n');
    await innen(a.seite, 'meins.py', 'x = 5\n');
    await a.seite.waitForTimeout(4000);
    if (await a.seite.evaluate(() => /onedrive/i.test(document.body.innerText))) throw new Error('OneDrive steht noch in der Oberfläche');
    gleich(await aussen(a.seite, 'meins.py'), 'x = 4\n', 'fremder Stand');
    const namen = await a.seite.evaluate(async () => {
      const o = await (await window.showDirectoryPicker()).getDirectoryHandle('BINF-Bench');
      const alle = [];
      for await (const n of o.keys()) alle.push(n);
      return alle;
    });
    gleich(namen.filter(n => /^meins_Browser_/.test(n)).length, 1, 'zweite Fassung');
    // Nach dem Neuladen fragt die Bench, welcher Stand gelten soll.
    await a.seite.reload();
    await a.seite.locator('.jp-Dialog', { hasText: 'Welcher Stand soll gelten?' }).waitFor({ timeout: 60_000 });
    await a.k.close();
    await b.k.close();
  });
}

await pruefe('Notebook-Ansicht läuft', async () => {
  const seite = await oeffnen('Willkommen.ipynb', 'notebooks');
  gleich(await ausfuehren(seite, 0), 'Fläche: 16.0 m²', 'Ausgabe');
  await seite.close();
});

console.log(`Fremde Server: ${[...fremd].join(', ') || 'keine'}`);
await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
