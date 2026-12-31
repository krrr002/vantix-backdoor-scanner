const CALLS = [/\bExecuteCommand\s*\(/g, /\b(?:Start|Stop)Resource\s*\(/g];

module.exports = {
  id: 'resource-control',
  category: 'backdoor',
  severity: 'low',
  confidence: 'review',
  sides: ['server', 'shared', 'unknown'],
  patterns: { lua: CALLS, js: CALLS },
  escalate: [
    { if: { lineHas: /add_principal|add_ace|remove_ace|rcon_password|sv_licenseKey|add_\w*permission/ }, severity: 'high', confidence: 'likely' },
    { if: { inHandler: true }, severity: 'medium' },
  ],
  title: {
    en: 'Runs server commands or controls other resources',
    es: 'Ejecuta comandos del servidor o controla otros recursos',
  },
  what: {
    en: 'This script runs commands on the server console or starts and stops other resources. A script with that power can grant permissions, switch off your anticheat or change settings.',
    es: 'Este script ejecuta comandos en la consola del servidor o arranca y para otros recursos. Con ese poder se pueden dar permisos, apagar tu anticheat o cambiar ajustes.',
  },
  fix: {
    en: 'Check which command it runs and whether a player can influence it. An ordinary gameplay script should not need this.',
    es: 'Mira qué comando ejecuta y si un jugador puede influir en él. Un script de juego normal no debería necesitarlo.',
  },
};
