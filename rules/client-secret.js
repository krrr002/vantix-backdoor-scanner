module.exports = {
  id: 'client-secret',
  category: 'secrets',
  severity: 'high',
  confidence: 'certain',
  detector: 'secrets',
  when: { clientVisible: true },
  escalate: [
    { if: { any: [{ fact: 'kind', is: 'bot-token' }, { fact: 'kind', is: 'connection' }, { fact: 'kind', is: 'private-key' }] }, severity: 'critical' },
    { if: { fact: 'kind', is: 'keyed' }, confidence: 'likely' },
  ],
  title: {
    en: 'Private data in a file players receive',
    es: 'Dato privado en un archivo que reciben los jugadores',
  },
  what: {
    en: "This file is downloaded to every player's computer and it contains a webhook, token, password or key. Anyone can read it and use it: flood your Discord, get into your database or pretend to be your bot.",
    es: 'Este archivo se descarga en el ordenador de cada jugador y contiene un webhook, un token, una contraseña o una clave. Cualquiera puede leerlo y usarlo: llenar tu Discord de mensajes, entrar en tu base de datos o hacerse pasar por tu bot.',
  },
  fix: {
    en: 'Move it to a file only the server loads (server_script) or to server.cfg, and replace it with a new one: the old one may already have been copied.',
    es: 'Muévelo a un archivo que solo cargue el servidor (server_script) o a server.cfg, y cámbialo por uno nuevo: el anterior ya ha podido copiarse.',
  },
};
