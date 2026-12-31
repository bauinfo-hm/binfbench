/** Macht die Meldungen und Beschreibungen des Sprachdienstes für Lernende lesbar. */
import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';

import type { IHinweis } from './dienst';

const ARTEN: Record<string, string> = {
  function: 'Funktion',
  method: 'Methode',
  class: 'Klasse',
  variable: 'Variable',
  constant: 'Konstante',
  parameter: 'Parameter',
  property: 'Eigenschaft',
  module: 'Modul',
  type: 'Typ'
};
const MAX_ZEILEN = 5;

export function hinweisText({ message, code }: IHinweis): string {
  const namen = [...message.matchAll(/["„]([^"“”]+)["“”]/g)].map(t => t[1]);
  const erste = message.split('\n')[0];
  switch (code) {
    case 'reportUndefinedVariable':
      return `„${namen[0]}“ gibt es noch nicht. Ist es ein Tippfehler, oder fehlt die Zeile, die „${namen[0]}“ anlegt?`;
    case 'reportAttributeAccessIssue':
      return `${erste}\nPrüfe die Schreibweise nach dem Punkt. Mit Strg+Leertaste siehst du, was möglich ist.`;
    case 'reportOperatorIssue':
      return /str|Literal\['/.test(message)
        ? `${erste}\nText und Zahlen lassen sich nicht direkt verrechnen. Mit int(…) oder float(…) wird aus Text eine Zahl, mit str(…) aus einer Zahl Text.`
        : erste;
    default:
      return erste;
  }
}

/** Kürzt sehr lange Beschreibungen: bei mehreren Varianten nur die erste, bei vielen Parametern nur die ersten. */
export function kuerzen(markdown: string): string {
  return markdown.replace(/```python\n([\s\S]*?)\n```/g, (_, code: string) => {
    let zusatz = '';
    let art = '';
    code = code.replace(/^\((\w+)\)\s*/, (_, wort: string) => {
      art = ARTEN[wort] ?? '';
      return '';
    });
    const anfaenge = [...code.matchAll(/^def /gm)].map(t => t.index!);
    if (anfaenge.length > 1) {
      zusatz = `\n\n*und ${anfaenge.length - 1} weitere Varianten*`;
      code = code.slice(anfaenge[0], anfaenge[1]).trimEnd();
    }
    const zeilen = code.split('\n');
    if (zeilen.length > MAX_ZEILEN) {
      const rest = zeilen.length - MAX_ZEILEN - 1;
      code = [...zeilen.slice(0, MAX_ZEILEN), `    # … und ${rest} weitere Angaben`, zeilen.at(-1)].join('\n');
    }
    return `${art ? `*${art}*\n\n` : ''}\`\`\`python\n${code}\n\`\`\`${zusatz}`;
  });
}

export function darstellen(rendermime: IRenderMimeRegistry, inhalt: string, art = 'text/markdown'): HTMLElement {
  const huelle = document.createElement('div');
  huelle.className = 'binf-doku';
  const anzeige = rendermime.createRenderer(art);
  void anzeige.renderModel(rendermime.createModel({ data: { [art]: inhalt } }));
  huelle.append(anzeige.node);
  return huelle;
}
