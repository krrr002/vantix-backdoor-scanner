const DOWNLOADER = /\b(?:curl|wget|powershell|pwsh|certutil|bitsadmin|mshta|Invoke-WebRequest|Invoke-Expression|bash\s+-c|nc\s+-e)\b/i;

module.exports = {
  id: 'system-command',
  category: 'backdoor',
  severity: 'high',
  confidence: 'likely',
  sides: ['server', 'client', 'shared', 'unknown'],
  patterns: {
    lua: [/\bos\s*\.\s*execute\s*\(/g, /\bio\s*\.\s*popen\s*\(/g],
    js: [
      { re: /\brequire\s*\(\s*['"](?:node:)?child_process['"]\s*\)/g, view: 'code' },
      /\bprocess\s*\.\s*binding\s*\(/g,
    ],
  },
  escalate: [
    { if: { lineHas: DOWNLOADER }, severity: 'critical', confidence: 'certain' },
    { if: { any: [{ signal: 'http-request' }, { fileHas: DOWNLOADER }] }, severity: 'critical' },
  ],
  title: {
    en: 'Runs system commands',
    es: 'Ejecuta comandos del sistema',
  },
  what: {
    en: 'This script can start programs on the machine that hosts your server, outside FiveM. That is enough to download malware, read your files or shut the machine down.',
    es: 'Este script puede lanzar programas en la máquina donde está tu servidor, fuera de FiveM. Con eso basta para descargar un virus, leer tus archivos o apagar la máquina.',
  },
  fix: {
    en: 'Almost no FiveM script needs this. If you do not know why it is there, remove that part or do not use the resource.',
    es: 'Casi ningún script de FiveM lo necesita. Si no sabes por qué está ahí, quita esa parte o no uses el recurso.',
  },
};
