/** Verbindung zum Sprachdienst: Er liest den Code, ohne ihn auszuführen, und läuft als Web Worker im Browser. */
import { PageConfig } from '@jupyterlab/coreutils';

export interface IOrt {
  line: number;
  character: number;
}
export interface IBereich {
  start: IOrt;
  end: IOrt;
}
export interface IHinweis {
  range: IBereich;
  message: string;
  severity?: number;
  code?: string;
}

export const adresse = (datei: string) =>
  new URL('sprache/' + datei, new URL(PageConfig.getBaseUrl(), location.href)).href;

interface IVerzeichnis {
  /** Name beim Import → Datei mit den Beschreibungen */
  module: Record<string, string>;
  /** Module aus einer einzelnen Datei statt aus einem Ordner */
  einzeln: string[];
  /** Datei → andere Dateien, auf die sie aufbaut */
  braucht: Record<string, string[]>;
}

const EINSTELLUNGEN = {
  analysis: {
    typeCheckingMode: 'off',
    extraPaths: ['/pakete'],
    autoImportCompletions: false,
    // Nur Hinweise, die beim Lernen helfen. Strengere Typregeln verwirren hier eher.
    diagnosticSeverityOverrides: {
      reportUndefinedVariable: 'error',
      reportAttributeAccessIssue: 'warning',
      reportCallIssue: 'warning',
      reportArgumentType: 'warning',
      reportIndexIssue: 'warning',
      reportOperatorIssue: 'warning',
      reportPossiblyUnbound: 'none',
      reportOptionalMemberAccess: 'none',
      reportMissingImports: 'none'
    }
  }
};

export class Sprachdienst {
  private worker: Worker | null = null;
  private start: Promise<void> | null = null;
  private nummer = 0;
  private offen = new Map<number, (ergebnis: any) => void>();
  private verzeichnis: IVerzeichnis = { module: {}, einzeln: [], braucht: {} };
  private geladen = new Map<string, Promise<void>>();

  /** Meldet Hinweise zu einer Zelle oder Datei. */
  beiHinweisen: (uri: string, hinweise: IHinweis[]) => void = () => undefined;

  /** Neue Beschreibungen sind angekommen. Was vorher über Namen aus Paketen gemeldet wurde, gilt nicht mehr. */
  beiNeuenPaketen: () => void = () => undefined;

  /** Solange Beschreibungen fehlen, wären Hinweise wie „DataFrame gibt es nicht“ falsch. */
  laedt = 0;

  bereit(): Promise<void> {
    return (this.start ??= this.starten());
  }

  melden(method: string, params: unknown): void {
    this.worker?.postMessage({ jsonrpc: '2.0', method, params });
  }

  fragen<T = any>(method: string, params: unknown): Promise<T | null> {
    const id = ++this.nummer;
    return new Promise(fertig => {
      this.offen.set(id, fertig);
      this.worker!.postMessage({ jsonrpc: '2.0', id, method, params });
    });
  }

  dateien(dateien: Record<string, string>): void {
    this.worker?.postMessage({ type: 'binf/dateien', dateien });
  }

  /** Lädt die Beschreibungen der Pakete, die im Code importiert werden. Gibt es nichts Neues, passiert nichts. */
  async pakete(code: string): Promise<void> {
    const namen = new Set<string>();
    for (const [, liste] of code.matchAll(/^[ \t]*import[ \t]+(.+)$/gm)) {
      liste.split(',').forEach(teil => namen.add(teil.trim().split(/[.\s]/)[0]));
    }
    for (const [, name] of code.matchAll(/^[ \t]*from[ \t]+(\w+)/gm)) {
      namen.add(name);
    }
    const dateien = [...namen].map(n => this.verzeichnis.module[n]).filter(Boolean);
    await Promise.all(dateien.map(d => this.paket(d)));
  }

  private paket(datei: string): Promise<void> {
    let laeuft = this.geladen.get(datei);
    if (!laeuft) {
      this.laedt++;
      laeuft = (async () => {
        const antwort = await fetch(adresse(`typen/${datei}.json.gz`));
        if (!antwort.ok) {
          throw new Error(`${datei}: ${antwort.status}`);
        }
        const strom = antwort.body!.pipeThrough(new DecompressionStream('gzip'));
        this.dateien(await new Response(strom).json());
        // Eine Rückfrage, die es nicht gibt: Kommt die Antwort, hat der Dienst die Dateien, und alle älteren Meldungen sind da.
        await this.fragen('binf/angekommen', null);
        this.beiNeuenPaketen();
      })().catch(fehler => {
        console.warn('Beschreibungen nicht geladen:', fehler);
        this.geladen.delete(datei);
      }).finally(() => this.laedt--);
      this.geladen.set(datei, laeuft);
      const weitere = (this.verzeichnis.braucht[datei] ?? []).map(d => this.paket(d));
      return Promise.all([laeuft, ...weitere]).then(() => undefined);
    }
    return laeuft;
  }

  private async starten(): Promise<void> {
    this.verzeichnis = await (await fetch(adresse('typen/verzeichnis.json'))).json();
    const worker = (this.worker = new Worker(adresse('dienst.js')));
    worker.onmessage = ({ data }) => this.empfangen(data);
    worker.onerror = fehler => console.error('Sprachdienst:', fehler.message);
    worker.postMessage({ type: 'browser/boot', mode: 'foreground' });

    // Leere Platzhalter, damit „import nu…“ schon vor dem Laden der Pakete Vorschläge macht
    const files: Record<string, string> = {
      '/projekt/__builtins__.pyi': 'def display(*objs: object, **kwargs: object) -> None: ...\ndef get_ipython() -> object: ...\n'
    };
    for (const name of Object.keys(this.verzeichnis.module)) {
      files[this.verzeichnis.einzeln.includes(name) ? `/pakete/${name}.py` : `/pakete/${name}/__init__.py`] = '';
    }
    const markdown = { contentFormat: ['markdown'], documentationFormat: ['markdown'] };
    await this.fragen('initialize', {
      processId: null,
      locale: 'de',
      rootUri: 'file:///projekt',
      workspaceFolders: [{ uri: 'file:///projekt', name: 'projekt' }],
      initializationOptions: { files },
      capabilities: {
        workspace: { configuration: true },
        notebookDocument: { synchronization: { dynamicRegistration: false } },
        textDocument: {
          hover: markdown,
          completion: { completionItem: markdown },
          signatureHelp: {
            signatureInformation: { ...markdown, parameterInformation: { labelOffsetSupport: true }, activeParameterSupport: true }
          }
        }
      }
    });
    this.melden('initialized', {});
  }

  private empfangen(n: any): void {
    if (n.method === 'workspace/configuration') {
      const result = n.params.items.map((i: any) => (i.section === 'basedpyright' ? EINSTELLUNGEN : {}));
      this.worker!.postMessage({ jsonrpc: '2.0', id: n.id, result });
    } else if (n.method === 'textDocument/publishDiagnostics') {
      this.beiHinweisen(n.params.uri, n.params.diagnostics);
    } else if (n.method && n.id !== undefined) {
      this.worker!.postMessage({ jsonrpc: '2.0', id: n.id, result: null });
    } else if (n.id !== undefined) {
      this.offen.get(n.id)?.(n.result ?? null);
      this.offen.delete(n.id);
    }
  }
}
