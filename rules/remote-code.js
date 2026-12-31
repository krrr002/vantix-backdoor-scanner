module.exports = {
  id: 'remote-code',
  category: 'backdoor',
  severity: 'critical',
  confidence: 'likely',
  languages: ['lua', 'js'],
  sides: ['server', 'client', 'shared', 'unknown'],
  detector: 'exec',
  when: {
    all: [
      { not: { fact: 'harmless' } },
      { any: [{ fact: 'fromPlayer' }, { fact: 'inHttpCall' }, { signal: 'http-request', within: 30 }] },
    ],
  },
  escalate: [
    { if: { any: [{ fact: 'fromPlayer' }, { fact: 'fromHttp' }] }, confidence: 'certain' },
  ],
  supersedes: ['dynamic-code'],
  title: {
    en: 'Runs code that comes from outside',
    es: 'Ejecuta código que llega de fuera',
  },
  what: {
    en: 'This script receives text from the internet or from a player and runs it as code. Whoever controls that text can do anything on your server: give themselves permissions, steal data or delete files. This is the most common kind of backdoor.',
    es: 'Este script recibe un texto de internet o de un jugador y lo ejecuta como si fuera código. Quien controle ese texto puede hacer cualquier cosa en tu servidor: darse permisos, robar datos o borrar archivos. Es la forma más habitual de puerta trasera.',
  },
  fix: {
    en: 'If you did not install this on purpose, remove the resource and change the passwords and keys of your server. A normal script never needs to download code: everything it runs should be in its own files.',
    es: 'Si no has instalado esto a propósito, quita el recurso y cambia las contraseñas y claves del servidor. Un script normal no necesita descargar código: todo lo que ejecuta debe estar en sus propios archivos.',
  },
};
