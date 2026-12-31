// Runs the catalog against one prepared file and returns raw sightings ("hits").
const detectors = require('./detectors');
const { matches } = require('./analysis');

function applies(rule, file) {
  if (rule.sides && !rule.sides.includes(file.side)) return false;
  if (rule.style && file.minified) return false;
  if (rule.path && !rule.path.test(file.path)) return false;
  if (rule.patterns) return Boolean(rule.patterns[file.lang]);
  return !rule.languages || rule.languages.includes(file.lang);
}

function fromPatterns(rule, file) {
  const hits = [];
  for (const entry of rule.patterns[file.lang]) {
    const pattern = entry.re ? entry : { re: entry };
    if (pattern.path && !pattern.path.test(file.path)) continue;
    for (const m of matches(pattern.re, file[pattern.view || rule.view || 'bare'])) {
      const vars = {};
      for (const [name, group] of Object.entries(pattern.vars || {})) vars[name] = m[group];
      hits.push({ at: m.index + (pattern.after ? m[0].length : 0), facts: Object.assign({}, pattern.facts), vars });
    }
  }
  return hits;
}

function hit(rule, raw, file) {
  const source = raw.file && raw.file.path ? raw.file : raw.file ? null : file;
  const path = source ? source.path : raw.file || '';
  const line = raw.line !== undefined ? raw.line : source && raw.at !== undefined ? source.lineAt(raw.at) : 0;
  return {
    rule,
    source,
    file: path,
    at: raw.at,
    line,
    snippet: raw.snippet !== undefined ? raw.snippet : source && line ? source.lineText(line) : '',
    facts: raw.facts || {},
    vars: raw.vars || {},
    decoded: raw.decoded,
    resource: raw.resource,
  };
}

// File rules. `cache` keeps a detector's answer when several rules share it.
function file(rule, target, ctx) {
  if (!applies(rule, target)) return [];
  let raw;
  if (rule.patterns) raw = fromPatterns(rule, target);
  else {
    if (!target.cache[rule.detector]) target.cache[rule.detector] = detectors[rule.detector](target, ctx);
    raw = target.cache[rule.detector];
  }
  return raw.map((r) => hit(rule, r, target));
}

function whole(rule, subject, ctx) {
  return detectors[rule.detector](subject, ctx).map((r) => hit(rule, r, null));
}

module.exports = { file, whole, applies };
