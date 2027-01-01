/** Aus dem Schnitt wird eine Zeichnung im Maßstab, mit Schraffur und den Kanten dahinter. Gerechnet von ifc-lite, in diesem Browser. */
import { COMMON_SCALES, createSectionConfig, Drawing2DGenerator, exportToSVG, PAPER_SIZES } from '@ifc-lite/drawing-2d';

import { el, fragen, hinweis, speichern } from './oberflaeche.ts';
import type { Umgebung } from './umgebung.ts';

const HOECHSTENS = 4000;

export async function zeichnung(u: Umgebung): Promise<void> {
  const { szene } = u, s = szene.schnitt, lage = szene.schnittlage;
  if (!s || !lage) {
    return;
  }
  const [von, bis] = szene.spannweite(s.achse), tiefe = s.achse === 'hoehe' ? 1.5 : bis - von;
  const teile = u.teile.filter(t => szene.zuSehen(t) && t.kiste.min[lage.achse] - tiefe <= lage.lage && t.kiste.max[lage.achse] + tiefe >= lage.lage);
  if (teile.length > HOECHSTENS) {
    return hinweis(`Für eine Zeichnung sind das zu viele Bauteile (${teile.length.toLocaleString('de-DE')}). Blende aus, was du nicht brauchst.`);
  }
  hinweis('Die Zeichnung wird gerechnet …', 2500);
  await new Promise(f => setTimeout(f, 60));
  const titel = { hoehe: 'Grundriss', laengs: 'Schnitt längs', quer: 'Schnitt quer' }[s.achse];
  let svg: string, massstab: string;
  try {
    const rechner = new Drawing2DGenerator();
    await rechner.initialize();
    const bild = await rechner.generate(teile.map(t => {
      const { ecken, dreiecke } = szene.koerper(t), [r, g, b] = t.stuecke[0].farbe;
      return { expressId: t.nr, ifcType: t.klasse, positions: ecken, normals: new Float32Array(ecken.length), indices: dreiecke, color: [r, g, b, 1] as [number, number, number, number] };
    }), { ...createSectionConfig(lage.achse, lage.lage, { projectionDepth: tiefe }), plane: { axis: lage.achse, position: lage.lage, flipped: s.umgekehrt } }, { includeProjection: true, includeEdges: true, includeHiddenLines: false, useGPU: false });
    rechner.dispose();
    const k = bild.bounds, breit = k.max.x - k.min.x, hoch = k.max.y - k.min.y, papier = PAPER_SIZES.A3_LANDSCAPE;
    // Der größte übliche Maßstab, der noch auf A3 passt
    const m = COMMON_SCALES.filter(x => x.factor >= 20).sort((a, b) => a.factor - b.factor).find(x => (breit * 1000) / x.factor < papier.width - 40 && (hoch * 1000) / x.factor < papier.height - 60) ?? COMMON_SCALES[COMMON_SCALES.length - 1];
    massstab = `1:${m.factor}`;
    svg = exportToSVG(bild, { paperSize: papier, scale: m, showHatching: true, showHiddenLines: false, title: titel });
  } catch (e) {
    console.error(e);
    return hinweis('Aus diesem Schnitt ließ sich keine Zeichnung machen.');
  }
  const bild = el('img', 'zeichnung'), daten = new Blob([svg], { type: 'image/svg+xml' });
  bild.src = URL.createObjectURL(daten);
  bild.alt = `${titel} im Maßstab ${massstab}`;
  if ((await fragen(`${titel}, ${massstab} auf A3`, [bild], 'Als SVG speichern', undefined, 'Schließen')) !== null) {
    speichern(`${titel}.svg`, daten);
  }
  URL.revokeObjectURL(bild.src);
}
