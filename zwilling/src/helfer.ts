/** Kleine Bausteine, gemeinsam mit dem Geometrie-Labor */
import { de as zahl } from '../../geometrie/src/helfer.ts';
export { el, klemme, laden, svg, wenigBewegung, zeichen } from '../../geometrie/src/helfer.ts';
/** Deutsche Schreibweise mit echtem Minuszeichen. Hier geht es oft um Frost. */
export const de = (v: number, stellen?: number): string => zahl(v, stellen).replace('-', '−');
