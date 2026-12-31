module.exports = {
  id: 'cfg-missing-resource',
  category: 'maintenance',
  severity: 'medium',
  confidence: 'certain',
  scope: 'server',
  detector: 'ensures',
  title: {
    en: 'server.cfg starts a resource that does not exist',
    es: 'server.cfg arranca un recurso que no existe',
  },
  what: {
    en: 'server.cfg tries to start “{name}”, but there is no resource with that name in your resources folder. The server prints an error on every start, and it usually means a resource was removed or renamed.',
    es: 'server.cfg intenta arrancar «{name}», pero no hay ningún recurso con ese nombre en tu carpeta de recursos. El servidor da un error en cada arranque, y suele indicar que un recurso se borró o cambió de nombre.',
  },
  fix: {
    en: 'Delete that line from server.cfg, or put the resource back.',
    es: 'Borra esa línea de server.cfg o vuelve a poner el recurso.',
  },
};
