module.exports = {
  id: 'open-command',
  category: 'events',
  severity: 'low',
  confidence: 'review',
  languages: ['lua', 'js'],
  sides: ['server'],
  detector: 'commands',
  // A command registered as unrestricted can be run by any player.
  when: { not: { fact: 'checksCaller' } },
  escalate: [
    { if: { fact: 'powerful' }, severity: 'high', confidence: 'likely' },
  ],
  title: {
    en: 'Command open to everyone',
    es: 'Comando abierto a todos',
  },
  what: {
    en: 'The command “/{name}” is registered without restriction, so any player can run it. That is fine for things like /me, but not if it gives items, money or permissions, or changes the server.',
    es: 'El comando «/{name}» está registrado sin restricción, así que cualquier jugador puede usarlo. No pasa nada en comandos como /me, pero sí si da objetos, dinero o permisos, o cambia algo del servidor.',
  },
  fix: {
    en: "If only staff should use it, register it as restricted (third value true) and grant it with add_ace, or check the player's permission at the start of the command.",
    es: 'Si solo debe usarlo el staff, regístralo como restringido (tercer valor en true) y dalo con add_ace, o comprueba el permiso del jugador al principio del comando.',
  },
};
