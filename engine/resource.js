// Analyses one resource from the files it is handed. The work is cut into steps so the caller
// decides how long each stretch lasts: a console worker runs it to the end, a FiveM server
// runs a few milliseconds per tick.
const input = require('./input');
const manifests = require('./manifest');
const analysis = require('./analysis');
const detect = require('./detect');
const { prepare } = require('./source');
const { correlate } = require('./correlate');

function guessSide(path) {
  if (/(^|[\/_.-])(server|sv)([\/_.-]|$)/i.test(path)) return 'server';
  if (/(^|[\/_.-])(client|cl)([\/_.-]|$)/i.test(path)) return 'client';
  return 'unknown';
}

function sideOf(roles) {
  if (!roles) return null;
  if (roles.has('shared') || (roles.has('server') && roles.has('client'))) return 'shared';
  if (roles.has('server')) return 'server';
  if (roles.has('client')) return 'client';
  return 'nui';
}

function manifestFacts(manifest) {
  const facts = { manifestFile: manifest ? manifest.file : null, dependencies: [], provides: [], escrowIgnore: false };
  if (!manifest) return facts;
  for (const entry of manifest.entries) {
    if (entry.key === 'provide') facts.provides.push(entry.value);
    if (entry.key === 'escrow_ignore') facts.escrowIgnore = true;
    let name = null;
    if (entry.key === 'dependency') name = entry.value;
    else if (entry.value.startsWith('@')) name = entry.value.slice(1).split('/')[0];
    if (name) facts.dependencies.push({ name, line: entry.line, snippet: manifest.lineText(entry.line) });
  }
  return facts;
}

function parseManifest(files) {
  for (const name of input.MANIFESTS) {
    const entry = files.find((f) => f.path === name && f.data);
    const text = entry ? input.decode(entry.data) : null;
    if (text !== null) return manifests.parse(text, name);
  }
  return null;
}

// given: { name, path, loadable, files: [{ path, size, data, skipped }], links, truncated }
function createJob(given, options) {
  const rules = options.rules;
  const limits = options.limits;
  const manifest = parseManifest(given.files);
  const paths = given.files.map((f) => f.path);
  const roles = manifests.roles(manifest, paths);
  const counts = { tooLarge: 0, denied: 0, escrow: 0, compiled: 0, binary: 0, slow: 0, failed: 0 };
  const resource = {
    name: given.name, manifest, paths, scripts: [], texts: [], media: [], fingerprints: {}, lines: 0, bytes: 0, escrowMarker: false,
  };
  analysis.lazy(resource, 'netEvents', () => analysis.netEvents(resource));
  const ctx = { resource, options };
  const hits = [];
  const errors = [];
  let phase = 'read';
  let index = 0;
  let targets = [];
  let result = null;

  function read(entry) {
    const role = roles.get(entry.path);
    const want = input.wants(entry.path);
    if (entry.path.split('/').pop() === '.fxap') resource.escrowMarker = true;
    if (/\.dll$/i.test(entry.path) && role) counts.compiled++;
    // anything left unread counts, whatever it is: a folder that could not be opened too
    if (entry.skipped === 'denied') counts.denied++;
    else if (entry.skipped === 'slow') counts.slow++;
    else if (entry.skipped === 'large') counts.tooLarge++;
    else if (entry.skipped) counts.failed++;
    if (want === 'name') return;
    if (options.onFile && want === 'full') options.onFile(entry.path);
    if (!entry.data) return;
    if (want === 'head') {
      resource.media.push({ path: entry.path, head: entry.data });
      return;
    }
    const script = input.SCRIPT.test(entry.path);
    // data files only matter when players download them
    if (!script && !role) return;
    const seal = input.sealed(entry.data);
    if (seal) return void counts[seal]++;
    const text = input.decode(entry.data);
    if (text === null) return void counts.binary++;
    const lang = input.langOf(entry.path);
    const file = Object.assign(prepare(text, lang === 'cfg' ? 'text' : lang), {
      path: entry.path,
      lang: lang === 'cfg' ? 'text' : lang,
      side: sideOf(role) || guessSide(entry.path),
      listed: Boolean(role) || input.MANIFESTS.includes(entry.path),
      clientVisible: Boolean(role && (role.has('client') || role.has('shared') || role.has('nui'))),
      cache: {},
    });
    // minified or bundled: very long lines, almost no line breaks. Runs of spaces do not count,
    // or padding a file with them would be a way to switch rules off.
    const dense = text.replace(/[ \t]{2,}/g, ' ').length;
    file.minified = file.lines < 6 ? dense > 4000 : dense / file.lines > 400;
    analysis.lazy(file, 'handlers', () => analysis.handlers(file, resource));
    resource.fingerprints[entry.path] = input.hash(entry.data);
    resource.bytes += entry.data.length;
    if (script) resource.lines += file.lines;
    (script ? resource.scripts : resource.texts).push(file);
  }

  // A JavaScript file loaded with require('./other') by a script the manifest runs is itself run.
  function followRequires() {
    const byPath = new Map(resource.scripts.map((f) => [f.path, f]));
    const queue = resource.scripts.filter((f) => f.listed && f.lang === 'js');
    while (queue.length) {
      const from = queue.pop();
      const dir = from.path.split('/').slice(0, -1);
      for (const m of analysis.matches(/\brequire\s*\(\s*(['"`])(\.{1,2}\/[^'"`\n]+)\1\s*\)/g, from.code)) {
        const parts = dir.slice();
        for (const part of m[2].split('/')) {
          if (part === '..') parts.pop();
          else if (part !== '.' && part !== '') parts.push(part);
        }
        const base = parts.join('/');
        const target = byPath.get(base) || byPath.get(base + '.js') || byPath.get(base + '/index.js');
        if (!target || target.listed) continue;
        target.listed = true;
        if (target.side === 'unknown') target.side = from.side;
        queue.push(target);
      }
    }
  }

  function inspect(file) {
    const started = Date.now();
    if (options.onFile) options.onFile(file.path);
    for (const rule of rules) {
      if (rule.scope) continue;
      try {
        for (const h of detect.file(rule, file, ctx)) hits.push(h);
      } catch (err) {
        errors.push({ rule: rule.id, resource: given.name, file: file.path, message: err.message });
      }
      if (Date.now() - started > limits.fileBudgetMs) {
        counts.slow++;
        break;
      }
    }
  }

  function finish() {
    for (const rule of rules) {
      if (rule.scope !== 'resource') continue;
      try {
        for (const h of detect.whole(rule, resource, ctx)) hits.push(h);
      } catch (err) {
        errors.push({ rule: rule.id, resource: given.name, file: '', message: err.message });
      }
    }
    const notes = [];
    const note = (key, n) => notes.push({ key, vars: n === undefined ? {} : { n } });
    // the manifest is always readable; what counts is whether any of the code is
    const readable = resource.scripts.filter((f) => !input.MANIFESTS.includes(f.path)).length;
    const sealedAway = resource.escrowMarker || counts.escrow > 0;
    if (given.loadable === false) note('nested');
    if (!manifest) note('noManifest');
    if (sealedAway) note(readable ? 'escrowPartial' : 'escrow', counts.escrow);
    else if (manifestFacts(manifest).escrowIgnore) note('escrowSource');
    if (counts.denied) note(readable ? 'deniedPartial' : 'denied', counts.denied);
    if (counts.compiled) note('compiled', counts.compiled);
    if (counts.binary) note('binary', counts.binary);
    if (counts.tooLarge) note('tooLarge', counts.tooLarge);
    if (counts.failed) note('unread', counts.failed);
    if (counts.slow) note('slow', counts.slow);
    if (given.truncated) note('truncated');
    if (given.links) note('links', given.links);

    const blocked = sealedAway || counts.denied > 0 || counts.compiled > 0;
    const partial = blocked || counts.binary || counts.tooLarge || counts.failed || counts.slow || given.truncated || given.links;
    // nothing of the code could be read: there is no basis for a score
    const status = partial && !readable ? 'unreadable' : partial ? 'partial' : 'ok';
    const merged = correlate(hits, {
      resource: given.name, redact: options.redact !== false, fingerprints: resource.fingerprints, maxFindings: limits.maxFindings,
    });
    result = Object.assign({
      name: given.name,
      path: given.path,
      kind: 'resource',
      status,
      notes,
      files: resource.scripts.length + resource.texts.length,
      lines: resource.lines,
      bytes: resource.bytes,
      findings: merged.findings,
      dropped: merged.dropped,
      fingerprints: resource.fingerprints,
      errors,
    }, manifestFacts(manifest));
  }

  return {
    get result() {
      return result;
    },
    // Works until the budget runs out. Returns true once the resource is finished.
    step(budgetMs) {
      const until = Date.now() + (budgetMs === undefined ? Infinity : budgetMs);
      while (phase !== 'done') {
        if (phase === 'read') {
          if (index < given.files.length) {
            const entry = given.files[index++];
            try {
              read(entry);
            } catch (err) {
              counts.failed++;
              errors.push({ rule: '', resource: given.name, file: entry.path, message: err.message });
            }
          }
          else {
            followRequires();
            targets = resource.scripts.concat(resource.texts);
            phase = 'inspect';
            index = 0;
          }
        } else if (phase === 'inspect') {
          if (index < targets.length) inspect(targets[index++]);
          else phase = 'finish';
        } else {
          finish();
          phase = 'done';
        }
        if (Date.now() >= until) break;
      }
      return phase === 'done';
    },
  };
}

module.exports = { createJob, manifestFacts, parseManifest };
