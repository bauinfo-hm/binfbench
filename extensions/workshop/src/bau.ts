/** Kleine Helfer zum Bauen der Oberfläche. Die Piktogramme liegen in extension/src/symbole.ts. */
export function el<K extends keyof HTMLElementTagNameMap>(name: K, klasse = '', ...inhalt: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(name);
  if (klasse) {
    e.className = klasse;
  }
  e.append(...inhalt);
  return e;
}

export function symbol(name: string): SVGElement {
  const halter = document.createElement('div');
  halter.innerHTML = `<svg class="binf-symbol" viewBox="0 0 24 24" aria-hidden="true"><use href="#binf-symbol-${name}"/></svg>`;
  return halter.firstElementChild as SVGElement;
}

export function knopf(zeichen: string, text: string, tun: () => unknown, hilfe = ''): HTMLButtonElement {
  const k = el('button', '', symbol(zeichen), el('span', '', text));
  k.type = 'button';
  k.title = hilfe;
  k.addEventListener('click', () => void tun());
  return k;
}
