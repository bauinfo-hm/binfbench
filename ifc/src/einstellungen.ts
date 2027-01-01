/** Ersatz für PageConfig aus JupyterLab: liest dieselbe jupyter-lite.json, damit die Adresse der Dienste nur einmal dasteht. */
const einstellungen: Record<string, unknown> = await fetch(new URL('../jupyter-lite.json', document.baseURI))
  .then(a => a.json()).then(j => j['jupyter-config-data'] ?? {}).catch(() => ({}));

export const PageConfig = { getOption: (name: string): string => String(einstellungen[name] ?? '') };
