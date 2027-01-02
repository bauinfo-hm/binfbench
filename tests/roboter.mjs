// Startet das Programm vom Raspbot ohne Roboter, für die Browsertests.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const programm = fileURLToPath(new URL('../seite/roboter/raspbot_bench.py', import.meta.url));

/** bench: Adresse der Seite, die den Roboter ansprechen darf */
export async function roboterStarten(bench) {
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const HOME = mkdtempSync(join(tmpdir(), 'roboter-'));
  let prozess;
  const neu = () => new Promise((ok, nein) => {
    prozess = spawn('python3', [programm, '--probe', '--name', 'Roboter 3', '--port', port, '--bench', bench], { env: { ...process.env, HOME }, stdio: ['ignore', 'pipe', 'inherit'] });
    prozess.on('exit', code => nein(new Error(`Programm des Roboters beendet: ${code}`)));
    prozess.stdout.on('data', text => {
      const code = /Zugangscode: (\d{6})/.exec(text)?.[1];
      code && ok(code);
    });
  });
  const code = await neu();
  return { port, code, neu, beenden: () => prozess.kill() };
}
