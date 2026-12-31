const TAKES_DATA = /GetPlayerIdentifiers?\s*\(|GetPlayerTokens?\s*\(|GetPlayerEndpoint\s*\(|GetConvar\w*\s*\(|server\.cfg|LoadResourceFile\s*\(/;

module.exports = {
  id: 'http-exfiltration',
  category: 'backdoor',
  severity: 'medium',
  confidence: 'review',
  languages: ['lua', 'js'],
  sides: ['server', 'shared', 'unknown'],
  detector: 'httpPost',
  when: { fact: 'unknownHost' },
  escalate: [
    { if: { fileHas: TAKES_DATA }, severity: 'high', confidence: 'likely' },
    { if: { fact: 'address' }, severity: 'high' },
  ],
  title: {
    en: 'Sends data to an unknown address',
    es: 'Envía datos a una dirección desconocida',
  },
  what: {
    en: "This script sends data to “{host}”, which is not one of the services FiveM scripts normally use. It could be the author's own service, or it could be your server's data leaving.",
    es: 'Este script envía datos a «{host}», que no es uno de los servicios que suelen usar los scripts de FiveM. Puede ser un servicio del autor, o pueden ser datos de tu servidor saliendo.',
  },
  fix: {
    en: 'Look at what is sent. If it includes keys, player identifiers or settings and you do not know who owns that address, do not use the resource. If you trust the address, add it to knownHosts in the configuration.',
    es: 'Mira qué se envía. Si incluye claves, identificadores de jugadores o ajustes y no sabes de quién es esa dirección, no uses el recurso. Si te fías de ella, añádela a knownHosts en la configuración.',
  },
};
