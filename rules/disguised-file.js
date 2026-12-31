module.exports = {
  id: 'disguised-file',
  category: 'backdoor',
  severity: 'high',
  confidence: 'likely',
  scope: 'resource',
  detector: 'disguised',
  escalate: [
    { if: { fact: 'loaded' }, severity: 'critical', confidence: 'certain' },
  ],
  title: {
    en: 'A file that is not what it looks like',
    es: 'Archivo que no es lo que parece',
  },
  what: {
    en: '“{file}” is named like an image, font, sound or data file, but it contains code or is loaded as code. This is used to hide code where nobody looks.',
    es: '«{file}» tiene nombre de imagen, fuente, sonido o datos, pero contiene código o se carga como código. Se usa para esconder código donde nadie mira.',
  },
  fix: {
    en: 'Open the file with a text editor. If it contains code, do not use the resource.',
    es: 'Abre el archivo con un editor de texto. Si contiene código, no uses el recurso.',
  },
};
