import { PageConfig } from '@jupyterlab/coreutils';

/** Die Roboter-Umgebung läuft in workshop/index.html, mit denselben Erweiterungen und eigenem Speicher. */
export const WORKSHOP = PageConfig.getOption('binfBereich') === 'workshop';

/** Name einer Ablage. Beide Umgebungen teilen sich eine Adresse, in der Programmierumgebung bleibt jeder Name, wie er war. */
export const eigenerName = (name: string): string => (WORKSHOP ? `${name}-workshop` : name);
