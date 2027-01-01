/** Nur für die Prüfung der Typen: extensions/ki-fragen/src/gespraech.ts nennt den Typ des Zugangs aus verbindung.ts, und die Datei kennt JupyterLab. Gebaut wird davon nichts. */
declare module '@jupyterlab/apputils' {
  export namespace Dialog {
    interface IBodyWidget<T> {
      getValue?(): T;
    }
    function cancelButton(x?: object): object;
    function createButton(x?: object): object;
    function okButton(x?: object): object;
  }
  export function showDialog(x: object): Promise<any>;
}
declare module '@lumino/widgets' {
  export class Widget {
    node: HTMLElement;
    addClass(name: string): void;
  }
}
