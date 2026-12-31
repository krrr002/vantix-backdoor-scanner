// The engine reads nothing and sends nothing. It is handed file names and their bytes and
// returns warnings, so the same code runs from the console and inside a FiveM server.
const input = require('./input');
const score = require('./score');
const catalog = require('../rules');
const { createJob, manifestFacts, parseManifest } = require('./resource');
const { analyzeServer } = require('./server');
const suppress = require('./suppress');
const changes = require('./changes');

const VERSION = '0.1.0';
// Bumped when the shape of a result changes, so an old report is recognised instead of misread.
const SCHEMA_VERSION = 1;
const LIMITS = {
  maxFileBytes: 2 * 1024 * 1024,
  maxFiles: 20000,
  maxDepth: 8,
  fileBudgetMs: 150,
  scanBudgetMs: 10 * 60 * 1000,
  maxFindings: 100,
};

function options(overrides) {
  const given = overrides || {};
  return {
    rules: given.rules || catalog.rules,
    limits: Object.assign({}, LIMITS, given.limits),
    redact: given.redact !== false,
    knownHosts: given.knownHosts || [],
    onFile: given.onFile,
  };
}

// What the server-wide checks need to know about a resource that is not being scanned itself.
function describe(name, path, files) {
  return Object.assign({ name, path }, manifestFacts(parseManifest(files)));
}

// A resource that was never read still has to appear in the result, marked as not analyzed.
function unscanned(name, path, note) {
  return {
    name, path, kind: 'resource', status: 'unreadable', notes: [{ key: note, vars: {} }], files: 0, lines: 0, bytes: 0,
    findings: [], dropped: { occurrences: 0, findings: 0 }, fingerprints: {}, errors: [],
    manifestFile: null, dependencies: [], provides: [], escrowIgnore: false,
  };
}

// Scores and totals, worked out from the warnings each resource is showing right now.
function tally(all) {
  const totals = {
    resources: 0, files: 0, lines: 0, findings: 0, suppressed: 0, graded: 0, unreadable: 0, partial: 0, droppedFindings: 0, droppedOccurrences: 0,
    critical: 0, high: 0, medium: 0, low: 0,
  };
  const scores = [];
  for (const r of all) {
    const graded = r.status === 'unreadable' ? { score: null, breakdown: null } : score.resource(r.findings, r.lines);
    r.score = graded.score;
    r.breakdown = graded.breakdown;
    if (r.kind === 'resource') totals.resources++;
    totals.files += r.files;
    totals.lines += r.lines;
    totals.findings += r.findings.length;
    totals.suppressed += (r.suppressed || []).length;
    totals.droppedFindings += r.dropped.findings;
    totals.droppedOccurrences += r.dropped.occurrences;
    if (r.status === 'unreadable') totals.unreadable++;
    else {
      totals.graded++;
      scores.push(r.score);
    }
    if (r.status === 'partial') totals.partial++;
    for (const f of r.findings) totals[f.severity]++;
  }
  const worst = all.filter((r) => r.score !== null).sort((a, b) => a.score - b.score)[0];
  return { score: score.overall(scores), worst: worst ? { name: worst.name, score: worst.score } : null, totals };
}

// Applies a new list of ignored warnings to a result that already exists.
function regrade(result, suppressions) {
  suppress.apply(result.resources, suppressions);
  return Object.assign(result, tally(result.resources));
}

// resources: finished job results. server: what analyzeServer returned, or null.
// meta.suppressions: the warnings somebody chose to ignore, if any.
function summarize(resources, server, meta) {
  const all = resources.slice();
  const errors = [];
  if (server) {
    errors.push(...server.errors);
    for (const r of all) {
      const extra = server.extra[r.name];
      if (extra) r.findings = r.findings.concat(extra).sort(score.compare);
    }
    if (server.config) all.unshift(server.config);
  }
  for (const r of all) {
    errors.push(...(r.errors || []));
    delete r.errors;
  }
  const { suppressions, ...rest } = meta;
  suppress.apply(all, suppressions);
  const counted = tally(all);
  return Object.assign({
    tool: 'Vantix Backdoor Scanner',
    version: VERSION,
    schema_version: SCHEMA_VERSION,
    catalog_version: catalog.version,
    score: counted.score,
    worst: counted.worst,
    totals: counted.totals,
    resources: all,
    errors,
  }, rest);
}

module.exports = {
  VERSION, SCHEMA_VERSION, LIMITS, catalog, options, wants: input.wants, HEAD_BYTES: input.HEAD_BYTES, MANIFESTS: input.MANIFESTS,
  createJob, analyzeServer, describe, unscanned, summarize, regrade, suppress, changes,
};
