const SERVER_KEYS = 'sv_licenseKey|steam_webApiKey|rcon_password|sv_tebexSecret';
const READS = [
  { re: new RegExp('\\bGetConvar\\w*\\s*\\(\\s*[\'"`](' + SERVER_KEYS + ')[\'"`]', 'gi'), view: 'code', vars: { name: 1 }, facts: { serverKey: true } },
  { re: /\bGetConvar\w*\s*\(\s*['"`](mysql_connection_string)['"`]/gi, view: 'code', vars: { name: 1 }, facts: { database: true } },
  {
    re: new RegExp('\\bGetConvar\\w*\\s*\\(\\s*[\'"`](?!(?:' + SERVER_KEYS + '|mysql_connection_string)[\'"`])([^\'"`\\n]*(?:token|key|secret|password)[^\'"`\\n]*)[\'"`]', 'gi'),
    view: 'code',
    vars: { name: 1 },
  },
];

module.exports = {
  id: 'sensitive-convar',
  category: 'secrets',
  severity: 'low',
  confidence: 'review',
  sides: ['server', 'shared', 'unknown'],
  patterns: { lua: READS, js: READS },
  escalate: [
    { if: { all: [{ fact: 'serverKey' }, { any: [{ signal: 'http-request' }, { signal: 'http-exfiltration' }] }] }, severity: 'critical', confidence: 'likely' },
    { if: { fact: 'serverKey' }, severity: 'high', confidence: 'likely' },
    { if: { signal: 'http-exfiltration' }, severity: 'high', confidence: 'likely' },
    { if: { fact: 'database' }, severity: 'medium' },
  ],
  title: {
    en: 'Reads a private server setting',
    es: 'Lee un ajuste privado del servidor',
  },
  what: {
    en: 'This script reads “{name}” from your server configuration. Settings like the licence key, the database connection or API keys are exactly what a backdoor steals.',
    es: 'Este script lee «{name}» de la configuración de tu servidor. Ajustes como la clave de licencia, la conexión a la base de datos o las claves de API son justo lo que roba una puerta trasera.',
  },
  fix: {
    en: 'Check that the resource really needs it (a database library needs the connection; almost nothing needs your licence key) and that it is not sent anywhere.',
    es: 'Comprueba que el recurso lo necesita de verdad (una librería de base de datos necesita la conexión; casi nada necesita tu clave de licencia) y que no lo envía a ningún sitio.',
  },
};
