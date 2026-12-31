module.exports = {
  id: 'old-manifest',
  category: 'maintenance',
  severity: 'low',
  confidence: 'certain',
  scope: 'resource',
  detector: 'oldManifest',
  title: {
    en: 'Old manifest format',
    es: 'Manifiesto en formato antiguo',
  },
  what: {
    en: 'This resource uses __resource.lua, the format that came before fxmanifest.lua. It usually means an old script that is no longer maintained.',
    es: 'Este recurso usa __resource.lua, el formato anterior a fxmanifest.lua. Suele indicar un script viejo que ya nadie mantiene.',
  },
  fix: {
    en: 'Rename it to fxmanifest.lua and put fx_version and game at the top, or look for a current version of the resource.',
    es: 'Cámbiale el nombre a fxmanifest.lua y pon fx_version y game al principio, o busca una versión actual del recurso.',
  },
};
