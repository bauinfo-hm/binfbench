// Prüft Open3D in der gebauten Seite: node tests/open3d/ansicht.spec.mjs [chromium|firefox|webkit] [dist]
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist'] = process.argv.slice(2);
const wurzel = resolve(dist);
const zelle = quelle => ({ cell_type: 'code', metadata: {}, execution_count: null, outputs: [], source: quelle });
const buch = zellen => JSON.stringify({
  cells: zellen.map((q, i) => ({ ...zelle(q), id: `z${i}` })), nbformat: 4, nbformat_minor: 5,
  metadata: { kernelspec: { display_name: 'Python (Pyodide)', language: 'python', name: 'python' }, language_info: { name: 'python' } }
});
const extra = {
  'Kurs.ipynb': readFileSync(new URL('./material/Punktwolken_Open3D.ipynb', import.meta.url), 'utf8'),
  'Grenzen.ipynb': buch([
    '!pip install open3d',
    'import open3d as o3d\nfor tun in (lambda: o3d.geometry.VoxelGrid, lambda: o3d.geometry.PointCloud().voxel_downsample(1)):\n    try:\n        tun()\n    except AttributeError as fehler:\n        print(fehler)',
    // LAS schreiben, mit laspy lesen, alle Geometriearten in Landeskoordinaten zeigen
    `import laspy, numpy as np
kopf = laspy.LasHeader(point_format=3, version="1.2")
kopf.offsets, kopf.scales = [4468000, 5333000, 500], [0.001] * 3
las = laspy.LasData(kopf)
z = np.random.default_rng(0).uniform(0, 1, (5000, 3))
las.x, las.y, las.z = (z * [6, 4, 0.02] + [4468100, 5333100, 515]).T
las.write("test.las")
pcd = o3d.geometry.PointCloud(o3d.utility.Vector3dVector(laspy.read("test.las").xyz))
kugel = o3d.geometry.TriangleMesh.create_sphere(0.8).translate([4468102, 5333102, 516]).paint_uniform_color([0.99, 0.33, 0.33])
achsen = o3d.geometry.TriangleMesh.create_coordinate_frame(1, [4468100, 5333100, 515])
kasten = pcd.get_axis_aligned_bounding_box()
o3d.visualization.draw_geometries([pcd, kugel, achsen, kasten], window_name="Vermessung", width=700, height=400)`,
    `import time
n = 1_000_000
r = np.random.default_rng(0)
p = np.column_stack([r.uniform(0, 20, n), r.uniform(0, 10, n), r.normal(0, 0.01, n)])
p[:200000, 2] = r.uniform(0, 3, 200000)
gross = o3d.geometry.PointCloud(o3d.utility.Vector3dVector(p))
def zeit(name, tun):
    s = time.time(); e = tun(); print(f"{name}: {time.time() - s:.1f} s"); return e
klein = zeit("Ausdünnen 1 Mio", lambda: gross.voxel_down_sample(0.05))
zeit("Ebene 1 Mio", lambda: gross.segment_plane(0.03, 3, 1000))
teil = gross.random_down_sample(0.1)
zeit("Normalen 100000", teil.estimate_normals)
zeit("Ausreißer 100000", lambda: teil.remove_statistical_outlier(20, 2.0))
zeit("DBSCAN 100000", lambda: teil.cluster_dbscan(0.2, 10))
zeit("Anzeigen 1 Mio", lambda: o3d.visualization.draw_geometries([gross]))`,
    `kugel.compute_vertex_normals()
probe = kugel.sample_points_uniformly(800)
probe.paint_uniform_color([0, 0.2, 0.8])
o3d.visualization.draw_geometries([probe], point_show_normal=True, front=[0, -1, 0.2], up=[0, 0, 1], lookat=kugel.get_center(), zoom=0.8)
fenster = o3d.visualization.Visualizer()
fenster.create_window(height=300)
fenster.add_geometry(kugel)
fenster.get_render_option().background_color = [0.1, 0.1, 0.1]
fenster.run()
kugel.paint_uniform_color([0.1, 0.6, 0.3])
fenster.update_geometry(kugel)
fenster.poll_events()
fenster.update_renderer()
fenster.destroy_window()`
  ])
};
const verzeichnis = JSON.parse(readFileSync(join(wurzel, 'api/contents/all.json')));
for (const [datei, text] of Object.entries(extra)) {
  verzeichnis.content.push({ ...verzeichnis.content[0], name: datei, path: datei, size: text.length, type: 'notebook', format: 'json', content: null });
}
const arten = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer((anfrage, antwort) => {
  const pfad = decodeURIComponent(new URL(anfrage.url, 'http://x').pathname);
  if (pfad === '/api/contents/all.json') return antwort.end(JSON.stringify(verzeichnis));
  if (pfad.startsWith('/files/') && extra[pfad.slice(7)]) return antwort.end(extra[pfad.slice(7)]);
  let datei = normalize(join(wurzel, pfad));
  try {
    if (!datei.startsWith(wurzel)) throw 0;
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
mkdirSync('test-results', { recursive: true });
const browser = await playwright[name].launch(name === 'chromium' ? { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
let fehler = 0;
const pruefe = (titel, ok, mehr = '') => { if (!ok) fehler++; console.log(`${ok ? 'ok    ' : 'FEHLER'}  ${titel}${ok ? '' : ' ' + mehr}`); };

const durchlaufen = async datei => {
  // Jedes Notebook in einem frischen Browser, sonst öffnet JupyterLab das vorige wieder mit.
  const kontext = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'de-DE', deviceScaleFactor: 2 });
  const seite = await kontext.newPage();
  seite.on('console', m => { if (/WebGL|GL_/.test(m.text()) && !/ReadPixels/.test(m.text())) console.log('        Konsole:', m.text().slice(0, 200)); });
  await seite.goto(`http://localhost:${server.address().port}/lab/index.html?ansicht=experte&path=${datei}`);
  const zellen = seite.locator('.jp-Notebook:visible .jp-CodeCell');
  await zellen.first().waitFor({ timeout: 60_000 });
  const anzahl = JSON.parse(extra[datei]).cells.filter(z => z.cell_type === 'code').length;
  const texte = [];
  for (let i = 0; i < anzahl; i++) {
    const z = zellen.nth(i);
    await z.locator('.cm-content').click();
    await seite.keyboard.press('Shift+Enter');
    await z.locator('.jp-InputPrompt', { hasText: /\[\d+\]/ }).waitFor({ timeout: 120_000 });
    await seite.waitForTimeout(500);
    texte.push(await z.locator('.jp-OutputArea').innerText().catch(() => ''));
    const kaputt = await z.locator('[data-mime-type="application/vnd.jupyter.error"], [data-mime-type="application/vnd.jupyter.stderr"]').count();
    pruefe(`${datei} Zelle ${i + 1} läuft`, !kaputt, texte[i].slice(-600));
  }
  return { seite, zellen, texte };
};
// Anteil der Bildpunkte, die nicht weiß sind
const bunt = async (seite, leinwand) => {
  const bild = (await leinwand.screenshot()).toString('base64');
  return seite.evaluate(async b => {
    const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${b}`)).blob());
    const c = new OffscreenCanvas(i.width, i.height).getContext('2d');
    c.drawImage(i, 0, 0);
    const d = c.getImageData(0, 0, i.width, i.height).data;
    let n = 0;
    for (let k = 0; k < d.length; k += 4) if (Math.min(d[k], d[k + 1], d[k + 2]) < 240) n++;
    return n / (d.length / 4);
  }, bild);
};

{
  const { seite, zellen } = await durchlaufen('Kurs.ipynb');
  const ansicht = zellen.nth(0).locator('.o3a'), leinwand = ansicht.locator('canvas');
  await ansicht.scrollIntoViewIfNeeded();
  await seite.waitForTimeout(800);
  pruefe('Raum ist zu sehen', (await bunt(seite, leinwand)) > 0.1);
  await ansicht.screenshot({ path: `test-results/${name}-raum.png` });
  const k = await leinwand.boundingBox();
  const vorher = await leinwand.screenshot();
  await seite.mouse.move(k.x + 300, k.y + 200);
  await seite.mouse.down();
  await seite.mouse.move(k.x + 420, k.y + 230, { steps: 4 });
  await seite.mouse.up();
  await seite.waitForTimeout(300);
  const gedreht = await leinwand.screenshot();
  pruefe('Ziehen dreht', !vorher.equals(gedreht));
  await seite.mouse.wheel(0, -300);
  await seite.waitForTimeout(300);
  pruefe('Mausrad zoomt', !gedreht.equals(await leinwand.screenshot()));
  await ansicht.getByRole('button', { name: 'Von oben' }).click();
  await seite.waitForTimeout(300);
  await seite.mouse.click(k.x + k.width / 2, k.y + k.height / 2);
  const marke = await ansicht.locator('.marke').innerText();
  const [x, y] = marke.match(/-?\d+,\d+/g).map(t => Number(t.replace(',', '.')));
  pruefe('Klick in die Mitte zeigt die Raummitte', Math.abs(x - 3) < 0.15 && Math.abs(y - 2) < 0.15, marke);
  await ansicht.screenshot({ path: `test-results/${name}-oben.png` });
  for (const i of [2, 3]) {
    const a = zellen.nth(i).locator('.o3a');
    await a.scrollIntoViewIfNeeded();
    await seite.waitForTimeout(800);
    pruefe(`Ansicht in Zelle ${i + 1} ist zu sehen`, (await bunt(seite, a.locator('canvas'))) > 0.05);
    await a.screenshot({ path: `test-results/${name}-zelle${i + 1}.png` });
  }
  await seite.screenshot({ path: `test-results/${name}-notebook.png` });
  await ansicht.scrollIntoViewIfNeeded();
  await seite.waitForTimeout(800);
  pruefe('Nach dem Zurückblättern ist der Raum wieder da', (await bunt(seite, ansicht.locator('canvas'))) > 0.1);
  await seite.context().close();
}
{
  const { seite, zellen, texte } = await durchlaufen('Grenzen.ipynb');
  pruefe('Fehlende Befehle melden sich verständlich', /VoxelGrid.*Browser-Fassung/.test(texte[1]) && /voxel_down_sample/.test(texte[1]), texte[1]);
  console.log(texte[3].split('\n').filter(z => / s$/.test(z)).map(z => '        ' + z).join('\n'));
  for (const [i, n] of [[2, 0], [3, 0], [4, 0], [4, 1]]) {
    const a = zellen.nth(i).locator('.o3a').nth(n);
    await a.scrollIntoViewIfNeeded();
    await seite.waitForTimeout(2000);
    pruefe(`Ansicht in Zelle ${i + 1} ist zu sehen`, (await bunt(seite, a.locator('canvas'))) > 0.02);
    await a.screenshot({ path: `test-results/${name}-grenzen${i + 1}-${n}.png` });
  }
  await seite.context().close();
}
await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
