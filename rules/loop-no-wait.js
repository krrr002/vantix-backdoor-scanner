module.exports = {
  id: 'loop-no-wait',
  category: 'performance',
  severity: 'high',
  confidence: 'likely',
  style: true,
  languages: ['lua', 'js'],
  sides: ['server', 'client', 'shared', 'unknown'],
  detector: 'loops',
  when: {
    all: [
      { not: { fact: 'tick' } },
      { not: { fact: 'pauses' } },
      { not: { fact: 'leaves' } },
      { any: [{ fact: 'forever' }, { fact: 'waitsOnGame' }] },
    ],
  },
  escalate: [
    { if: { not: { fact: 'forever' } }, severity: 'medium', confidence: 'review' },
  ],
  title: {
    en: 'Loop without a pause',
    es: 'Bucle sin pausa',
  },
  what: {
    en: 'This loop has no Wait inside. If it runs like this, the script gets stuck and can freeze the server or the game. This is an estimate from reading the code, not a measurement.',
    es: 'Este bucle no tiene ningún Wait dentro. Si llega a ejecutarse así, el script se queda atascado y puede congelar el servidor o el juego. Es una estimación hecha leyendo el código, no una medida real.',
  },
  fix: {
    en: 'Add a Wait inside the loop: Wait(0) if it must run every frame, a longer one if not.',
    es: 'Añade un Wait dentro del bucle: Wait(0) si debe ejecutarse en cada fotograma, uno más largo si no.',
  },
};
