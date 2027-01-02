/** Was sich dieser Browser merkt: Dozentenmodus, geschaffte Fälle und die eigene Werkstatt */
const DOZENT = 'binfbench-dozent'; // derselbe Schalter wie in der Programmierumgebung, siehe extensions/lektion/src/dozent.ts
const ARBEIT = 'binf-zwilling';
export interface IArbeit { fertig: Record<string, string[]>; stand: Record<string, unknown> }
let notdozent = false, notarbeit: IArbeit | null = null; // gilt auch dort, wo der Browser nichts speichern darf
export const istDozent = (): boolean => { try { return localStorage.getItem(DOZENT) === 'an'; } catch { return notdozent; } };
export function dozent(an: boolean): void { notdozent = an; try { if (an) localStorage.setItem(DOZENT, 'an'); else localStorage.removeItem(DOZENT); } catch { /* siehe oben */ } }
export function arbeit(): IArbeit {
  if (notarbeit) return notarbeit;
  try { const a = JSON.parse(localStorage.getItem(ARBEIT) ?? 'null') as Partial<IArbeit> | null; return { fertig: a?.fertig ?? {}, stand: a?.stand ?? {} }; } catch { return { fertig: {}, stand: {} }; }
}
export function merken(a: IArbeit): void { try { localStorage.setItem(ARBEIT, JSON.stringify(a)); notarbeit = null; } catch { notarbeit = a; } }
export function vergessen(): void { notarbeit = null; try { localStorage.removeItem(ARBEIT); } catch { /* dann liegt dort auch nichts */ } }
