// The catalog. To add a rule: write its file next to this one, add it to the list, add a "hit"
// and a "pass" example under tests/fixtures/<id>/ and raise the version.
// A new version means older scans can no longer be compared warning by warning.
const version = '2026.12.1';

const rules = [
  require('./remote-code'),
  require('./dynamic-code'),
  require('./hidden-string'),
  require('./system-command'),
  require('./foreign-write'),
  require('./odd-manifest-file'),
  require('./disguised-file'),
  require('./hidden-whitespace'),
  require('./long-line'),
  require('./http-exfiltration'),
  require('./http-handler'),
  require('./resource-control'),
  require('./kvp-write'),
  require('./unsafe-event'),
  require('./open-command'),
  require('./sql-concat'),
  require('./client-secret'),
  require('./sensitive-convar'),
  require('./cfg-unsafe-permission'),
  require('./cfg-permissions'),
  require('./loop-no-wait'),
  require('./loop-wait-zero'),
  require('./old-manifest'),
  require('./deprecated-api'),
  require('./missing-dependency'),
  require('./duplicate-resource'),
  require('./cfg-missing-resource'),
];

module.exports = { version, rules: rules.concat(require('./signals')), listed: rules };
