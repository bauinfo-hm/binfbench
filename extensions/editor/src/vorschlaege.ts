/** Vorschläge beim Tippen: aus dem Code über den Sprachdienst, ergänzt um das, was nur das laufende Python weiß. */
import {
  Completer,
  CompletionHandler,
  CompletionTriggerKind,
  ICompletionContext,
  ICompletionProvider
} from '@jupyterlab/completer';
import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';

import type { Dokumente } from './dokumente';
import type { Sprachdienst } from './dienst';
import { darstellen, kuerzen } from './texte';

type Eintrag = CompletionHandler.ICompletionItem & { roh?: any; kernel?: { code: string; stelle: number } };

const ARTEN: Record<number, string> = {
  2: 'function', 3: 'function', 4: 'class', 5: 'property', 6: 'variable', 7: 'class', 9: 'module', 10: 'property',
  14: 'keyword', 21: 'constant', 22: 'class'
};
/** Spaltennamen in df["…"] und Dateinamen in open("…") kennt nur das laufende Python. */
const IM_TEXT = /[[(]\s*r?(["'])(?:(?!\1).)*$/;

class Darstellung extends Completer.Renderer {
  constructor(private rendermime: IRenderMimeRegistry) {
    super();
  }
  createDocumentationNode(item: Eintrag): HTMLElement {
    return darstellen(this.rendermime, item.documentation ?? '', item.kernel ? 'text/plain' : 'text/markdown');
  }
}

const hoechstens = <T>(versprechen: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([versprechen, new Promise<null>(r => setTimeout(() => r(null), ms))]);

export class Vorschlaege implements ICompletionProvider<Eintrag> {
  readonly identifier = 'binfbench-editor';
  readonly rank = 1000;
  readonly renderer: Completer.IRenderer;

  constructor(private dokumente: Dokumente, private dienst: Sprachdienst, rendermime: IRenderMimeRegistry) {
    this.renderer = new Darstellung(rendermime);
  }

  async isApplicable({ editor, session }: ICompletionContext): Promise<boolean> {
    return !!editor && (!!this.dokumente.uri(editor.model) || !!session?.kernel);
  }

  shouldShowContinuousHint(sichtbar: boolean, geaendert: any): boolean {
    const neu = geaendert.sourceChange?.map((d: any) => d.insert ?? '').join('') ?? '';
    return neu === '.' || (!sichtbar && /^([\p{L}_/]|["']{1,2})$/u.test(neu));
  }

  async fetch(
    { offset, text }: CompletionHandler.IRequest,
    { editor, session }: ICompletionContext,
    anlass?: CompletionTriggerKind
  ): Promise<CompletionHandler.ICompletionItemsReply<Eintrag>> {
    const zeile = text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset);
    const wort = zeile.match(/[\p{L}\p{N}_]*$/u)![0];
    const von = offset - wort.length;
    const gewollt = anlass === CompletionTriggerKind.Invoked;
    const leer = { start: von, end: offset, items: [] as Eintrag[] };
    // In Zahlen wie 3.5 und hinter # stören Vorschläge nur.
    if (/^\d/.test(wort) || /(^|[^\w])\d+\.$/.test(zeile) || (!gewollt && /^\s*#/.test(zeile))) {
      return leer;
    }
    const imText = IM_TEXT.test(zeile);
    const hinterPunkt = zeile[zeile.length - wort.length - 1] === '.';
    const kernel = session?.kernel?.status === 'idle' ? session.kernel : null;

    const vomDienst = async (): Promise<Eintrag[]> => {
      if (imText || !editor || !this.dokumente.uri(editor.model)) {
        return [];
      }
      const antwort = await this.dokumente.fragen(editor.model, 'completion', offset);
      const roh = (antwort?.items ?? antwort ?? []) as any[];
      const klein = wort.toLowerCase();
      const passt = roh.filter(e => e.label.toLowerCase().startsWith(klein) && (wort.startsWith('_') || !e.label.startsWith('_')));
      return passt
        .sort((a, b) => (a.sortText ?? a.label).localeCompare(b.sortText ?? b.label))
        .map(e => ({ label: e.label, insertText: e.label, type: ARTEN[e.kind] ?? 'text', roh: e }));
    };
    const vomKernel = async () => {
      if (!kernel || !(imText || hinterPunkt || gewollt)) {
        return null;
      }
      const { content } = await kernel.requestComplete({ code: text, cursor_pos: offset });
      return content.status === 'ok' ? content : null;
    };

    const kernelLaeuft = vomKernel().catch(() => null);
    const items = await vomDienst();
    const dazu = await hoechstens(kernelLaeuft, items.length ? 250 : 900);
    if (!dazu?.matches.length) {
      return { ...leer, items };
    }
    if (imText || !items.length) {
      const start = dazu.cursor_start;
      return {
        start,
        end: dazu.cursor_end,
        items: dazu.matches
          .filter(m => !/^[%_]/.test(m) && !/\._/.test(m))
          .map(m => ({ label: m.replace(/^.*\.(?=\w+$)/, imText ? '$&' : ''), insertText: m, type: imText ? 'text' : 'variable' }))
      };
    }
    // Der Kernel liefert je nach Fall „df.spalte“, „.spalte“ oder „spalte“.
    const bekannt = new Set(items.map(i => i.label));
    for (const m of dazu.matches) {
      const name = m.split('.').pop()!;
      if (/^[^\W\d_]\w*$/u.test(name) && !bekannt.has(name)) {
        items.push({
          label: name, insertText: name, type: 'variable',
          kernel: { code: text.slice(0, von) + name, stelle: von + name.length }
        });
      }
    }
    return { ...leer, items };
  }

  async resolve(eintrag: Eintrag, { session }: ICompletionContext): Promise<Eintrag> {
    if (eintrag.documentation) {
      return eintrag;
    }
    if (eintrag.roh) {
      const voll = await this.dienst.fragen('completionItem/resolve', eintrag.roh);
      const doku = voll?.documentation?.value ?? '';
      return { ...eintrag, documentation: doku && kuerzen(doku) };
    }
    if (eintrag.kernel && session?.kernel?.status === 'idle') {
      const { code, stelle } = eintrag.kernel;
      const antwort = await session.kernel.requestInspect({ code, cursor_pos: stelle, detail_level: 0 });
      const inhalt = antwort.content.status === 'ok' ? antwort.content.data['text/plain'] : '';
      return { ...eintrag, documentation: String(inhalt ?? '') };
    }
    return eintrag;
  }
}
