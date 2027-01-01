// Prüft „KI erleben“ im Browser: node tests/ki.spec.mjs [chromium|firefox|webkit] [dist]
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist'] = process.argv.slice(2);
const wurzel = resolve(dist);
const arten = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = createServer((a, o) => {
  const pfad = decodeURIComponent(new URL(a.url, 'http://x').pathname);
  if (pfad === '/rahmen.html') return o.setHeader('Content-Type', 'text/html').end('<iframe src="ki/bilder/?eingebettet" style="width:1000px;height:640px"></iframe><iframe src="ki/bilder/?eingebettet" style="width:1000px;height:640px"></iframe>');
  const datei = normalize(join(wurzel, pfad.endsWith('/') ? `${pfad}index.html` : pfad));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) return o.writeHead(404).end();
  o.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  createReadStream(datei).pipe(o);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}`;
const browser = await playwright[name].launch();
const kontrast = readFileSync(new URL('kontrast.js', import.meta.url), 'utf8');
const gleich = (ist, soll, was) => { if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${was}: ${JSON.stringify(ist)} statt ${JSON.stringify(soll)}`); };
const stimmt = (b, was) => { if (!b) throw new Error(was); };
let schlecht = 0;
async function pruefe(was, tun, optionen = {}) {
  if (process.env.NUR && !was.includes(process.env.NUR)) return;
  const k = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...optionen });
  const s = await k.newPage(), fehler = [];
  s.setDefaultTimeout(20000);
  s.on('pageerror', e => fehler.push(e.message));
  try {
    await tun(s);
    gleich(fehler, [], 'Fehler in der Seite');
    console.log(`ok      ${was}`);
  } catch (e) { schlecht++; console.log(`FEHLER  ${was}\n        ${e.message}`); await s.screenshot({ path: `/tmp/ki-${was.replace(/\W+/g, '_')}.png` }).catch(() => undefined); }
  await k.close();
}
const oeffnen = async (s, zusatz = '') => { await s.goto(`${basis}/ki/bilder/${zusatz}`); await s.locator('#schritte button').first().waitFor(); };
const station = (s, n) => s.locator('nav').getByRole('button', { name: n }).click();
const lernen = async s => { await s.locator('#los').click(); await s.waitForFunction(() => document.querySelector('#lernsatz').innerText, null, { timeout: 60000 }); return +(await s.locator('#treffer').innerText()); };
const breit = async (s, wo) => gleich(await s.evaluate(() => document.documentElement.scrollWidth - innerWidth > 0), false, `${wo} läuft seitlich heraus`);

await Promise.all([
  pruefe('Von vorn bis hinten: malen, sortieren, lernen, hineinschauen, austricksen', async s => {
    await oeffnen(s);
    const f = await s.locator('.foto').boundingBox();
    await s.mouse.move(f.x + 100, f.y + 10); await s.mouse.down(); await s.mouse.move(f.x + 120, f.y + 200, { steps: 5 }); await s.mouse.up();
    stimmt((await s.locator('#neuling').innerText()).includes('geraten'), 'Hinweis aufs Raten fehlt');
    await station(s, 'Zeigen');
    for (let i = 0; i < 8; i++) await s.keyboard.press('ArrowRight');
    await s.locator('#mehr').click();
    gleich(await s.locator('.stapel .kachel').count(), 200, 'Beispiele');
    await station(s, 'Lernen');
    await s.getByLabel('Nur deine 8').check();
    gleich(await lernen(s), 40, 'mit acht gleichen Beschriftungen');
    await s.getByLabel(/vertauscht/).check();
    stimmt(await lernen(s) < 16, 'Vertauscht gelernt, aber nicht verkehrt herum');
    await s.getByLabel(/sortierte/).check();
    stimmt(await lernen(s) >= 70, 'Sie lernt zu schlecht');
    await station(s, 'Hineinschauen');
    for (const k of await s.locator('.detektor input').all()) await k.uncheck();
    gleich(await s.locator('.wort').allInnerTexts(), Array(4).fill('abgeschaltet'), 'Suchmuster');
    for (const k of await s.locator('.detektor input').all()) await k.check();
    await station(s, 'Austricksen');
    await s.getByRole('button', { name: 'Fuge' }).click();
    stimmt(/^Die KI sagt: Riss/.test(await s.locator('.spruch').innerText()), 'Fuge erkannt, obwohl sie keine kennt');
    await s.locator('#warum input').nth(1).click();
    await s.locator('#helfen').click();
    await s.locator('#warum table').waitFor({ timeout: 60000 });
    const z = (await s.locator('#warum tbody td').allInnerTexts()).map(t => parseInt(t));
    stimmt(z[1] - z[0] >= 15, `Weiterlernen hilft bei Fugen kaum: ${z}`);
  }),
  pruefe('Kleine Bildschirme und Kontrast in beiden Designs', async s => {
    await oeffnen(s);
    for (const [w, h] of [[360, 740], [768, 1024], [1280, 680]]) {
      await s.setViewportSize({ width: w, height: h });
      for (const n of ['Malen', 'Zeigen', 'Lernen', 'Hineinschauen', 'Austricksen', 'Mitnehmen']) { await station(s, n); await s.waitForFunction(x => document.querySelector('nav [aria-current]')?.ariaLabel === x, n); await breit(s, `${n} bei ${w}`); }
    }
    await s.evaluate(kontrast);
    for (const d of ['hell', 'dunkel']) {
      await s.evaluate(x => (document.documentElement.dataset.design = x), d);
      for (const n of ['Malen', 'Lernen', 'Hineinschauen', 'Austricksen', 'Mitnehmen']) {
        await station(s, n); await s.waitForFunction(x => document.querySelector('nav [aria-current]')?.ariaLabel === x, n);
        gleich(await s.evaluate(() => window.kontrast().aus), {}, `Kontrast ${n}, ${d}`);
      }
    }
  }),
  pruefe('Lehrende stellen einen eigenen Fotosatz zusammen und öffnen ihn wieder', async s => {
    await oeffnen(s);
    await s.locator('#satzknopf').click();
    gleich(await s.getByRole('button', { name: 'Eigenen Fotosatz anlegen' }).count(), 0, 'Ohne Dozentenmodus');
    await s.getByRole('button', { name: 'Dozentenmodus einschalten' }).click();
    await s.getByRole('button', { name: 'Eigenen Fotosatz anlegen' }).click();
    // Streifen gegen Flecken, mit einem Namen, der kein HTML werden darf
    const bilder = async (art, n) => (await s.evaluate(([a, m]) => Array.from({ length: m }, (_, i) => {
      const c = Object.assign(document.createElement('canvas'), { width: 200, height: 160 }), t = c.getContext('2d');
      t.fillStyle = '#ccc'; t.fillRect(0, 0, 200, 160); t.fillStyle = '#333';
      for (let k = 0; k < 6; k++) a ? t.fillRect(20 + k * 30 + i % 7, 0, 8, 160) : (t.beginPath(), t.arc(30 + (k * 53 + i * 17) % 150, 20 + (k * 37 + i * 29) % 120, 6, 0, 7), t.fill());
      return c.toDataURL('image/png').split(',')[1];
    }), [art, n])).map((b, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') }));
    const e = s.locator('#erstellen');
    await e.locator('[data-tun=speichern]').click();
    stimmt((await e.locator('#erstellmeldung').innerText()).includes('Titel'), 'Fehlender Titel nicht gemeldet');
    await e.locator('[data-feld=titel]').fill('Streifen <b>');
    await e.locator('[data-feld="gruppen.0.name"]').fill('Flecken');
    await e.locator('[data-feld="gruppen.1.name"]').fill('<img src=x onerror=alert(1)>');
    for (const g of [0, 1]) { await e.locator(`[data-ort="gruppen.${g}"] input`).setInputFiles(await bilder(g, 20)); await s.waitForFunction(x => document.querySelectorAll(`[data-ort="gruppen.${x}"] .vorschau button`).length === 20, g); }
    await e.getByRole('button', { name: 'Falle mit eigenen Bildern' }).click();
    await e.locator('[data-feld="fallen.0.name"]').fill('Dünn');
    await e.locator('[data-ort="fallen.0"] input').setInputFiles(await bilder(1, 5));
    await s.waitForFunction(() => document.querySelectorAll('[data-ort="fallen.0"] .vorschau button').length === 5);
    const [laden] = await Promise.all([s.waitForEvent('download'), e.locator('[data-tun=speichern]').click()]);
    const datei = await laden.path();
    gleich(laden.suggestedFilename(), 'Streifen_b_.json', 'Dateiname');
    await e.locator('[data-tun=zu]').click();
    await s.locator('#satzknopf').click();
    await s.locator('#satzdatei').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: readFileSync(datei) });
    await s.waitForFunction(() => document.querySelector('#satzname').textContent === 'Streifen <b>');
    await station(s, 'Lernen');
    stimmt(await lernen(s) >= 10, 'Streifen und Flecken von 12 Prüffotos zu schlecht erkannt');
    await station(s, 'Austricksen');
    await s.getByRole('button', { name: 'Dünn' }).click();
    stimmt((await s.locator('#warum').innerText()).length > 20, 'Falle mit eigenen Bildern zeigt nichts');
    gleich(await s.locator('main img, main b b').count(), 0, 'Namen wirken als HTML');
    await s.locator('#satzknopf').click();
    await s.locator('#satzdatei').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await s.locator('#meldung').getByText('kein Fotosatz').waitFor();
    gleich(await s.locator('#satzname').innerText(), 'Streifen <b>', 'Der alte Fotosatz bleibt');
  }),
  pruefe('Eingebettet: zwei Fenster zeigen denselben Zustand', async s => {
    await s.goto(`${basis}/rahmen.html`);
    await s.evaluate(() => {
      window.post = []; let nr = 0; const offen = new Map();
      addEventListener('message', e => { post.push(e.data.art); offen.get(e.data.nr)?.(e.data); });
      window.auftrag = (i, a) => new Promise(r => { offen.set(++nr, r); frames[i].postMessage({ binfKi: 1, nr, ...a }, location.origin); });
    });
    await s.frameLocator('iframe').nth(1).locator('#meldung').getByText('Hier erscheinen').waitFor();
    const auf = (i, a) => s.evaluate(([x, y]) => auftrag(x, y), [i, a]);
    gleich((await auf(0, { tun: 'zustand', zustand: {} })).text, 'Zuerst braucht es einen Fotosatz.', 'Ohne Fotosatz');
    gleich(await s.evaluate(async () => { const daten = await (await fetch('ki/bilder/beispiele/risse.json')).blob(); return [(await auftrag(0, { tun: 'satz', daten })).art, (await auftrag(1, { tun: 'satz', daten })).art]; }), ['antwort', 'antwort'], 'Fotosatz');
    gleich((await auf(0, { tun: 'zustand', zustand: { station: 'austricksen' } })).art, 'antwort', 'Station');
    const eins = s.frameLocator('iframe').nth(0), zwei = s.frameLocator('iframe').nth(1);
    await eins.getByRole('button', { name: 'Fuge' }).click();
    await s.waitForFunction(() => post.includes('geaendert'));
    const z = (await auf(0, { tun: 'zustandLesen' })).ergebnis.zustand;
    gleich((await auf(1, { tun: 'zustand', zustand: z })).art, 'antwort', 'Zustand übertragen');
    gleich(await zwei.locator('.spruch').innerText(), await eins.locator('.spruch').innerText(), 'Urteil');
    gleich((await auf(1, { tun: 'zustandLesen' })).ergebnis.zustand, z, 'Zustand hin und zurück');
    gleich([(await auf(0, { tun: 'quatsch' })).art, (await auf(0, { tun: 'zustand', zustand: { station: 'x' } })).art], ['fehler', 'fehler'], 'Unbekanntes');
    await auf(1, { tun: 'design', design: 'dunkel' });
    gleich(await zwei.locator('html').getAttribute('data-design'), 'dunkel', 'Design');
  }),
  pruefe('Ein Link mit ?satz= fragt erst nach', async s => {
    await oeffnen(s, '?satz=beispiele/risse.json');
    await s.getByRole('button', { name: 'Fotos laden' }).click();
    await s.locator('#meldung').waitFor({ state: 'hidden' });
    await oeffnen(s, '?satz=http://fremd.example/x.json');
    stimmt((await s.locator('#meldung').innerText()).includes('stimmt nicht'), 'Unsichere Adresse angenommen');
  }),
  pruefe('Auswahl führt zu beiden Werkzeugen, alte Links zu den Bildern', async s => {
    await s.goto(`${basis}/ki/`);
    for (const [w, h] of [[360, 740], [1280, 720]]) { await s.setViewportSize({ width: w, height: h }); await breit(s, `Auswahl bei ${w}`); }
    await s.evaluate(kontrast);
    for (const d of ['hell', 'dunkel']) { await s.evaluate(x => (document.documentElement.dataset.design = x), d); gleich(await s.evaluate(() => window.kontrast().aus), {}, `Kontrast Auswahl, ${d}`); }
    await s.getByRole('link', { name: 'Sprache' }).click();
    await s.locator('#holen').waitFor();
    await s.getByRole('link', { name: 'KI erleben' }).click();
    await s.getByRole('link', { name: 'Bilder erkennen' }).click();
    await s.locator('#malen').waitFor();
    await s.goto(`${basis}/ki/?satz=http://fremd.example/x.json`);
    await s.waitForURL(/ki\/bilder\/\?satz=/);
  }),
  pruefe('Sprache: raten, würfeln, lenken, hineinschauen, ertappen', async s => {
    await s.goto(`${basis}/ki/sprache/`);
    await s.locator('#holen').click();
    await s.locator('#laden').waitFor({ state: 'hidden', timeout: 60000 });
    await s.locator('#ratewort').fill('Brot');
    await s.keyboard.press('Enter');
    await s.locator('#rateergebnis .du').waitFor();
    await station(s, 'Würfeln');
    await s.locator('#chancen button').first().waitFor();
    await s.locator('#eins').click();
    await s.locator('#text button').first().waitFor();
    await station(s, 'Lenken');
    await s.locator('#wirkung .balkenliste').waitFor();
    await s.locator('#ziele button', { hasText: 'Kaffee' }).click();
    await s.locator('#lenktext').fill('Zum Frühstück gibt es Brötchen und eine Tasse');
    await s.locator('#lenksatz').getByText('Geschafft').waitFor();
    await station(s, 'Hineinschauen');
    await s.locator('#turmsatz p').waitFor();
    await s.locator('#innentext').fill('Die Hauptstadt von Bayern ist');
    await s.keyboard.press('Enter');
    await s.locator('#turmsatz').getByText('Erst ab Schicht 10 liegt „München“ vorn.').waitFor();
    await s.getByLabel('Schicht 1 eingeschaltet').uncheck();
    await s.locator('#turmsatz').getByText(/^Ohne Schicht 1 sagt sie/).waitFor();
    await station(s, 'Ertappen');
    await s.locator('#fragen button').first().click();
    await s.locator('#wahrheit p').first().waitFor();
    await s.evaluate(kontrast);
    for (const [w, d] of [[360, 'dunkel'], [1280, 'hell']]) {
      await s.setViewportSize({ width: w, height: 740 });
      await s.evaluate(x => (document.documentElement.dataset.design = x), d);
      for (const n of ['Raten', 'Würfeln', 'Lenken', 'Beibringen', 'Hineinschauen', 'Ertappen', 'Mitnehmen']) { await station(s, n); await breit(s, `${n} bei ${w}`); gleich(await s.evaluate(() => window.kontrast().aus), {}, `Kontrast ${n}, ${d}`); }
    }
    // Beim zweiten Besuch liegt das Modell schon da und startet ohne Klick.
    await s.route('**/modell/*', r => r.abort());
    await s.reload();
    await s.locator('#laden').waitFor({ state: 'hidden', timeout: 60000 });
  }),
  pruefe('Sprache: eigene Texte im Dozentenmodus und über einen Link', async s => {
    await s.goto(`${basis}/ki/sprache/`);
    await s.locator('#satzknopf').click();
    gleich(await s.getByRole('button', { name: 'Eigene Texte festlegen' }).count(), 0, 'Ohne Dozentenmodus');
    await s.getByRole('button', { name: 'Dozentenmodus einschalten' }).click();
    await s.getByRole('button', { name: 'Eigene Texte festlegen' }).click();
    await s.locator('[data-k=titel]').fill('<img src=x onerror=alert(1)>');
    await s.locator('[data-k=raten]').fill('Der Kran hebt');
    const [laden] = await Promise.all([s.waitForEvent('download'), s.locator('[data-t=speichern]').click()]);
    gleich(JSON.parse(readFileSync(await laden.path(), 'utf8')).raten, ['Der Kran hebt'], 'Gespeicherte Datei');
    await s.locator('[data-t=zu]').click();
    gleich([await s.locator('#ratesatz').innerText(), await s.locator('header button img').count()], ['Der Kran hebt', 0], 'Eigene Texte');
    await s.goto(`${basis}/ki/sprache/?satz=beispiele/bau.json`);
    await s.getByRole('button', { name: 'Texte laden' }).click();
    await s.locator('#meldung').waitFor({ state: 'hidden' });
    await s.goto(`${basis}/ki/sprache/?satz=http://fremd.example/x.json`);
    stimmt((await s.locator('#meldung').innerText()).includes('stimmt nicht'), 'Unsichere Adresse angenommen');
  })
]);
await browser.close();
server.close();
console.log(schlecht ? `${schlecht} fehlgeschlagen` : 'Alles in Ordnung.');
process.exit(schlecht ? 1 : 0);
