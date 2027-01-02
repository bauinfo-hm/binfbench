/** Packt das Programm für den Roboter in ein Notebook. Sein Jupyter kann es ausführen, ein Terminal braucht niemand. */
import { PageConfig } from '@jupyterlab/coreutils';

export async function einrichtungLaden(name: string): Promise<void> {
  const antwort = await fetch(`${PageConfig.getBaseUrl()}roboter/raspbot_bench.py`);
  if (!antwort.ok) {
    throw new Error(String(antwort.status));
  }
  // Ein Text in JSON ist auch in Python ein gültiger Text.
  const code = [
    `PROGRAMM = ${JSON.stringify(await antwort.text())}`,
    'import subprocess, sys',
    'if sys.platform == "emscripten":',
    '    sys.exit("Das hier ist die BINF Bench in deinem Browser, nicht der Roboter. Öffne im WLAN des Roboters http://192.168.1.11:8889, zieh diese Datei dort hinein und führe sie dort aus.")',
    'from pathlib import Path',
    'datei = Path.home() / "raspbot_bench.py"',
    'datei.write_text(PROGRAMM, "utf-8")',
    `ergebnis = subprocess.run([sys.executable, str(datei), "--name", ${JSON.stringify(name)}, "--einrichten"], capture_output=True, text=True)`,
    'print(ergebnis.stdout, ergebnis.stderr)'
  ].join('\n');
  const notebook = {
    nbformat: 4, nbformat_minor: 5,
    metadata: { kernelspec: { name: 'python3', display_name: 'Python 3', language: 'python' } },
    cells: [
      { cell_type: 'markdown', id: 'hinweis', metadata: {}, source: '# Roboter für die BINF Bench einrichten\n\nKlick oben im Menü auf **Run** und dann auf **Run All Cells**. Nach ein paar Sekunden steht unten „Fertig“.' },
      { cell_type: 'code', id: 'einrichten', metadata: { jupyter: { source_hidden: true } }, execution_count: null, outputs: [], source: code }
    ]
  };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(notebook)], { type: 'application/x-ipynb+json' }));
  link.download = 'Roboter-einrichten.ipynb';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
