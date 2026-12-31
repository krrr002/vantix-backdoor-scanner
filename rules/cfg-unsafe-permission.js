module.exports = {
  id: 'cfg-unsafe-permission',
  category: 'secrets',
  severity: 'medium',
  confidence: 'certain',
  patterns: {
    cfg: [/^[ \t]*add_unsafe\w*permission\b/gm],
  },
  title: {
    en: 'Broad permission granted to a resource',
    es: 'Permiso amplio concedido a un recurso',
  },
  what: {
    en: 'Your server.cfg lets a resource do something FXServer blocks by default: start programs on the machine or run extra threads. If that resource were malicious, nothing would hold it back.',
    es: 'Tu server.cfg permite a un recurso hacer algo que FXServer bloquea por defecto: lanzar programas en la máquina o ejecutar hilos extra. Si ese recurso fuera malicioso, nada lo frenaría.',
  },
  fix: {
    en: 'Keep the line only if you know why that resource needs it. If you do not remember adding it, remove it.',
    es: 'Deja la línea solo si sabes por qué ese recurso lo necesita. Si no recuerdas haberla puesto, quítala.',
  },
};
