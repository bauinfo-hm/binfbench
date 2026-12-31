/** Bringt Code in eine einheitliche, gut lesbare Form (Ruff als WebAssembly, erst beim ersten Mal geladen). */
import { adresse } from './dienst';

let ruff: Promise<any> | null = null;

async function laden(): Promise<any> {
  const modul = await import(/* webpackIgnore: true */ adresse('ruff_wasm.js'));
  await modul.default({ module_or_path: adresse('ruff_wasm_bg.wasm') });
  return new modul.Workspace(
    { 'line-length': 88, 'target-version': 'py313', format: { 'quote-style': 'preserve' } },
    modul.PositionEncoding.Utf16
  );
}

const MARKE = '# binf-befehl ';

/** Gibt null zurück, wenn der Code einen Schreibfehler enthält und deshalb so bleiben muss. */
export async function aufraeumen(code: string): Promise<string | null> {
  if (!code.trim() || /^\s*%%/.test(code)) {
    return code;
  }
  const werkzeug = await (ruff ??= laden().catch(fehler => {
    ruff = null;
    throw fehler;
  }));
  // Zeilen wie %matplotlib und !pip sind kein Python, sie werden für den Moment zu Kommentaren.
  const python = code.replace(/^([ \t]*)([%!])/gm, `$1${MARKE}$2`);
  try {
    return werkzeug.format(python).replaceAll(MARKE, '').trimEnd();
  } catch {
    return null;
  }
}
