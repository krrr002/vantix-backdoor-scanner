// Things worth noticing that mean nothing on their own. They are never shown as warnings:
// other rules name them in their conditions ("...and the file also makes a web request").
module.exports = [
  {
    id: 'http-request',
    report: false,
    sides: ['server', 'client', 'shared', 'unknown'],
    patterns: {
      lua: [/\bPerformHttpRequest\w*\s*\(/g],
      js: [
        /(?<![.\w$])fetch\s*\(/g,
        /\bhttps?\s*\.\s*(?:get|request)\s*\(/g,
        /\baxios\b\s*[.(]/g,
        /\bnew\s+XMLHttpRequest\b/g,
        { re: /\brequire\s*\(\s*['"](?:node:)?(?:https?|axios|node-fetch|request|got|undici|superagent)['"]\s*\)/g, view: 'code' },
      ],
    },
  },
];
