const TerserPlugin = require('terser-webpack-plugin');

// Blockly kommt schon verkleinert. Ein zweiter Durchgang macht es kaputt: Blöcke lassen sich dann nicht mehr verbinden.
const verkleinern = (datei, karte, optionen) => {
  const [code] = Object.values(datei);
  return code.includes('blocklyToolboxCategory') && code.length > 400_000
    ? { code }
    : TerserPlugin.terserMinify(datei, karte, optionen);
};

module.exports = {
  optimization: { minimizer: [new TerserPlugin({ minify: verkleinern, parallel: false, extractComments: false })] }
};
