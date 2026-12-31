const direct = { fact: 'exposure', is: 'direct' };
const weak = { fact: 'exposure', is: 'weak' };

module.exports = {
  id: 'unsafe-event',
  category: 'events',
  severity: 'medium',
  confidence: 'review',
  languages: ['lua', 'js'],
  sides: ['server', 'shared', 'unknown'],
  detector: 'clientGrant',
  // direct: a value from the player reaches the call unchecked. weak: only a lower bound is checked.
  // open: nothing from the player is used, but nothing limits how often it can be triggered.
  escalate: [
    { if: { all: [direct, { fact: 'gated' }] }, severity: 'medium', confidence: 'review' },
    { if: { all: [direct, { fact: 'valuable' }, { not: { fact: 'branches' } }] }, severity: 'critical', confidence: 'certain' },
    { if: { all: [direct, { fact: 'valuable' }] }, severity: 'critical', confidence: 'likely' },
    { if: { all: [direct, { not: { fact: 'branches' } }] }, severity: 'high', confidence: 'certain' },
    { if: direct, severity: 'high', confidence: 'likely' },
    { if: { all: [weak, { fact: 'gated' }] }, drop: true },
    { if: { all: [weak, { fact: 'valuable' }] }, severity: 'high', confidence: 'likely' },
    { if: weak, severity: 'medium', confidence: 'likely' },
  ],
  // the scanner guessed that this helper is reachable by players; it did not see the event itself
  soften: { fact: 'inferred' },
  supersedes: ['resource-control'],
  title: {
    en: 'Event that gives things away without checking',
    es: 'Evento que da cosas sin comprobar',
  },
  what: {
    en: 'The event “{event}” gives money, items, weapons, jobs or permissions using values sent by the player, without properly checking who is asking or how much. With a cheat menu anyone can trigger it and give themselves whatever they want.',
    es: 'El evento «{event}» da dinero, objetos, armas, trabajos o permisos usando valores que envía el jugador, sin comprobar bien quién lo pide ni cuánto pide. Con un menú de trampas cualquiera puede lanzarlo y darse lo que quiera.',
  },
  fix: {
    en: 'The server must never trust what the client sends. Work out the amount and the item on the server, check that the player has the right job or permission, is near the right place, and cannot repeat it nonstop.',
    es: 'El servidor nunca debe fiarse de lo que manda el cliente. Calcula en el servidor la cantidad y el objeto, comprueba que el jugador tiene el trabajo o el permiso, que está cerca del sitio y que no puede repetirlo sin parar.',
  },
};
