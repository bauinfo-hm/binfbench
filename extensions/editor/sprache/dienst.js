// Startet den Sprachdienst (basedpyright) in einem Web Worker und reicht ihm Dateien nach.
importScripts('pyright.worker.js');

addEventListener('message', ({ data }) => {
  if (data.type === 'browser/boot') {
    // Ein Worker reicht. Ein zweiter bräuchte noch einmal so viel Arbeitsspeicher.
    self.app.createBackgroundAnalysis = () => undefined;
  } else if (data.type === 'binf/dateien') {
    const app = self.app;
    app.serverOptions.serviceProvider.fs().apply(data.dateien);
    app.workspaceFactory.items().forEach(w => w.service.invalidateAndForceReanalysis(1));
  }
});
