module.exports = {
  id: 'http-handler',
  category: 'backdoor',
  severity: 'medium',
  confidence: 'review',
  sides: ['server', 'shared', 'unknown'],
  patterns: {
    lua: [/\bSetHttpHandler\s*\(/g],
    js: [/\bSetHttpHandler\s*\(/g],
  },
  title: {
    en: 'Opens a web address on your server',
    es: 'Abre una dirección web en tu servidor',
  },
  what: {
    en: 'This script answers web requests sent to your server from the internet, without going through the game. Anyone who knows the address can call it. Some tools need this (admin panels, live maps), but it is also a way to control a server from outside.',
    es: 'Este script responde a peticiones web que llegan a tu servidor desde internet, sin pasar por el juego. Cualquiera que conozca la dirección puede llamarla. Algunas herramientas lo necesitan (paneles de administración, mapas en vivo), pero también sirve para controlar un servidor desde fuera.',
  },
  fix: {
    en: 'Check what the address does and whether it asks for a password or key. If the resource has no reason to be reachable from a browser, remove that part.',
    es: 'Mira qué hace esa dirección y si pide contraseña o clave. Si el recurso no tiene motivo para ser accesible desde un navegador, quita esa parte.',
  },
};
