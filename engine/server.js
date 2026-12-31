// Checks that need the whole picture: server.cfg, and how resources relate to each other.
const input = require('./input');
const detect = require('./detect');
const { prepare } = require('./source');
const { correlate } = require('./correlate');

// given: { resources: [facts from each resource], configs: [{ path, data }], categories, single }
function analyzeServer(given, options) {
  const configs = [];
  const fingerprints = {};
  let lines = 0;
  for (const entry of given.configs || []) {
    const text = entry.data ? input.decode(entry.data) : null;
    if (text === null) continue;
    const file = Object.assign(prepare(text, 'cfg'), { path: entry.path, lang: 'cfg', side: 'cfg', clientVisible: false, minified: false, cache: {}, handlers: [] });
    fingerprints[entry.path] = input.hash(entry.data);
    lines += file.lines;
    configs.push(file);
  }
  const configName = configs.length ? configs[0].path : 'server.cfg';
  const server = { resources: given.resources, configs, configName, single: Boolean(given.single), categories: (given.categories || []).map((c) => c.toLowerCase()) };
  const ctx = { server, options, resource: { name: configName } };
  const errors = [];
  const hits = [];
  const attempt = (rule, run) => {
    try {
      for (const h of run()) hits.push(h);
    } catch (err) {
      errors.push({ rule: rule.id, resource: configName, file: '', message: err.message });
    }
  };
  for (const rule of options.rules) {
    if (rule.scope === 'server') attempt(rule, () => detect.whole(rule, server, ctx));
    else if (!rule.scope) for (const file of configs) attempt(rule, () => detect.file(rule, file, ctx));
  }

  // each hit belongs to the resource it names, or to the server configuration
  const owners = new Map();
  for (const hit of hits) {
    const owner = hit.resource || configName;
    if (!owners.has(owner)) owners.set(owner, []);
    owners.get(owner).push(hit);
  }
  const extra = {};
  let config = null;
  for (const [owner, own] of owners) {
    const merged = correlate(own, { resource: owner, redact: options.redact !== false, fingerprints, maxFindings: options.limits.maxFindings });
    if (owner === configName && configs.length) config = merged;
    else extra[owner] = merged.findings;
  }
  if (!configs.length) return { config: null, extra, errors };
  return {
    config: {
      name: configName,
      path: configName,
      kind: 'config',
      status: 'ok',
      notes: [],
      files: configs.length,
      lines,
      bytes: 0,
      findings: config ? config.findings : [],
      dropped: config ? config.dropped : { occurrences: 0, findings: 0 },
      fingerprints,
      errors: [],
    },
    extra,
    errors,
  };
}

module.exports = { analyzeServer };
