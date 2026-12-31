/** Entfernt alles, was geheim ist oder auf eine Person schließen lässt. */
export function bereinigen(text: string): string {
  return text
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[E-Mail]')
    .replace(/\bhm-[a-z0-9_]+/gi, '[Kennung]')
    .replace(/\b(bearer|token|key|schlüssel|password|passwort|secret|code|state)(["']?\s*[:=]\s*["']?|\s+)[\w.~+/-]{8,}=*/gi, '$1 [entfernt]')
    .replace(/(https?:\/\/)[^\s/@]+@/gi, '$1')
    .replace(/(https?:\/\/[^\s?#"'“”<>]+)[?#][^\s"'“”<>]*/gi, '$1')
    // Namen von Personen und Projekten stehen in Adressen hinter dem Server.
    .replace(/(https?:\/\/[^\s/"'“”<>]+)\/[^\s"'“”<>]*/gi, '$1/…')
    .replace(/(\/|\\)(Users|home|Benutzer)\1[^\s/\\"']+/gi, '$1$2$1…')
    .replace(/[„"'][^„“"'\n]+\.(ipynb|py|sql|db|sqlite|csv|xlsx?|json|ifc|zip|txt|md|pdf|png|jpe?g)[“"']/gi, '„[Datei].$1“')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[entfernt]')
    .slice(0, 600);
}

/** Name und Hauptversion des Browsers sowie das System, mehr nicht */
export function geraet(kennung: string): string {
  const t =
    kennung.match(/(Edg)\/(\d+)/) ?? kennung.match(/(OPR)\/(\d+)/) ?? kennung.match(/(Firefox|FxiOS)\/(\d+)/) ??
    kennung.match(/(Chrome|CriOS)\/(\d+)/) ?? kennung.match(/(Version)\/(\d+)(?=.*Safari)/);
  const namen: Record<string, string> = { Edg: 'Edge', OPR: 'Opera', FxiOS: 'Firefox', CriOS: 'Chrome', Version: 'Safari' };
  const system = /iPhone|iPad/.test(kennung) ? 'iOS' : /Android/.test(kennung) ? 'Android' : /Windows/.test(kennung) ? 'Windows'
    : /Mac OS X/.test(kennung) ? 'macOS' : /CrOS/.test(kennung) ? 'ChromeOS' : /Linux/.test(kennung) ? 'Linux' : 'unbekanntes System';
  return `${t ? `${namen[t[1]] ?? t[1]} ${t[2]}` : 'unbekannter Browser'}, ${system}`;
}
