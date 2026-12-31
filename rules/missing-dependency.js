module.exports = {
  id: 'missing-dependency',
  category: 'maintenance',
  severity: 'medium',
  confidence: 'certain',
  scope: 'server',
  detector: 'dependencies',
  title: {
    en: 'A resource it depends on is missing',
    es: 'Falta un recurso del que depende',
  },
  what: {
    en: 'This resource needs “{name}”, which is not in your resources folder. It will not start, or it will fail when used.',
    es: 'Este recurso necesita «{name}», que no está en tu carpeta de recursos. No arrancará, o fallará al usarlo.',
  },
  fix: {
    en: 'Install “{name}”, or remove the dependency if it is no longer used.',
    es: 'Instala «{name}», o quita la dependencia si ya no se usa.',
  },
};
