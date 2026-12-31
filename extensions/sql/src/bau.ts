/** Kleine Helfer für die Oberfläche */
export function el<K extends keyof HTMLElementTagNameMap>(art: K, klasse = '', ...inhalt: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(art);
  if (klasse) {
    e.className = klasse;
  }
  e.append(...inhalt);
  return e;
}

export function knopf(text: string, hilfe: string, tun: () => unknown, klasse = ''): HTMLButtonElement {
  const k = el('button', klasse, text);
  k.type = 'button';
  k.title = hilfe;
  k.addEventListener('click', () => void tun());
  return k;
}
