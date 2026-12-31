module.exports = {
  id: 'long-line',
  category: 'backdoor',
  severity: 'medium',
  confidence: 'review',
  languages: ['lua', 'js'],
  sides: ['server', 'client', 'shared', 'unknown'],
  detector: 'longLine',
  // being unreadable is the finding itself
  firm: true,
  escalate: [
    { if: { any: [{ fact: 'obfuscator' }, { signal: 'http-request' }, { signal: 'dynamic-code' }] }, severity: 'high', confidence: 'likely' },
  ],
  title: {
    en: 'Unreadable code on a single line',
    es: 'Código ilegible en una sola línea',
  },
  what: {
    en: 'A huge amount of code is squeezed into one line or written so that it cannot be understood. That does not prove it is harmful, but nobody can review it, and this is where backdoors are usually hidden.',
    es: 'Hay muchísimo código apretado en una sola línea o escrito para que no se entienda. Eso no demuestra que sea dañino, pero nadie puede revisarlo, y es donde suelen esconderse las puertas traseras.',
  },
  fix: {
    en: 'Ask the author for the readable version. If the script comes from a leak site or a “free scripts” page, do not trust it.',
    es: 'Pide al autor la versión legible. Si el script viene de una web de filtraciones o de «scripts gratis», desconfía.',
  },
};
