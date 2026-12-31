// A whole scan from a folder on disk: find the resources, read them, run the engine, add up.
const os = require('os');
const path = require('path');
const engine = require('../engine');
const disk = require('./disk');
const { createPool } = require('./pool');
const txadmin = require('./txadmin');

function matcher(patterns) {
  const list = patterns.map((p) => new RegExp('^' + p.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i'));
  return (name) => list.some((re) => re.test(name));
}

// Splits what was found into what gets scanned and what is left out, and why.
function plan(given, config, only) {
  const found = disk.locate(given);
  const ignored = matcher(config.ignore || []);
  const skipped = [];
  const candidates = found.resources.filter((r) => {
    if (!found.single && !config.scanSelf && disk.isOwn(r)) skipped.push({ name: r.name, reason: 'self' });
    else if (ignored(r.name)) skipped.push({ name: r.name, reason: 'ignored' });
    else return true;
    return false;
  });
  const wanted = only ? candidates.filter((r) => r.name.toLowerCase() === only.toLowerCase()) : candidates;
  return { found, wanted, skipped };
}

// settings: { config, only, redact, threads, onProgress(done, total), control, suppressions, baseline }
// suppressions: the warnings somebody chose to ignore. baseline: what the last full scan left.
// control: an object the caller keeps. Setting control.cancelled and calling control.stop()
// ends the scan at once; scan() then resolves to null.
// threads: 0 analyses on the calling thread, which is what the tests use.
async function scan(planned, settings) {
  const { found, wanted, skipped } = planned;
  const config = settings.config || {};
  const started = Date.now();
  const options = { limits: Object.assign({}, engine.LIMITS, config.limits), redact: settings.redact !== false, knownHosts: config.knownHosts || [] };
  const boundary = disk.realpath(found.single ? wanted[0].dir : found.root);
  const budget = { limits: options.limits, left: options.limits.maxFiles };
  const deadline = started + options.limits.scanBudgetMs;
  const threads = settings.threads === undefined ? Math.max(1, Math.min(4, os.cpus().length - 1, wanted.length)) : settings.threads;
  const pool = threads > 0 ? createPool(threads, options) : null;
  const control = settings.control || {};
  const cancelled = () => control.cancelled === true;
  control.stop = () => (pool ? pool.close() : Promise.resolve());

  const inline = (given) => {
    const job = engine.createJob(given, engine.options(options));
    job.step();
    return job.result;
  };
  // One resource the scanner chokes on must not cost the report of all the others.
  const analyze = async (resource) => {
    try {
      const given = disk.readResource(resource, boundary, budget);
      return pool ? await pool.run(given) : inline(given);
    } catch (err) {
      const failed = engine.unscanned(resource.name, resource.rel, 'crashed');
      failed.errors.push({ rule: '', resource: resource.name, file: '', message: String(err && err.message) });
      return failed;
    }
  };
  const results = new Array(wanted.length);
  let next = 0;
  let done = 0;
  const lane = async () => {
    while (next < wanted.length && !cancelled()) {
      const i = next++;
      const resource = wanted[i];
      if (Date.now() > deadline) results[i] = engine.unscanned(resource.name, resource.rel, 'timeLimit');
      else results[i] = await analyze(resource);
      done++;
      if (settings.onProgress) settings.onProgress(done, wanted.length);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.max(1, threads) }, lane));
  } finally {
    if (pool) await pool.close();
  }
  if (cancelled()) return null;

  const others = found.resources.filter((r) => !wanted.includes(r)).map((r) => engine.describe(r.name, r.rel, disk.readManifest(r)));
  return finish(planned, results, others, settings, options, started);
}

// The checks that look at the server as a whole, and the totals.
function finish(planned, results, others, settings, options, started) {
  const { found, skipped } = planned;
  const config = settings.config || {};
  const wanted = !(settings.only || found.single || config.serverCfg === false);
  const guess = !wanted ? null : config.serverCfg ? path.resolve(config.serverCfg) : found.root ? path.join(path.dirname(found.root), 'server.cfg') : null;
  const state = !wanted ? 'off' : guess ? disk.configState(guess) : 'missing';
  const server = engine.analyzeServer({
    resources: results.concat(others),
    configs: state === 'read' ? disk.readConfigs(guess) : [],
    categories: found.categories,
    single: found.single,
  }, engine.options(options));
  const result = engine.summarize(results, server, {
    root: found.root,
    mode: settings.mode || 'console',
    serverCfg: state,
    startedAt: new Date(started).toISOString(),
    durationMs: Date.now() - started,
    single: found.single,
    only: settings.only || null,
    redacted: options.redact,
    skipped,
    skippedLinks: found.links,
    suppressions: settings.suppressions || [],
  });
  // txAdmin's folder is outside what a running server lets a resource see, so it is only
  // looked for from the console, or where the configuration says exactly where it is.
  const watchAdmins = wanted && config.txData !== false && (config.txData || settings.mode !== 'server');
  if (watchAdmins) {
    const seen = txadmin.read(found.root, config.txData);
    if (seen.state !== 'missing') result.txAdmin = { state: seen.state };
    // names and hashes for the comparison only: they stay out of the saved reports
    if (seen.state === 'read') Object.defineProperty(result, 'txWatch', { value: seen, enumerable: false });
  }
  result.changes = engine.changes.compare(settings.baseline, result);
  return result;
}

// The same scan cut into short steps, for a server that has to keep running meanwhile.
// Every next() does a little work and the last one returns the result. Stopping is simply
// not calling next() again: nothing is left open.
// settings: { config, only, redact, mode, sliceMs, onProgress(done, total, name), suppressions, baseline }
function* steps(planned, settings) {
  const { found, wanted } = planned;
  const config = settings.config || {};
  const started = Date.now();
  const options = { limits: Object.assign({}, engine.LIMITS, config.limits), redact: settings.redact !== false, knownHosts: config.knownHosts || [] };
  const budget = { limits: options.limits, left: options.limits.maxFiles };
  const deadline = started + options.limits.scanBudgetMs;
  const slice = settings.sliceMs || 4;
  // Where the whole resources folder cannot be seen, links are followed only inside each resource.
  const root = found.root ? disk.realpath(found.root) : null;
  const results = [];
  for (let i = 0; i < wanted.length; i++) {
    const resource = wanted[i];
    if (settings.onProgress) settings.onProgress(i, wanted.length, resource.name);
    if (Date.now() > deadline) {
      results.push(engine.unscanned(resource.name, resource.rel, 'timeLimit'));
      continue;
    }
    try {
      const reading = disk.readSteps(resource, root || disk.realpath(resource.dir) || resource.dir, budget);
      let read = reading.next();
      while (!read.done) {
        yield;
        read = reading.next();
      }
      const job = engine.createJob(read.value, engine.options(options));
      while (!job.step(slice)) yield;
      results.push(job.result);
    } catch (err) {
      const failed = engine.unscanned(resource.name, resource.rel, 'crashed');
      failed.errors.push({ rule: '', resource: resource.name, file: '', message: String(err && err.message) });
      results.push(failed);
    }
    yield;
  }
  if (settings.onProgress) settings.onProgress(wanted.length, wanted.length, '');
  const others = [];
  for (const r of found.resources) {
    if (wanted.includes(r)) continue;
    others.push(engine.describe(r.name, r.rel, disk.readManifest(r)));
    yield;
  }
  return finish(planned, results, others, settings, options, started);
}

module.exports = { matcher, plan, scan, steps };
