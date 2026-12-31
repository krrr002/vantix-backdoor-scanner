module.exports = {
  id: 'sql-concat',
  category: 'events',
  severity: 'medium',
  confidence: 'review',
  languages: ['lua', 'js'],
  sides: ['server', 'shared', 'unknown'],
  detector: 'sql',
  escalate: [
    { if: { fact: 'fromPlayer' }, severity: 'critical', confidence: 'certain' },
    { if: { fact: 'valueSlot' }, severity: 'high', confidence: 'likely' },
  ],
  title: {
    en: 'Database query built by joining text',
    es: 'Consulta a la base de datos montada pegando texto',
  },
  what: {
    en: 'The query is built by pasting variables into the text. If one of them comes from a player, they can rewrite the query to read or wipe your whole database (SQL injection).',
    es: 'La consulta se construye pegando variables dentro del texto. Si alguna viene de un jugador, puede reescribir la consulta para leer o borrar toda tu base de datos (inyección SQL).',
  },
  fix: {
    en: 'Use parameters: write ? in the query and pass the values separately, for example MySQL.query("SELECT * FROM users WHERE id = ?", { id }).',
    es: 'Usa parámetros: escribe ? en la consulta y pasa los valores aparte, por ejemplo MySQL.query("SELECT * FROM users WHERE id = ?", { id }).',
  },
};
