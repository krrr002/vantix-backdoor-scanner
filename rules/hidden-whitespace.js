// code pushed off screen: after a long gap on the line, after a huge indent, or below a wall of blank lines.
// Each pattern can only start at one place per gap, so a file made of nothing but gaps is still read in one pass.
const HIDDEN = [
  { re: /\S[ \t]{150,}(?=\S)/g, after: true },
  { re: /(?:^|\n)[ \t]{250,}(?=\S)/g, after: true },
  { re: /(?:^|\S[ \t]*\r?\n)(?:[ \t]*\r?\n){200,}[ \t]*(?=\S)/g, after: true, facts: { blankLines: true } },
];

module.exports = {
  id: 'hidden-whitespace',
  category: 'backdoor',
  severity: 'high',
  confidence: 'likely',
  style: true,
  view: 'text',
  patterns: { lua: HIDDEN, js: HIDDEN },
  escalate: [
    { if: { fact: 'blankLines' }, severity: 'medium', confidence: 'review' },
  ],
  title: {
    en: 'Code hidden behind empty space',
    es: 'Código escondido detrás de espacios',
  },
  what: {
    en: 'There is code after a very long run of spaces or blank lines, so it is off screen when you open the file. There is no normal reason to write code like this.',
    es: 'Hay código detrás de una fila muy larga de espacios o de líneas en blanco, de modo que queda fuera de la pantalla al abrir el archivo. No hay ningún motivo normal para escribir así.',
  },
  fix: {
    en: 'Turn on word wrap in your editor, or scroll right and down, to read what is there. If it is code you did not expect, do not use the resource.',
    es: 'Activa el ajuste de línea de tu editor, o desplázate a la derecha y hacia abajo, para leer lo que hay. Si es código que no esperabas, no uses el recurso.',
  },
};
