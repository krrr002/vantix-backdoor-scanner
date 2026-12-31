// Natives the FXServer typings mark as deprecated.
const NATIVES = /\b(CanPlayerStartCommerceSession|DoesPlayerOwnSku|IsPlayerCommerceInfoLoaded|LoadPlayerCommerceData|RequestPlayerCommerceSession|GetHeliTailRotorHealth|SetEntityDistanceCullingRadius|SetPlayerCullingRadius)\s*\(/g;
// Framework entry points and libraries their own authors retired.
const RETIRED = /['"](esx:getSharedObject|QBCore:GetObject)['"]/g;
const RETIRED_LIBRARY = /@(mysql-async|ghmattimysql)\//g;
// Manifest entries the manifest reference marks as deprecated.
const MANIFEST_KEYS = /^[ \t]*(resource_manifest_version|before_level_meta|after_level_meta)\b/gm;
const MANIFEST = /(^|\/)(?:fxmanifest|__resource)\.lua$/;

module.exports = {
  id: 'deprecated-api',
  category: 'maintenance',
  severity: 'low',
  confidence: 'certain',
  sides: ['server', 'client', 'shared', 'unknown'],
  patterns: {
    lua: [
      { re: NATIVES, vars: { name: 1 } },
      { re: RETIRED, view: 'code', vars: { name: 1 } },
      { re: RETIRED_LIBRARY, view: 'code', vars: { name: 1 } },
      { re: MANIFEST_KEYS, path: MANIFEST, vars: { name: 1 } },
    ],
    js: [
      { re: NATIVES, vars: { name: 1 } },
      { re: RETIRED, view: 'code', vars: { name: 1 } },
    ],
  },
  title: {
    en: 'Uses something deprecated',
    es: 'Usa algo obsoleto',
  },
  what: {
    en: 'The script uses “{name}”, which is marked as deprecated and may stop working in a future version.',
    es: 'El script usa «{name}», que está marcado como obsoleto y puede dejar de funcionar en una versión futura.',
  },
  fix: {
    en: 'Look for a newer version of the resource. If you maintain it yourself, replace it with the alternative given in the documentation.',
    es: 'Busca una versión más nueva del recurso. Si lo mantienes tú, sustitúyelo por la alternativa que indica la documentación.',
  },
};
