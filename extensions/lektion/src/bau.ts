/** Kleine Helfer zum Bauen von Elementen. Texte kommen nie als HTML hinein. */
export function el<K extends keyof HTMLElementTagNameMap>(art: K, klasse = '', ...kinder: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(art);
  e.className = klasse;
  e.append(...kinder);
  return e;
}

export function knopf(text: string, tun: () => unknown, klasse = '', hilfe = ''): HTMLButtonElement {
  const k = el('button', klasse, text);
  k.type = 'button';
  k.title = hilfe;
  k.addEventListener('click', () => void tun());
  return k;
}

/** Kurzer Text mit `Code` und **Fett** */
export function satz(text: string, klasse = ''): HTMLParagraphElement {
  const p = el('p', klasse);
  for (const teil of text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/)) {
    p.append(/^`.+`$/.test(teil) ? el('code', '', teil.slice(1, -1)) : /^\*\*.+\*\*$/.test(teil) ? el('strong', '', teil.slice(2, -2)) : teil);
  }
  return p;
}

export function herunterladen(name: string, inhalt: string): void {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([inhalt], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
