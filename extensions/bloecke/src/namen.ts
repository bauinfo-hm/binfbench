import { baum, kinder } from './sprache.ts';
import type { INamen } from './leiste.ts';

/** Sucht Variablen und Funktionen, die im Notebook schon einen Namen haben. */
export function namen(quellen: string[]): INamen {
  const variablen = new Set<string>();
  const funktionen = new Map<string, number>();
  for (const quelle of quellen) {
    const text = (k: { from: number; to: number }) => quelle.slice(k.from, k.to);
    baum(quelle).cursor().iterate(k => {
      const teile = () => kinder(k.node);
      if (k.name === 'AssignStatement' || k.name === 'ForStatement') {
        for (const t of teile()) {
          if (['AssignOp', 'in'].includes(t.name)) {
            break;
          }
          if (t.name === 'VariableName') {
            variablen.add(text(t));
          }
        }
      } else if (k.name === 'FunctionDefinition') {
        const [n, liste] = teile().filter(t => ['VariableName', 'ParamList'].includes(t.name));
        const parameter = liste ? kinder(liste).filter((t, i, alle) => t.name === 'VariableName' && [',', '('].includes(alle[i - 1]?.name)) : [];
        parameter.filter(t => text(t) !== 'self').forEach(t => variablen.add(text(t)));
        if (n && k.node.parent?.name === 'Script') {
          funktionen.set(text(n), parameter.length);
        }
      }
    });
  }
  return { variablen: [...variablen], funktionen: [...funktionen].map(([name, anzahl]) => ({ name, anzahl })) };
}
