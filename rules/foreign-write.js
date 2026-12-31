module.exports = {
  id: 'foreign-write',
  category: 'backdoor',
  severity: 'high',
  confidence: 'likely',
  languages: ['lua', 'js'],
  sides: ['server', 'shared', 'unknown'],
  detector: 'foreignWrite',
  escalate: [
    { if: { all: [{ fact: 'serverFiles' }, { fact: 'near' }] }, severity: 'critical' },
    { if: { fact: 'serverFiles' }, severity: 'critical', confidence: 'review' },
    { if: { fact: 'sure' }, confidence: 'certain' },
    { if: { not: { fact: 'near' } }, confidence: 'review' },
  ],
  title: {
    en: 'Writes outside its own folder',
    es: 'Escribe fuera de su carpeta',
  },
  what: {
    en: 'This script changes files that are not its own: other resources, server.cfg or the txAdmin data. This is how a backdoor copies itself into other scripts or adds itself as an administrator.',
    es: 'Este script modifica archivos que no son suyos: otros recursos, server.cfg o los datos de txAdmin. Así es como una puerta trasera se copia a otros scripts o se añade como administrador.',
  },
  fix: {
    en: 'A resource should only save data inside its own folder. Check which file it writes and what it puts in it. If you do not recognize it, remove the resource and scan the rest of your server again.',
    es: 'Un recurso solo debería guardar datos dentro de su propia carpeta. Mira qué archivo escribe y qué mete en él. Si no lo reconoces, quita el recurso y vuelve a analizar el resto del servidor.',
  },
};
