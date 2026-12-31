const WRITES = [/\bSetResourceKvp\w*\s*\(/g];

module.exports = {
  id: 'kvp-write',
  category: 'backdoor',
  severity: 'medium',
  confidence: 'review',
  sides: ['server', 'shared', 'unknown'],
  patterns: { lua: WRITES, js: WRITES },
  // Saving data is what KVP is for. It only matters next to code that is built and run at runtime.
  when: { signal: 'dynamic-code' },
  title: {
    en: 'Saves data and runs code in the same file',
    es: 'Guarda datos y ejecuta código en el mismo archivo',
  },
  what: {
    en: 'This script stores data permanently on the server (KVP) and also runs code built on the fly. Together, that is a way to keep hidden code alive even after the original download is gone.',
    es: 'Este script guarda datos de forma permanente en el servidor (KVP) y además ejecuta código creado sobre la marcha. Juntas, las dos cosas permiten mantener vivo un código escondido aunque la descarga original ya no exista.',
  },
  fix: {
    en: 'Check what is stored and whether what is stored is later run as code. If so, do not use the resource.',
    es: 'Mira qué se guarda y si lo guardado se ejecuta después como código. Si es así, no uses el recurso.',
  },
};
