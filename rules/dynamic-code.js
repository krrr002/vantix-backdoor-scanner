module.exports = {
  id: 'dynamic-code',
  category: 'backdoor',
  severity: 'medium',
  confidence: 'review',
  languages: ['lua', 'js'],
  sides: ['server', 'client', 'shared', 'unknown'],
  detector: 'exec',
  when: { not: { fact: 'harmless' } },
  escalate: [
    { if: { signal: 'http-request' }, severity: 'high' },
    { if: { side: ['client'] }, severity: 'low' },
  ],
  title: {
    en: 'Runs code built on the fly',
    es: 'Ejecuta código creado sobre la marcha',
  },
  what: {
    en: 'This script turns a piece of text into code and runs it while the server is on. The scanner cannot see what that text will be. Some frameworks do this on purpose to load their own modules, but it is also how hidden code gets run.',
    es: 'Este script convierte un texto en código y lo ejecuta con el servidor en marcha. El escáner no puede saber qué contendrá ese texto. Algunos frameworks lo hacen a propósito para cargar sus propios módulos, pero también es la forma de ejecutar código escondido.',
  },
  fix: {
    en: "Find out where that text comes from. If it comes from the resource's own files, it is fine. If it comes from the internet, a player, a database or something you cannot trace, do not use the resource.",
    es: 'Averigua de dónde sale ese texto. Si sale de los archivos del propio recurso, está bien. Si viene de internet, de un jugador, de una base de datos o de algo que no puedes seguir, no uses el recurso.',
  },
};
