// Prüft Knopf, Fenster und Bild im Browser: node tests/feedback.spec.mjs [chromium|firefox|webkit] [dist] [Titel]
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
const wurzel = resolve(dist);
const ZIEL = 'https://feedback.test/';
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const url = new URL(anfrage.url, 'http://x');
  const datei = normalize(join(wurzel, decodeURIComponent(url.pathname)));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) {
    antwort.statusCode = 404;
    return antwort.end();
  }
  antwort.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  if (url.pathname === '/jupyter-lite.json') {
    const inhalt = JSON.parse(readFileSync(datei, 'utf8'));
    inhalt['jupyter-config-data'].binfFeedback = anfrage.headers.cookie?.includes('ohne') ? '' : ZIEL;
    return antwort.end(JSON.stringify(inhalt));
  }
  createReadStream(datei).pipe(antwort);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}`;
const kontrast = readFileSync(new URL('kontrast.js', import.meta.url), 'utf8');
mkdirSync('test-results', { recursive: true });

const browser = await playwright[name].launch();
let fehler = 0;
const wahr = (bedingung, was) => {
  if (!bedingung) throw new Error(was);
};
const pruefe = async (titel, tun, { adresse = '/lab/index.html?path=Willkommen.ipynb', bereit = '.jp-Notebook .jp-CodeCell', status = [201], cookie = '', ...rest } = {}) => {
  if (!titel.includes(nur)) return;
  const kontext = await browser.newContext({ locale: 'de-DE', viewport: { width: 1360, height: 850 }, serviceWorkers: 'block', ...rest });
  if (cookie) await kontext.addCookies([{ name: cookie, value: '1', url: basis }]);
  const post = [];
  await kontext.route(url => url.host !== new URL(basis).host, r => {
    const kopf = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (r.request().url() !== ZIEL) return r.abort();
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: kopf });
    post.push(r.request().postDataJSON());
    const s = status[Math.min(post.length, status.length) - 1];
    return s ? r.fulfill({ status: s, headers: kopf }) : r.abort();
  });
  const seite = await kontext.newPage();
  const abstuerze = [];
  seite.on('pageerror', e => e.message !== 'undefined' && abstuerze.push(e.message)); // „undefined“: eine gesperrte fremde Adresse beim Start
  const start = Date.now();
  try {
    await seite.goto(basis + adresse);
    await seite.locator(bereit).first().waitFor({ timeout: 60_000 });
    await tun(seite, post);
    wahr(!abstuerze.length, abstuerze.join('\n'));
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 20).join('\n        ')}`);
    await seite.screenshot({ path: `test-results/feedback-${name}-${fehler}.png` }).catch(() => {});
  }
  await kontext.close();
};
const fenster = seite => seite.locator('#binf-feedback');
const oeffnen = async seite => {
  await seite.locator('#binf-feedback-knopf').click();
  const t = Date.now();
  await fenster(seite).locator('canvas').waitFor({ timeout: 20_000 });
  return Date.now() - t;
};
/** Farbe an einer Stelle des verschickten Bilds, x und y von 0 bis 1 */
const farbe = (seite, jpeg, x, y) => seite.evaluate(async ([daten, x, y]) => {
  const bild = new Image();
  bild.src = `data:image/jpeg;base64,${daten}`;
  await bild.decode();
  const c = document.createElement('canvas');
  c.width = bild.width;
  c.height = bild.height;
  const s = c.getContext('2d');
  s.drawImage(bild, 0, 0);
  return [...s.getImageData(Math.round(x * (c.width - 1)), Math.round(y * (c.height - 1)), 1, 1).data.slice(0, 3)];
}, [jpeg, x, y]);
const ziehen = async (seite, von, bis) => {
  const f = fenster(seite).locator('canvas');
  await f.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await f.boundingBox();
  await seite.mouse.move(x + von[0] * width, y + von[1] * height);
  await seite.mouse.down();
  await seite.mouse.move(x + bis[0] * width, y + bis[1] * height, { steps: 3 });
  await seite.mouse.up();
};

await pruefe('Text, markiertes und abgedecktes Bild kommen an', async (seite, post) => {
  await seite.locator('.jp-Notebook .jp-CodeCell').first().locator('.cm-content').click();
  const dauer = await oeffnen(seite);
  console.log(`        Bild nach ${dauer} ms`);
  const f = fenster(seite);
  await f.getByLabel('Was möchtest du uns sagen?').fill('Der Knopf geht nicht');
  await ziehen(seite, [0.3, 0.3], [0.6, 0.5]);
  await f.getByRole('button', { name: 'Abdecken' }).click();
  await ziehen(seite, [0.7, 0.6], [0.9, 0.8]);
  await ziehen(seite, [0.05, 0.6], [0.2, 0.8]);
  await f.getByRole('button', { name: 'Rückgängig' }).click();
  if (process.env.BILDER) await seite.screenshot({ path: `${process.env.BILDER}/fenster-${name}.png` });
  await f.getByRole('button', { name: 'Abschicken' }).click();
  await f.getByText('Dein Feedback ist angekommen').waitFor();
  const [p] = post;
  if (process.env.BILDER) writeFileSync(`${process.env.BILDER}/verschickt-${name}.jpg`, Buffer.from(p.bild, 'base64'));
  wahr(p.art === 'Problem' && p.text === 'Der Knopf geht nicht' && p.name === '', JSON.stringify({ ...p, bild: '' }));
  wahr(/Willkommen\.ipynb, Zelle \d/.test(p.angaben.Geöffnet), p.angaben.Geöffnet);
  wahr(p.bild.length < 1_500_000, `Bild zu groß: ${p.bild.length}`);
  const schwarz = await farbe(seite, p.bild, 0.8, 0.7);
  wahr(schwarz.every(w => Math.abs(w - 22) < 8), `nicht abgedeckt: ${schwarz}`);
  const rot = await farbe(seite, p.bild, 0.3, 0.4);
  wahr(rot[0] > 150 && rot[1] < 90, `nicht markiert: ${rot}`);
  await seite.keyboard.press('Escape');
  await f.waitFor({ state: 'detached' });
});

await pruefe('Das Bild zeigt, was zu sehen ist, auch nach dem Scrollen', async (seite, post) => {
  await seite.locator('.binf-stand[data-stand=bereit]').waitFor({ timeout: 90_000 });
  await seite.locator('.binf-notebookleiste button', { hasText: 'Alle' }).click();
  await seite.locator('.jp-OutputArea-output img').first().waitFor({ timeout: 90_000 });
  await seite.locator('.binf-stand[data-stand=bereit]').waitFor();
  await seite.locator('.jp-OutputArea-output img').first().scrollIntoViewIfNeeded();
  await seite.locator('#binf-feedback-knopf').hover();
  await seite.waitForTimeout(500);
  const echt = (await seite.screenshot({ type: 'jpeg', quality: 85 })).toString('base64');
  await oeffnen(seite);
  await fenster(seite).getByLabel('Was möchtest du uns sagen?').fill('x');
  await fenster(seite).getByRole('button', { name: 'Abschicken' }).click();
  await fenster(seite).getByText('Dein Feedback ist angekommen').waitFor();
  if (process.env.BILDER) {
    writeFileSync(`${process.env.BILDER}/scroll-echt-${name}.jpg`, Buffer.from(echt, 'base64'));
    writeFileSync(`${process.env.BILDER}/scroll-bild-${name}.jpg`, Buffer.from(post[0].bild, 'base64'));
  }
  const anders = await seite.evaluate(async zwei => {
    const [a, b] = await Promise.all(zwei.map(async daten => {
      const bild = new Image();
      bild.src = `data:image/jpeg;base64,${daten}`;
      await bild.decode();
      const c = new OffscreenCanvas(136, 85);
      const s = c.getContext('2d');
      s.imageSmoothingQuality = 'high';
      s.drawImage(bild, 0, 0, 136, 85);
      return s.getImageData(0, 0, 136, 85).data;
    }));
    let n = 0;
    for (let i = 0; i < a.length; i += 4) n += Math.abs(a[i] - b[i]) > 40;
    return n / (a.length / 4);
  }, [echt, post[0].bild]);
  console.log(`        Abweichung ${(anders * 100).toFixed(1)} %`);
  wahr(anders < 0.03, `Bild weicht ab: ${anders}`);
});

await pruefe('Leer geht nicht, nach einem Fehler bleibt der Text, ohne Bild geht es auch', async (seite, post) => {
  await oeffnen(seite);
  const f = fenster(seite);
  await f.getByRole('button', { name: 'Abschicken' }).click();
  await f.getByText('Schreib noch kurz, worum es geht.').waitFor();
  await f.getByText('Idee', { exact: true }).click();
  await f.getByLabel('Was möchtest du uns sagen?').fill('Mehr Beispiele');
  await seite.keyboard.press('Escape'); // versehentlich geschlossen
  await oeffnen(seite);
  wahr((await f.getByLabel('Was möchtest du uns sagen?').inputValue()) === 'Mehr Beispiele', 'Entwurf weg');
  await f.getByLabel('Screenshot mitschicken').uncheck();
  await f.getByLabel('Dein Name (freiwillig)').fill('Kim');
  await f.getByRole('button', { name: 'Abschicken' }).click();
  await f.getByText('Prüf deine Internetverbindung').waitFor();
  await f.getByRole('button', { name: 'Noch einmal versuchen' }).click();
  await f.getByText('Versuch es morgen noch einmal').waitFor();
  await f.getByRole('button', { name: 'Noch einmal versuchen' }).click();
  await f.getByText('Dein Feedback ist angekommen').waitFor();
  wahr(post.length === 3 && post[2].bild === undefined && post[2].name === 'Kim' && post[2].art === 'Idee', JSON.stringify(post[2]));
  wahr(post[0].nummer === post[2].nummer, 'Nummer wechselt');
}, { status: [0, 429, 201] });

await pruefe('Handy: über „Mehr“, nichts ragt heraus', async (seite, post) => {
  await seite.locator('#binf-mehr').click();
  await seite.locator('.lm-Menu-item', { hasText: 'Feedback geben' }).click();
  const f = fenster(seite);
  await f.locator('canvas').waitFor({ timeout: 20_000 });
  wahr(await f.evaluate(e => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().right <= innerWidth), 'zu breit');
  await f.getByLabel('Was möchtest du uns sagen?').fill('Gut');
  if (process.env.BILDER) await seite.screenshot({ path: `${process.env.BILDER}/handy-${name}.png` });
  await f.getByRole('button', { name: 'Abschicken' }).click();
  await f.getByText('Dein Feedback ist angekommen').waitFor();
  if (process.env.BILDER) writeFileSync(`${process.env.BILDER}/handy-verschickt-${name}.jpg`, Buffer.from(post[0].bild, 'base64'));
}, { viewport: { width: 390, height: 780 }, ...(name === 'firefox' ? {} : { isMobile: true }), hasTouch: true, deviceScaleFactor: 2 });

for (const schema of ['light', 'dark']) {
  await pruefe(`Lesbar und mit der Tastatur bedienbar: ${schema}`, async seite => {
    await seite.locator('#binf-feedback-knopf').focus();
    await seite.keyboard.press('Enter');
    const f = fenster(seite);
    await f.locator('canvas').waitFor({ timeout: 20_000 });
    wahr(await seite.evaluate(() => document.activeElement?.id === 'binf-fb-text'), 'Fokus nicht im Textfeld');
    await f.getByRole('button', { name: 'Abschicken' }).click();
    await f.locator('summary').click();
    await seite.screenshot(process.env.BILDER ? { path: `${process.env.BILDER}/${schema}-${name}.png` } : {});
    await seite.evaluate(kontrast);
    const { aus } = await seite.evaluate(() => window.kontrast());
    const blass = Object.entries(aus).filter(([wer]) => !wer.includes('jp-InputPrompt'));
    wahr(!blass.length, `zu blass: ${blass.map(b => b.join(' ')).join('\n')}`);
    await seite.keyboard.press('Escape');
    await f.waitFor({ state: 'detached' });
    wahr(await seite.evaluate(() => document.activeElement?.id === 'binf-feedback-knopf'), 'Fokus kehrt nicht zurück');
  }, { colorScheme: schema });
}

await pruefe('In der Kopfzeile ist in beiden Ansichten bei jeder Breite Platz', async seite => {
  for (const ansicht of ['einfach', 'experte']) {
    for (const breite of [1480, 1472, 1468, 1245, 1241, 1239, 1000, 905, 899, 760]) {
      await seite.setViewportSize({ width: breite, height: 800 });
      await seite.waitForTimeout(300);
      const raus = await seite.evaluate(() => [...document.querySelectorAll('#jp-top-panel button')].filter(k => k.offsetParent)
        .filter((k, i, alle) => { const a = k.getBoundingClientRect(); return a.right > innerWidth + 1 || alle.some((l, j) => { const b = l.getBoundingClientRect(); return j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; }); })
        .map(k => k.textContent));
      wahr(!raus.length, `${ansicht}, ${breite}: ${raus}`);
    }
    await seite.setViewportSize({ width: 1480, height: 800 });
    await seite.locator('#binf-umschalter').click();
  }
});

await pruefe('Ohne eingetragene Adresse gibt es keinen Knopf', async seite => {
  await seite.locator('#binf-mehr').click();
  await seite.locator('.lm-Menu-item').first().waitFor();
  wahr(!(await seite.locator('#binf-feedback-knopf').count()) && !(await seite.locator('.lm-Menu-item', { hasText: 'Feedback' }).count()), 'Feedback ist da');
}, { cookie: 'ohne' });

await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
