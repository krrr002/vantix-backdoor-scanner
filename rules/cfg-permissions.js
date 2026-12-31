module.exports = {
  id: 'cfg-permissions',
  category: 'secrets',
  severity: 'low',
  confidence: 'review',
  patterns: {
    cfg: [/^[ \t]*add_(?:ace|principal|filesystem_permission|convar_permission)\b/gm],
  },
  escalate: [
    // everyone gets every command, or an identifier gets handed a wildcard
    { if: { lineHas: /add_ace\s+builtin\.everyone\s+"?(?:command|\*|command\.\*)"?\s+allow/i }, severity: 'critical', confidence: 'certain' },
    { if: { lineHas: /add_filesystem_permission\b.*\bwrite\b/i }, severity: 'medium' },
  ],
  title: {
    en: 'Permissions granted in server.cfg',
    es: 'Permisos concedidos en server.cfg',
  },
  what: {
    en: 'These lines grant permissions: who can use admin commands, and which resources can read or write files or settings outside their own folder. They are not a problem in themselves, but they are the list to review if something goes wrong.',
    es: 'Estas líneas conceden permisos: quién puede usar comandos de administrador y qué recursos pueden leer o escribir archivos o ajustes fuera de su carpeta. No son un problema por sí mismas, pero son la lista que hay que revisar si algo va mal.',
  },
  fix: {
    en: 'Read them one by one and delete the ones you do not recognise. Never give builtin.everyone anything you would not give a stranger.',
    es: 'Léelas una a una y borra las que no reconozcas. Nunca des a builtin.everyone nada que no le darías a un desconocido.',
  },
};
