/** Zwei Fenster zeigen denselben Inhalt in verschiedener Größe. Hier steht, welche Stelle des einen welcher im anderen entspricht. */
export type Paar = [Element, Element];

/**
 * Sucht zur Höhe y im ersten Fenster die Höhe derselben Stelle im zweiten, beide gemessen am Rand des Fensters.
 * Es geht so tief in die Elemente wie möglich, bei Code also bis zur einzelnen Zeile. Umbrüche dürfen verschieden sein.
 */
export function gegenpunkt(paare: Paar[], y: number, faktor: number): number | null {
  const da = (e: Element) => e.getBoundingClientRect().height > 0;
  const treffen = (liste: Paar[]): Paar | undefined => {
    const offen = liste.filter(([a, b]) => da(a) && da(b) && a.getBoundingClientRect().bottom > y);
    // Nebeneinander stehen zum Beispiel Zeilennummern und Code. Das Breitere ist der Inhalt.
    const darin = offen.filter(([a]) => a.getBoundingClientRect().top <= y);
    return darin.sort(([a], [b]) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0] ?? offen[0];
  };
  let wahl: Paar | undefined = treffen(paare) ?? paare.filter(([a, b]) => da(a) && da(b)).at(-1);
  if (!wahl) {
    return null;
  }
  for (;;) {
    const a: Element = wahl[0];
    const b: Element = wahl[1];
    const tiefer: Paar | undefined = a.children.length === b.children.length && !(a instanceof SVGElement)
      ? treffen([...a.children].map((k, i) => [k, b.children[i]])) : undefined;
    if (!tiefer) {
      const von = a.getBoundingClientRect();
      const nach = b.getBoundingClientRect();
      return y < von.top ? nach.top + (y - von.top) * faktor
        : y > von.bottom ? nach.bottom + (y - von.bottom) * faktor
          : nach.top + ((y - von.top) / von.height) * nach.height;
    }
    wahl = tiefer;
  }
}
