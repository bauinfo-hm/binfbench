// Prüft SQL-Dokumente und Datenbanken im Browser: node tests/sql.spec.mjs [chromium|firefox|webkit] [dist] [Titel]
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
const wurzel = resolve(dist);
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const datei = normalize(join(wurzel, decodeURIComponent(new URL(anfrage.url, 'http://x').pathname)));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) {
    antwort.statusCode = 404;
    return antwort.end();
  }
  antwort.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  createReadStream(datei).pipe(antwort);
}).listen(0);
await new Promise(r => server.once('listening', r));

const browser = await playwright[name].launch();
let fehler = 0;
const gleich = (ist, soll, was) => {
  if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${was}: erwartet ${JSON.stringify(soll)}, bekommen ${JSON.stringify(ist)}`);
};

/** Bedienung eines SQL-Dokuments oder einer geöffneten Datenbank */
const helfer = seite => {
  const vorn = '.binf-sql:visible';
  const flaeche = seite.locator(`${vorn} .binf-sql-flaeche`);
  return {
    seite, flaeche,
    stand: seite.locator(`${vorn} .binf-sql-stand`),
    knopf: text => seite.locator(`${vorn} .binf-sql-leiste button`, { hasText: text }),
    reiter: text => seite.locator(`${vorn} .binf-sql-reiter button`, { hasText: text }),
    tabelle: text => seite.locator(`${vorn} .binf-sql-liste .kopf button:last-child`, { hasText: text }),
    /** Zeilen einer Ergebnistabelle als Text */
    zeilen: (n = 0) =>
      flaeche.locator('.binf-sql-raster').nth(n).evaluate(e => [...e.querySelectorAll('tbody tr')].map(z => [...z.cells].map(c => c.textContent))),
    datei: text => seite.locator('.jp-DirListing-item', { hasText: text }),
    hochladen: async dateien => {
      const [wahl] = await Promise.all([
        seite.waitForEvent('filechooser'),
        seite.locator('.jp-FileBrowser jp-button:has(svg[data-icon="ui-components:file-upload"])').first().click()
      ]);
      await wahl.setFiles(dateien);
    },
    schreiben: async text => {
      const editor = seite.locator(`${vorn} .cm-content`);
      await editor.click();
      await seite.keyboard.press('ControlOrMeta+a');
      if (name === 'firefox') {
        return seite.keyboard.insertText(text); // Firefox leert nachgebildete Zwischenablagen.
      }
      await editor.evaluate((e, t) => {
        const daten = new DataTransfer();
        daten.setData('text/plain', t);
        e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: daten, bubbles: true, cancelable: true }));
      }, text);
    },
    sql: async function (text) {
      await this.schreiben(`-- Datenbank: kurs.db\n${text}`);
      await seite.keyboard.press('ControlOrMeta+End');
      await flaeche.evaluate(e => e.replaceChildren('…'));
      await seite.keyboard.press('ControlOrMeta+Enter');
      await seite.waitForFunction(() => [...document.querySelectorAll('.binf-sql-flaeche')].some(e => e.offsetParent && e.textContent !== '…' && !e.textContent.includes('rechnet')), null, { timeout: 15_000 });
    }
  };
};
const pruefe = async (titel, tun, optionen = {}) => {
  if (!titel.includes(nur)) return;
  const kontext = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE', acceptDownloads: true, ...optionen });
  const seite = await kontext.newPage();
  const start = Date.now();
  try {
    await seite.goto(`http://localhost:${server.address().port}/lab/index.html`);
    await seite.locator('.binf-start button').first().waitFor({ timeout: 60_000 });
    await tun(helfer(seite));
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 8).join('\n        ')}`);
    await seite.screenshot({ path: `test-results/sql-${name}-${fehler}.png` }).catch(() => {});
  }
  await kontext.close();
};
const kurs = async h => {
  await h.hochladen(['tests/material/kurs/Bestellungen.sql']);
  await h.datei('Bestellungen.sql').dblclick();
  await h.stand.getByText('entsteht mit deiner ersten Änderung').waitFor({ timeout: 20_000 });
  await h.knopf('Alle ausführen').click();
  await h.flaeche.locator('.binf-sql-raster').nth(1).waitFor({ timeout: 15_000 });
};

await pruefe('Aufgaben aus dem Kurs, Fehler, Zurücknehmen', async h => {
  const { seite } = h;
  await kurs(h);
  gleich(await h.zeilen(0), [['4', 'Julia Schmitt', '35', 'NULL', 'NULL']], 'Filter');
  gleich(await h.zeilen(1), [['Max Mustermann', 'Buch "SQL für Anfänger"'], ['Franz Kafka', 'NULL'], ['Julia Schmitt', 'NULL']], 'LEFT JOIN');
  await h.datei('kurs.db').waitFor();

  await h.knopf('Alle ausführen').click();
  await h.flaeche.getByText('Die Tabelle „benutzer“ gibt es schon.').waitFor();
  await h.sql('SELECT * FROM benutzr;');
  await h.flaeche.getByText('Meinst du „benutzer“?').waitFor();
  gleich(await seite.locator('.binf-sql-fehlerstelle').innerText(), 'benutzr', 'markierte Stelle');

  await h.sql('DELETE FROM benutzer;');
  await h.flaeche.getByText('3 Zeilen gelöscht. Ohne WHERE').waitFor();
  await h.knopf('Rückgängig').click();
  await h.sql('SELECT count(*) FROM benutzer;');
  gleich(await h.zeilen(), [['3']], 'zurückgenommen');

  // Vorschläge kennen die Tabellen und Spalten
  await h.schreiben('-- Datenbank: kurs.db\nSELECT * FROM ');
  await seite.keyboard.type('best');
  await seite.locator('.cm-tooltip-autocomplete li', { hasText: 'bestellungen' }).waitFor({ timeout: 5000 });
  await seite.keyboard.press('Escape');

  await h.schreiben('-- Datenbank: kurs.db\nBEGIN;\nDELETE FROM benutzer;');
  await h.knopf('Alle ausführen').click();
  await h.stand.getByText('Transaktion offen').waitFor();
  await h.sql('ROLLBACK;');
  await h.stand.getByText('Gespeichert in kurs.db').waitFor();
  await h.sql('SELECT count(*) FROM benutzer;');
  gleich(await h.zeilen(), [['3']], 'verworfen');

  // Nach dem Neuladen sind Tab, Text und Daten noch da.
  await seite.keyboard.press('ControlOrMeta+s');
  await seite.waitForTimeout(1500);
  await seite.reload();
  await h.tabelle('benutzer').waitFor({ timeout: 40_000 });
  gleich(await h.tabelle('benutzer').innerText().then(t => t.replace(/\s+/g, ' ')), 'benutzer 3', 'nach dem Neuladen');
});

await pruefe('Datenbank ansehen und ändern, CSV', async h => {
  const { seite } = h;
  await kurs(h);
  await h.datei('kurs.db').dblclick();
  await h.tabelle('benutzer').click();
  await h.flaeche.locator('td', { hasText: 'Franz Kafka' }).dblclick();
  await seite.keyboard.type("Franz O'Kafka");
  await seite.keyboard.press('Enter');
  await h.flaeche.getByText("SET name = 'Franz O''Kafka'").waitFor();
  await h.flaeche.locator('button', { hasText: 'Zeile hinzufügen' }).click();
  await h.flaeche.getByLabel('name', { exact: true }).fill('Ada');
  await h.flaeche.getByLabel('age', { exact: true }).fill('36');
  await seite.keyboard.press('Enter');
  await h.flaeche.getByText("VALUES ('Ada', 36);").waitFor();
  await h.flaeche.locator('td', { hasText: 'Julia' }).click();
  await h.flaeche.locator('button', { hasText: 'Zeile löschen' }).click();
  await h.flaeche.getByText('WHERE id = 4;').waitFor();
  gleich((await h.zeilen()).map(z => z[1]), ['Max Mustermann', "Franz O'Kafka", 'Ada'], 'Namen');
  await h.reiter('Beziehungen').click();
  gleich(await h.flaeche.locator('.linie').count(), 1, 'Pfeile');

  await h.knopf('CSV einlesen').click();
  const [wahl] = await Promise.all([seite.waitForEvent('filechooser'), seite.locator('.jp-Dialog button', { hasText: 'Von diesem Rechner' }).click()]);
  await wahl.setFiles({ name: '2025 Raeume.csv', mimeType: 'text/csv', buffer: Buffer.from('Raum;Fläche\nR101;50,5\nR102;75\n') });
  await h.tabelle('_2025_Raeume').waitFor();
  await h.flaeche.getByText('50.5').waitFor();
  gleich(await h.zeilen(), [['R101', '50.5'], ['R102', '75']], 'CSV');
  const [datei] = await Promise.all([seite.waitForEvent('download'), h.flaeche.locator('button', { hasText: 'Als CSV' }).click()]);
  gleich(datei.suggestedFilename(), '_2025_Raeume.csv', 'Dateiname');

  // Der andere Tab zeigt denselben Stand.
  await seite.locator('.lm-TabBar-tab', { hasText: 'Bestellungen.sql' }).click();
  await h.tabelle('_2025_Raeume').waitFor({ timeout: 5000 });
});

await pruefe('Lange Abfrage abbrechen', async h => {
  await kurs(h);
  await h.schreiben('-- Datenbank: kurs.db\nWITH RECURSIVE z(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM z) SELECT count(*) FROM z;');
  await h.knopf(/^Ausführen/).click();
  await h.knopf('Abbrechen').click({ timeout: 5000 });
  await h.flaeche.getByText('Die Abfrage wurde abgebrochen.').waitFor({ timeout: 5000 });
  await h.sql('SELECT count(*) FROM benutzer;');
  gleich(await h.zeilen(), [['3']], 'danach');
});

await pruefe('Dieselbe Datei in Python und als Dokument, TinyDB', async h => {
  const { seite } = h;
  await kurs(h);
  await seite.locator('#binf-einfach-links button', { hasText: 'Neues Notebook' }).click();
  const zelle = n => seite.locator('.jp-Notebook:visible .jp-CodeCell').nth(n);
  const python = async (n, code) => {
    await zelle(n).locator('.cm-content').click();
    await seite.keyboard.insertText(code);
    await seite.keyboard.press('Shift+Enter');
    await seite.waitForFunction(i => {
      const nb = [...document.querySelectorAll('.jp-Notebook')].find(e => e.offsetParent);
      return /\[\d+\]/.test(nb?.querySelectorAll('.jp-CodeCell')[i]?.querySelector('.jp-InputPrompt').textContent);
    }, n, { timeout: 90_000 });
    return (await zelle(n).locator('.jp-OutputArea').innerText().catch(() => '')).replace(/^\[\d+\]:\s*/, '').trim();
  };
  const tab = async text => seite.locator('.lm-TabBar-tab', { hasText: text }).click();

  // Die Verbindung bleibt offen, wie es im Notebook üblich ist.
  gleich(await python(0, "import sqlite3; v = sqlite3.connect('kurs.db'); v.execute('SELECT count(*) FROM benutzer').fetchall()"), '[(3,)]', 'Python liest');
  await python(1, "v.execute(\"INSERT INTO benutzer (name, age) VALUES ('Aus Python', 1)\"); v.commit()");
  await tab('Bestellungen.sql');
  await h.sql('SELECT name FROM benutzer WHERE age = 1;');
  gleich(await h.zeilen(), [['Aus Python']], 'SQL sieht Python');
  await h.sql("UPDATE benutzer SET name = 'Aus SQL' WHERE age = 1;");
  await h.flaeche.getByText('1 Zeile geändert.').waitFor();
  await tab('Untitled');
  gleich(await python(2, "v.execute('SELECT name FROM benutzer WHERE age = 1').fetchall()"), "[('Aus SQL',)]", 'Python sieht SQL');
  await python(3, 'v.close()');
  await tab('Bestellungen.sql');
  await h.sql('SELECT name FROM benutzer WHERE age = 1;');
  gleich(await h.zeilen(), [['Aus SQL']], 'nach dem Schließen in Python');

  await tab('Untitled');
  gleich(await python(4, "%load_ext sql\n%config SqlMagic.style = '_DEPRECATED_DEFAULT'\n%sql sqlite:///kurs.db"), '', '%sql');
  const ausgabe = await python(5, "%%sql\nINSERT INTO benutzer (name, age) VALUES ('Aus Magie', 2);");
  if (!ausgabe.includes('1 rows affected')) throw new Error(`%%sql: ${ausgabe}`);
  await python(6, "from tinydb import TinyDB\ndb = TinyDB('db.json')\ndb.table('Raeume').insert({'Raumnummer': 'R101', 'Etage': 1})");
  await tab('Bestellungen.sql');
  await h.sql('SELECT name FROM benutzer WHERE age = 2;');
  gleich(await h.zeilen(), [['Aus Magie']], '%%sql');

  await seite.locator('#filebrowser').getByText('db.json').dblclick();
  await h.flaeche.getByText('R101').waitFor({ timeout: 10_000 });
  gleich(await h.zeilen(), [['1', 'R101', '1']], 'TinyDB');
});

for (const ansicht of ['einfach', 'experte']) {
  await pruefe(`Dateien über das Kontextmenü anlegen, ${ansicht}`, async h => {
    const { seite } = h;
    if (ansicht === 'experte') await seite.click('#binf-umschalter');
    const neu = async (eintrag, dateiname) => {
      await seite.locator('.jp-DirListing-content').click({ button: 'right', position: { x: 60, y: 300 } });
      await seite.locator('.lm-Menu-itemLabel', { hasText: eintrag }).click();
      await seite.locator('.jp-Dialog input').fill(dateiname);
      await seite.locator('.jp-Dialog button', { hasText: 'Anlegen' }).click();
    };
    await h.hochladen(['tests/material/kurs/Bestellungen.sql']);
    await h.datei('Bestellungen.sql').waitFor();
    await seite.locator('jp-button[data-command="filebrowser:create-new-directory"], [data-jp-item-name="new-directory"] :is(button, jp-button)').first().click();
    await seite.locator('.jp-DirListing-editor').fill('uebung');
    await seite.keyboard.press('Enter');
    await h.datei('uebung').dblclick();
    await seite.locator('.jp-BreadCrumbs-item', { hasText: 'uebung' }).waitFor();
    await neu('Neue Datenbank', 'bau');
    await h.stand.getByText('bau.db ist noch leer').waitFor({ timeout: 15_000 });
    await h.datei('bau.db').waitFor();
    await neu('Neue SQL-Datei', 'aufgabe.sql');
    await h.flaeche.locator('button', { hasText: 'bau.db' }).click({ timeout: 15_000 });
    await h.stand.getByText('bau.db ist noch leer').waitFor();
    await h.datei('aufgabe.sql').waitFor();
  });
}

await pruefe('Handy', async h => {
  const { seite } = h;
  await seite.locator('.binf-start button', { hasText: 'SQL und Datenbanken' }).tap();
  await h.flaeche.locator('button', { hasText: 'Beispiel ausprobieren' }).tap({ timeout: 20_000 });
  const los = seite.locator('#binf-handy-leiste button', { hasText: 'Ausführen' });
  await h.stand.getByText('Gespeichert').waitFor({ state: 'attached', timeout: 15_000 });
  await los.tap();
  await h.flaeche.locator('.binf-sql-raster').waitFor();
  gleich((await h.zeilen()).length, 5, 'Projekte');
  gleich(await seite.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Breite');
  await h.knopf('Tabellen').tap();
  await h.tabelle('firmen').tap();
  await h.flaeche.getByText('Huber Bau').waitFor();
}, name === 'firefox' ? { viewport: { width: 412, height: 839 }, hasTouch: true } : { viewport: { width: 412, height: 839 }, hasTouch: true, isMobile: true });

await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
