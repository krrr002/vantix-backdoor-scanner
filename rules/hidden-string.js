module.exports = {
  id: 'hidden-string',
  category: 'backdoor',
  severity: 'high',
  confidence: 'likely',
  languages: ['lua', 'js'],
  detector: 'hiddenText',
  firm: true,
  when: { not: { all: [{ side: ['nui'] }, { minified: true }] } },
  escalate: [
    { if: { fact: 'kind', is: 'text' }, severity: 'low', confidence: 'review' },
    { if: { signal: 'dynamic-code' }, severity: 'critical', confidence: 'certain' },
    { if: { all: [{ fact: 'kind', is: 'url' }, { signal: 'http-request' }] }, severity: 'critical' },
  ],
  title: {
    en: 'Text hidden in the code',
    es: 'Texto escondido en el código',
  },
  what: {
    en: 'An address or a piece of code is written with numbers or symbols so it cannot be read at a glance. The scanner decoded it only to show it to you; it was not run.',
    es: 'Hay una dirección o un trozo de código escrito con números o símbolos para que no se pueda leer a simple vista. El escáner lo ha descodificado solo para enseñártelo; no lo ha ejecutado.',
  },
  fix: {
    en: 'Read the decoded text. If it is an address you do not know or code you did not expect, do not use the resource. An honest author has no reason to hide what a script does.',
    es: 'Lee el texto descodificado. Si es una dirección que no conoces o código que no esperabas, no uses el recurso. Un autor honrado no tiene motivo para esconder lo que hace su script.',
  },
};
