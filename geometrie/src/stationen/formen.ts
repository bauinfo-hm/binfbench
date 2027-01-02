/** Grundkörper für „Verbinden und Abziehen“ und die Werkstatt. Der Bezugspunkt ist immer die Mitte der Unterseite. */
import { kurz, type V3 } from '../helfer.ts';
import { K, type Koerper } from '../kern.ts';

export interface ITeil { form: string; b: number; t: number; h: number; x: number; y: number; z: number; w: number }
export const FORMEN: Record<string, string> = { quader: 'Quader', zylinder: 'Zylinder', rohr: 'Liegender Zylinder', kugel: 'Kugel', dach: 'Prisma', kegel: 'Kegel' };
export const ZEICHEN: Record<string, string> = {
  quader: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9', zylinder: 'M5 6c0-4 14-4 14 0v12c0 4-14 4-14 0zM5 6c0 4 14 4 14 0', rohr: 'M6 5c-4 0-4 14 0 14h12c4 0 4-14 0-14zM6 5c4 0 4 14 0 14',
  kugel: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M3 12c0 4 18 4 18 0', dach: 'M3 18l6-12 12 3v9l-6 2zM9 6l6 14M3 18l12 2', kegel: 'M12 3l7 15c0 4-14 4-14 0zM5 18c0-3 14-3 14 0'
};
const RUND = 48;
/** b ist die Ausdehnung in x, t in y, h in z. Runde Formen sind bei ungleichen Maßen gestreckt. */
export function bauen(p: ITeil, aufschlag = 0): Koerper {
  const [b, t, h] = [p.b, p.t, p.h].map(v => Math.max(v, 0.01) + aufschlag);
  let k: Koerper;
  if (p.form === 'zylinder') k = K.Manifold.cylinder(h, 0.5, 0.5, RUND).scale([b, t, 1]);
  else if (p.form === 'kegel') k = K.Manifold.cylinder(h, 0.5, 0, RUND).scale([b, t, 1]);
  else if (p.form === 'rohr') k = K.Manifold.cylinder(t, 0.5, 0.5, RUND, true).scale([b, h, 1]).rotate([90, 0, 0]).translate([0, 0, h / 2]);
  else if (p.form === 'kugel') k = K.Manifold.sphere(0.5, RUND).scale([b, t, h]).translate([0, 0, h / 2]);
  else if (p.form === 'dach') k = K.Manifold.extrude([[-b / 2, 0], [b / 2, 0], [0, h]], t, 0, 0, 1, true).rotate([90, 0, 0]);
  else k = K.Manifold.cube([b, t, h], true).translate([0, 0, h / 2]);
  return k.rotate([0, 0, p.w]).translate([p.x, p.y, p.z - aufschlag / 2]);
}
export const mitte = (p: ITeil): V3 => [p.x, p.y, p.z + p.h / 2];
const z = (v: number) => kurz(v, 3).replace('.', '').replace(',', '.');
/** Dasselbe in OpenSCAD, einer Sprache für Bauanleitungen */
export function alsScad(p: ITeil): string {
  const wo = `translate([${z(p.x)}, ${z(p.y)}, ${z(p.z)}])${p.w ? ` rotate([0, 0, ${z(p.w)}])` : ''}`;
  if (p.form === 'zylinder') return `${wo} scale([${z(p.b)}, ${z(p.t)}, 1]) cylinder(h = ${z(p.h)}, d = 1);`;
  if (p.form === 'kegel') return `${wo} scale([${z(p.b)}, ${z(p.t)}, 1]) cylinder(h = ${z(p.h)}, d1 = 1, d2 = 0);`;
  if (p.form === 'rohr') return `${wo} translate([0, 0, ${z(p.h / 2)}]) rotate([90, 0, 0]) scale([${z(p.b)}, ${z(p.h)}, 1]) cylinder(h = ${z(p.t)}, d = 1, center = true);`;
  if (p.form === 'kugel') return `${wo} translate([0, 0, ${z(p.h / 2)}]) scale([${z(p.b)}, ${z(p.t)}, ${z(p.h)}]) sphere(d = 1);`;
  if (p.form === 'dach') return `${wo} rotate([90, 0, 0]) linear_extrude(${z(p.t)}, center = true) polygon([[${z(-p.b / 2)}, 0], [${z(p.b / 2)}, 0], [0, ${z(p.h)}]]);`;
  return `${wo} translate([0, 0, ${z(p.h / 2)}]) cube([${z(p.b)}, ${z(p.t)}, ${z(p.h)}], center = true);`;
}
