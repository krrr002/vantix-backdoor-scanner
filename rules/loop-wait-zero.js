module.exports = {
  id: 'loop-wait-zero',
  category: 'performance',
  severity: 'medium',
  confidence: 'review',
  style: true,
  languages: ['lua', 'js'],
  sides: ['server', 'client', 'shared', 'unknown'],
  detector: 'loops',
  when: {
    all: [
      { fact: 'everyFrame' },
      { not: { fact: 'polls' } },
      { any: [{ side: ['server'] }, { not: { fact: 'needsFrame' } }] },
    ],
  },
  escalate: [
    { if: { side: ['server'] }, confidence: 'likely' },
  ],
  title: {
    en: 'Loop that runs every frame',
    es: 'Bucle que se repite en cada fotograma',
  },
  what: {
    en: "This loop uses Wait(0), so it runs on every frame, and it does not seem to do anything that needs it. Many loops like this lower players' FPS or load the server. This is an estimate from reading the code, not a measurement.",
    es: 'Este bucle usa Wait(0), así que se ejecuta en cada fotograma, y no parece hacer nada que lo necesite. Muchos bucles así bajan los FPS de los jugadores o cargan el servidor. Es una estimación hecha leyendo el código, no una medida real.',
  },
  fix: {
    en: 'Wait longer when there is nothing to do (Wait(500) or Wait(1000)) and keep Wait(0) only while the player is close or there is something to draw.',
    es: 'Espera más cuando no haya nada que hacer (Wait(500) o Wait(1000)) y deja Wait(0) solo mientras el jugador esté cerca o haya algo que dibujar.',
  },
};
