module.exports = {
  id: 'odd-manifest-file',
  category: 'backdoor',
  severity: 'high',
  confidence: 'likely',
  scope: 'resource',
  detector: 'manifestEntries',
  escalate: [
    { if: { fact: 'why', is: 'node_modules' }, confidence: 'review' },
  ],
  title: {
    en: 'The manifest loads a file that does not belong',
    es: 'El manifiesto carga un archivo que no encaja',
  },
  what: {
    en: 'The manifest loads “{file}” as code. It is hidden, has an extension that is not a script, or sits inside node_modules. Those are typical places to hide code nobody reviews.',
    es: 'El manifiesto carga «{file}» como código. Está oculto, tiene una extensión que no es de script o está dentro de node_modules. Son sitios típicos para esconder código que nadie revisa.',
  },
  fix: {
    en: 'Open that file and see what is in it. If it is not normal code of the resource, remove it from the manifest or do not use the resource.',
    es: 'Abre ese archivo y mira qué contiene. Si no es código normal del recurso, quítalo del manifiesto o no uses el recurso.',
  },
};
