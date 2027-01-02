// Startet das Programm vom Raspbot ohne Roboter, für die Browsertests.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const programm = fileURLToPath(new URL('../seite/roboter/raspbot_bench.py', import.meta.url));

/** bench: Adresse der Seite, die den Roboter ansprechen darf */
export async function roboterStarten(bench, ...mehr) {
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const HOME = mkdtempSync(join(tmpdir(), 'roboter-'));
  let prozess;
  const neu = () => new Promise((ok, nein) => {
    prozess = spawn('python3.11', [programm, '--probe', '--name', 'Roboter 3', '--port', port, '--bench', bench, ...mehr], { env: { ...process.env, HOME }, stdio: ['ignore', 'pipe', 'inherit'] });
    prozess.on('exit', code => nein(new Error(`Programm des Roboters beendet: ${code}`)));
    prozess.stdout.on('data', text => {
      /ist bereit/.test(text) && ok();
    });
  });
  await neu();
  return { port, neu, beenden: () => prozess.kill() };
}

/** Öffnet das Fenster „Roboter“ und verbindet mit dem nachgestellten. */
export async function verbinden(seite, roboter, code = '') {
  const fenster = seite.locator('#binf-roboter');
  if (!(await fenster.isVisible())) await seite.locator('.jp-NotebookPanel').getByRole('button', { name: 'Roboter', exact: true }).click({ timeout: 60_000 });
  const knopf = fenster.locator('.binf-r-kopf').getByRole('button', { name: 'Verbinden' });
  if (await knopf.isVisible()) await knopf.click();
  const andere = fenster.locator('details', { hasText: 'Andere Adresse' });
  if (!(await andere.getAttribute('open').then(x => x !== null))) await andere.locator('summary').click();
  await fenster.getByLabel('Adresse', { exact: true }).fill(`localhost:${roboter.port}`);
  await fenster.getByLabel('Zugangscode, falls nötig').fill(code);
  await andere.getByRole('button', { name: 'Verbinden' }).click();
  return fenster;
}
