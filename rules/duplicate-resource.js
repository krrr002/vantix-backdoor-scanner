module.exports = {
  id: 'duplicate-resource',
  category: 'maintenance',
  severity: 'medium',
  confidence: 'certain',
  scope: 'server',
  detector: 'duplicates',
  title: {
    en: 'Duplicate resource',
    es: 'Recurso duplicado',
  },
  what: {
    en: 'There is more than one folder called “{name}” ({paths}). FXServer loads only one, and not always the one you expect, so you may be running an old copy.',
    es: 'Hay más de una carpeta llamada «{name}» ({paths}). FXServer solo carga una, y no siempre la que esperas, así que puedes estar ejecutando una copia vieja.',
  },
  fix: {
    en: 'Keep a single copy and move or delete the others out of the resources folder.',
    es: 'Deja una sola copia y mueve o borra las demás fuera de la carpeta resources.',
  },
};
