/** Was Vite beim Bauen ersetzt: Dateien als Text und Arbeiter in eigener Datei */
declare module '*?raw' {
  const text: string;
  export default text;
}
declare module '*?worker' {
  const Arbeiter: new () => Worker;
  export default Arbeiter;
}
