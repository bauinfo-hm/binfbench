/** Kleine Helfer zum Bauen von Elementen. Texte kommen nie als HTML hinein. */
export function el<K extends keyof HTMLElementTagNameMap>(
  art: K, klasse = '', text = '', ...kinder: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(art);
  e.className = klasse;
  e.append(...(text ? [text] : []), ...kinder);
  return e;
}

export function knopf(text: string, tun: () => unknown, klasse = ''): HTMLButtonElement {
  const k = el('button', klasse, text);
  k.type = 'button';
  k.addEventListener('click', () => void tun());
  return k;
}
