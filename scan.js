#!/usr/bin/env node
// Vantix Backdoor Scanner, command line. Reads the scripts in a resources folder and never runs them.
//   node scan.js <resources folder> [--only name] [--lang es] [--json file]
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const engine = require('./engine');
const disk = require('./io/disk');
const { plan, scan } = require('./io/scan');
const i18n = require('./lib/i18n');
const report = require('./report/html');
const json = require('./report/json');
const facts = require('./report/facts');
const changeLines = require('./report/changes');
const store = require('./io/store');
const quarantine = require('./io/quarantine');
const webhook = require('./lib/webhook');
const post = require('./io/post');
const { SEVERITIES, POINTS, FACTOR, FULL_WEIGHT } = require('./engine/score');

// true: the flag takes a value
const FLAGS = {
  only: true, ignore: true, lang: true, json: true, html: true, 'fail-on': true, config: true, 'no-redact': false, quiet: false, help: false,
  suppress: true, reason: true, unsuppress: true, suppressed: false, 'no-history': false,
  quarantine: true, restore: true, quarantined: false,
};
const REASON = { min: 3, max: 300 };

function parseArgs(argv) {
  const args = { paths: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h') args.help = true;
    else if (arg.startsWith('--')) {
      const [name, inline] = arg.slice(2).split(/=(.*)/s);
      if (!(name in FLAGS)) args.unknown = arg;
      else if (!FLAGS[name]) args[name] = true;
      else args[name] = inline !== undefined ? inline : argv[++i];
    } else args.paths.push(arg);
  }
  return args;
}

function loadConfig(file, t) {
  const chosen = file || path.join(__dirname, 'config.json');
  if (!fs.existsSync(chosen)) {
    if (file) fail(t('cli.badConfig', { path: chosen }));
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(chosen, 'utf8'));
  } catch (err) {
    return fail(t('cli.badConfig', { path: chosen }));
  }
}

const args = parseArgs(process.argv.slice(2));
let t = i18n.translator(args.lang || i18n.detect(), engine.catalog.listed);
const colors = !process.env.NO_COLOR && (process.stdout.isTTY || Boolean(process.env.FORCE_COLOR));
const paint = (code, text) => (colors ? '\x1b[' + code + 'm' + text + '\x1b[0m' : text);
const bold = (text) => paint('1', text);
const dim = (text) => paint('2', text);
const TONE = { critical: '1;31', high: '31', medium: '33', low: '36' };
const width = Math.max(60, Math.min(process.stdout.columns || 100, 110));

// Stops the run with a message. Thrown instead of exiting on the spot, so what was already
// printed reaches the screen before the program ends.
class Stop extends Error {}

function fail(message) {
  throw new Stop(message);
}

function wrap(text, indent) {
  const pad = ' '.repeat(indent);
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    if (line && line.length + word.length + 1 > width - indent) {
      lines.push(pad + line);
      line = word;
    } else line = line ? line + ' ' + word : word;
  }
  if (line) lines.push(pad + line);
  return lines.join('\n');
}

function help() {
  const rows = [
    ['--only <name>', t('cli.optOnly')],
    ['--ignore <names>', t('cli.optIgnore')],
    ['--lang <code>', t('cli.optLang', { list: i18n.LANGUAGES.join(', ') })],
    ['--json <file>', t('cli.optJson')],
    ['--html <file>', t('cli.optHtml')],
    ['--fail-on <level>', t('cli.optFailOn')],
    ['--no-redact', t('cli.optNoRedact')],
    ['--quiet', t('cli.optQuiet')],
    ['--config <file>', t('cli.optConfig')],
    ['--no-history', t('cli.optNoHistory')],
    ['--suppress <id>', t('cli.optSuppress')],
    ['--reason <text>', t('cli.optReason')],
    ['--unsuppress <id>', t('cli.optUnsuppress')],
    ['--suppressed', t('cli.optSuppressed')],
    ['--quarantine <names>', t('cli.optQuarantine')],
    ['--restore <name>', t('cli.optRestore')],
    ['--quarantined', t('cli.optQuarantined')],
    ['--help', t('cli.optHelp')],
  ];
  console.log(bold('Vantix Backdoor Scanner') + ' ' + engine.VERSION + '\n\n' + t('cli.usage') + '\n\n' + t('cli.options') + ':');
  for (const [flag, text] of rows) console.log('  ' + flag.padEnd(22) + wrap(text, 24).trimStart());
  console.log('\n' + t('cli.example') + ':\n  node scan.js C:\\server\\resources --html report.html');
  console.log('\n' + wrap(t('cli.exitCodes'), 0));
}

function scoreTone(value) {
  if (value === null) return '2';
  return value >= 80 ? '32' : value >= 50 ? '33' : '31';
}

function describe(f) {
  return {
    title: t.rule(f.rule, 'title', f.vars),
    what: t.rule(f.rule, 'what', f.vars),
    fix: t.rule(f.rule, 'fix', f.vars),
  };
}

function printEntry(f, shared) {
  const where = f.file + (f.line ? ':' + f.line : '');
  const repeats = f.count > 1 ? '  ' + dim(t('ui.times', { n: f.count })) : '';
  const fresh = f.isNew ? '  ' + paint('1;35', t('changes.isNew')) : '';
  console.log('    ' + paint('36', where) + repeats + fresh + (shared ? '' : '  ' + dim('[' + t('severity.' + f.severity) + ' · ' + t('confidence.' + f.confidence) + ']')) + '  ' + dim('#' + f.id));
  if (f.suppression && f.suppression.stale) console.log(paint('33', wrap(t('ignore.stale', { reason: f.suppression.reason }), 6)));
  if (f.snippet) console.log(dim('      > ' + f.snippet));
  if (f.count > 1) {
    const shown = f.occurrences.slice(1).map((o) => o.line);
    const hidden = f.count - f.occurrences.length;
    if (shown.length) console.log(dim('      ' + t('ui.alsoAt', { lines: shown.join(', ') }) + (hidden > 0 ? ' ' + t('ui.andMore', { n: hidden }) : '')));
  }
  if (f.decoded) console.log('      ' + t('ui.decoded') + ': ' + f.decoded);
  if (f.vars.call) console.log('      ' + t('ui.call') + ': ' + f.vars.call);
}

// Warnings of the same rule are shown together under one explanation.
function printResource(r, floor) {
  const grade = r.score === null ? t('status.unreadable') : t('ui.score') + ' ' + r.score;
  const label = r.kind === 'config' ? r.name + '  ' + dim(t('ui.serverConfig')) : r.name + '  ' + dim(r.path);
  console.log(bold(label) + '  ' + paint(scoreTone(r.score), grade));
  for (const n of r.notes) console.log(wrap('· ' + t('notes.' + n.key, n.vars), 2));
  if (r.status !== 'unreadable' && !r.findings.length) console.log('  ' + paint('32', t('ui.noIssues')));
  console.log('');

  const groups = new Map();
  for (const f of r.findings) {
    if (SEVERITIES.indexOf(f.severity) > floor) continue;
    if (!groups.has(f.rule)) groups.set(f.rule, []);
    groups.get(f.rule).push(f);
  }
  for (const [rule, list] of groups) {
    const texts = list.map(describe);
    const head = list[0];
    const sameGrade = list.every((f) => f.severity === head.severity && f.confidence === head.confidence);
    const sameText = texts.every((x) => x.what === texts[0].what);
    const tag = '[' + t('severity.' + head.severity) + ' · ' + t('confidence.' + head.confidence) + ']';
    console.log('  ' + paint(TONE[head.severity], tag) + ' ' + bold(sameText ? texts[0].title : t.rule(rule, 'title', {})) + '  ' + dim(rule));
    if (sameText) {
      console.log(wrap(t('ui.why') + ': ' + texts[0].what, 4));
      console.log(wrap(t('ui.fix') + ': ' + texts[0].fix, 4));
    }
    list.forEach((f, i) => {
      printEntry(f, sameGrade);
      if (!sameText) {
        console.log(wrap(t('ui.why') + ': ' + texts[i].what, 6));
        console.log(wrap(t('ui.fix') + ': ' + texts[i].fix, 6));
      }
    });
    console.log('');
  }
  if (r.dropped.findings) console.log('  ' + dim(t('ui.dropped', { n: r.dropped.findings })) + '\n');
  if (r.suppressed.length) {
    console.log('  ' + dim(t('ignore.title') + ' (' + r.suppressed.length + ')'));
    for (const f of r.suppressed) {
      console.log(dim('    #' + f.id + '  ' + t.rule(f.rule, 'title', f.vars) + '  ' + f.file + (f.line ? ':' + f.line : '')));
      console.log(dim(wrap(t('ignore.reason') + ': ' + f.suppression.reason + '  (' + t('ignore.by', { by: f.suppression.by, date: i18n.when(t.lang, f.suppression.at) }) + ')', 6)));
      if (f.suppression.fileChanged) console.log(dim(wrap(t('ignore.fileChanged'), 6)));
    }
    console.log('');
  }
}

function tint(fact) {
  return fact.tone === 'warn' ? paint('33', fact.text) : fact.tone === 'muted' ? dim(fact.text) : fact.text;
}

function printChanges(result) {
  const lines = changeLines(result, t);
  if (!lines.length) return;
  console.log(result.changes ? '\n' + bold(t('changes.title')) : '');
  for (const line of lines) console.log(tint({ tone: line.tone, text: wrap(line.text, 2) }));
}

function printSummary(result) {
  const s = result.totals;
  console.log(bold(t('ui.summary')));
  console.log('  ' + t('ui.done', { resources: s.resources, files: s.files, lines: s.lines, time: (result.durationMs / 1000).toFixed(2) + ' s' }));
  console.log('  ' + dim(t('ui.versions', { version: result.version, catalog: result.catalog_version })));
  if (result.score !== null) console.log('  ' + t('ui.overall') + ': ' + paint(scoreTone(result.score), result.score));
  if (result.worst && s.graded > 1) console.log('  ' + t('ui.worst', result.worst));
  console.log('  ' + SEVERITIES.map((sev) => paint(s[sev] ? TONE[sev] : '2', t('severity.' + sev) + ' ' + s[sev])).join('  ·  '));
  for (const fact of facts(result, t)) console.log('  ' + tint(fact));
  console.log('');

  const longest = Math.max.apply(null, result.resources.map((r) => r.name.length).concat(8));
  const ordered = result.resources.slice().sort((a, b) => (a.score === null ? -1 : a.score) - (b.score === null ? -1 : b.score));
  for (const r of ordered) {
    const counts = SEVERITIES.map((sev) => r.findings.filter((f) => f.severity === sev).length);
    const detail = r.status === 'unreadable' ? t('status.unreadable')
      : r.findings.length ? SEVERITIES.map((sev, i) => (counts[i] ? t('severity.' + sev) + ' ' + counts[i] : '')).filter(Boolean).join(', ')
        : t('ui.noIssues');
    const grade = r.score === null ? '  –' : String(r.score).padStart(3);
    console.log('  ' + paint(scoreTone(r.score), grade) + '  ' + r.name.padEnd(longest) + '  ' + dim(detail + (r.status === 'partial' ? ' · ' + t('status.partial') : '')));
  }
  console.log('');
  console.log(dim(wrap(t('score.how', Object.assign({ full: FULL_WEIGHT }, POINTS, FACTOR)), 2)));
  console.log(dim(wrap(t('score.overall'), 2)));
  console.log(dim(wrap(s.findings ? t('ui.estimate') : t('ui.noIssuesHint'), 2)));
}

// One reader for every question, so answers piped in one per line are not lost between questions.
function asker() {
  const lines = [];
  const waiting = [];
  let reader = null;
  let closed = false;
  const open = () => {
    reader = readline.createInterface({ input: process.stdin });
    reader.on('line', (line) => (waiting.length ? waiting.shift()(line.trim()) : lines.push(line.trim())));
    reader.on('close', () => {
      closed = true;
      while (waiting.length) waiting.shift()('');
    });
  };
  return {
    ask(question) {
      if (!reader) open();
      process.stdout.write(question);
      return new Promise((resolve) => {
        if (lines.length) resolve(lines.shift());
        else if (closed) resolve('');
        else waiting.push(resolve);
      });
    },
    close() {
      if (reader) reader.close();
    },
  };
}

function size(bytes) {
  return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

function serverConfigs(found, config) {
  const file = config.serverCfg ? path.resolve(config.serverCfg) : disk.findConfig(found.root);
  return file && disk.configState(file) === 'read' ? disk.readConfigs(file) : null;
}

function located(given) {
  const found = disk.locate(given);
  if (found.single) fail(t('quarantine.needRoot'));
  return found;
}

// Moves resources out of the server, one confirmation each. Nothing is deleted.
async function runQuarantine(given, names, config) {
  const found = located(given);
  const configs = serverConfigs(found, config);
  const at = quarantine.endpoint(configs || [], config);
  const address = at.host + ':' + at.port;
  const prompt = asker();
  let refused = 0;
  console.log(wrap(t('quarantine.intro'), 0));
  for (const name of names) {
    console.log('');
    const ready = quarantine.prepare(found, name, config);
    if (ready.error) {
      console.error(paint('31', wrap(t(ready.error, ready.vars), 0)));
      refused++;
      continue;
    }
    const resource = ready.resource;
    const state = await quarantine.running(at, resource.name);
    if (state === 'started') {
      console.error(paint('31', wrap(t('quarantine.started', { name: resource.name, address }), 0)));
      refused++;
      continue;
    }
    console.log(bold(resource.name));
    console.log('  ' + t('quarantine.from', { path: resource.dir }));
    console.log('  ' + t('quarantine.to', { path: ready.target }));
    console.log(wrap(t(state === 'off' ? 'quarantine.serverOff' : state === 'stopped' ? 'quarantine.serverOn' : 'quarantine.serverUnknown', { address }), 2));
    const answer = await prompt.ask('  ' + t('quarantine.confirm', { name: resource.name }) + ' ');
    if (answer !== resource.name) {
      console.log('\n  ' + t('quarantine.cancelled'));
      refused++;
      continue;
    }
    const moved = quarantine.move(ready, found);
    if (moved.error) {
      console.error(paint('31', wrap(t(moved.error, moved.vars), 2)));
      refused++;
      continue;
    }
    console.log('\n  ' + paint('32', t('quarantine.done', { name: resource.name, path: moved.target })));
    console.log('  ' + dim(t('quarantine.size', { n: moved.record.count, size: size(moved.record.bytes) })));
    const left = configs ? quarantine.orphans(configs, resource.name) : null;
    if (!left) console.log(paint('33', wrap(t('quarantine.cfgUnread', { name: resource.name }), 2)));
    else if (!left.length) console.log('  ' + dim(t('quarantine.noOrphans')));
    else {
      console.log(paint('33', wrap(t('quarantine.orphans'), 2)));
      for (const line of left) console.log('    ' + t('quarantine.orphanLine', { file: line.file, line: line.line }) + '  ' + bold(line.text));
    }
    console.log('  ' + dim(t('quarantine.restoreHint') + ' node scan.js "' + found.root + '" --restore ' + resource.name));
  }
  prompt.close();
  process.exitCode = refused ? 2 : 0;
}

// Copies a quarantined resource back. The quarantined copy stays where it is, as a backup.
async function runRestore(given, name, config) {
  const found = located(given);
  const checked = quarantine.inspect(found, name, config);
  if (checked.error) fail(t(checked.error, checked.vars));
  console.log(bold(checked.record.name));
  console.log('  ' + t('quarantine.from', { path: checked.source }));
  console.log('  ' + t('quarantine.to', { path: checked.destination }));
  console.log('  ' + dim(t('quarantine.movedOn', { date: i18n.when(t.lang, checked.record.movedAt) })));
  const prompt = asker();
  const answer = await prompt.ask('  ' + t('quarantine.confirm', { name: checked.record.name }) + ' ');
  prompt.close();
  if (answer !== checked.record.name) {
    console.log('\n  ' + t('quarantine.cancelled'));
    process.exitCode = 2;
    return;
  }
  const done = quarantine.restore(checked);
  if (done.error) fail(t(done.error, done.vars));
  console.log('\n' + paint('32', wrap(t('restore.done', { name: checked.record.name, path: done.destination }), 2)));
  console.log(wrap(t('restore.backup', { path: done.backup }), 2));
  console.log(dim(wrap(t('restore.ensure', { name: checked.record.name }), 2)));
}

function listQuarantine(given, config) {
  const found = located(given);
  const folder = quarantine.folder(found.root, config);
  const records = quarantine.list(folder);
  if (!records.length) return console.log(t('quarantine.empty'));
  console.log(bold(t('quarantine.title')) + '  ' + dim(folder));
  for (const record of records) {
    console.log('  ' + record.name + '  ' + dim(t('quarantine.movedOn', { date: i18n.when(t.lang, record.movedAt) }) + ' · ' + record.originalPath));
    if (record.restored && record.restored.length) console.log('    ' + dim(t('quarantine.restoredOn', { date: i18n.when(t.lang, record.restored[record.restored.length - 1]) })));
  }
  return undefined;
}

function listSuppressions(dir) {
  const kept = store.loadSuppressions(dir);
  if (kept.broken) console.log(paint('33', wrap(t('ignore.broken'), 0)));
  if (!kept.items.length) return console.log(t('ignore.none'));
  console.log(bold(t('ignore.title')) + ' (' + kept.items.length + ')');
  for (const item of kept.items) {
    console.log('  #' + item.id + '  ' + t.rule(item.rule, 'title', {}) + '  ' + dim(item.resource + (item.file ? '/' + item.file : '')));
    console.log(dim(wrap(t('ignore.reason') + ': ' + item.reason + '  (' + t('ignore.by', { by: item.by, date: i18n.when(t.lang, item.at) }) + ')', 4)));
  }
  return undefined;
}

function unsuppress(dir, id) {
  const kept = store.loadSuppressions(dir);
  const wanted = String(id).replace(/^#/, '');
  if (!kept.items.some((item) => item.id === wanted)) fail(t('ignore.notIgnored', { id: wanted }));
  store.saveSuppressions(dir, kept.items.filter((item) => item.id !== wanted));
  console.log(t('ignore.undone', { id: wanted }));
}

async function sendSummary(result, config) {
  const hook = config.webhook || {};
  if (hook.enabled !== true) return;
  if (!webhook.target(hook.url)) {
    console.log('\n' + paint('33', wrap(t('hook.badUrl'), 0)));
    return;
  }
  const sent = await post.deliver(hook.url, webhook.payload(result, t));
  console.log('\n' + (sent.ok ? t('hook.sent') : paint('33', wrap(t('hook.failed', { reason: sent.reason }), 0))));
}

async function main() {
  if (args.help) return help();
  if (args.unknown) fail(t('cli.unknownOption', { name: args.unknown }));
  const config = loadConfig(args.config, t);
  if (!args.lang && config.lang) t = i18n.translator(config.lang, engine.catalog.listed);
  const dataDir = store.folder(config);
  if (args.suppressed) return listSuppressions(dataDir);
  if (args.unsuppress) return unsuppress(dataDir, args.unsuppress);
  if (!args.paths.length) fail(t('cli.noFolder'));
  const given = path.resolve(args.paths[0]);
  if (!fs.existsSync(given)) fail(t('cli.notFound', { path: given }));
  if (args.quarantined) return listQuarantine(given, config);
  if (args.restore) return runRestore(given, args.restore, config);
  if (args.quarantine) return runQuarantine(given, args.quarantine.split(',').map((name) => name.trim()).filter(Boolean), config);
  const failOn = args['fail-on'] || config.failOn || 'high';
  if (failOn !== 'none' && !SEVERITIES.includes(failOn)) fail(t('cli.badValue', { value: failOn, name: '--fail-on' }));
  const reason = String(args.reason || '').replace(/\s+/g, ' ').trim().slice(0, REASON.max);
  if (args.suppress && reason.length < REASON.min) fail(t('ignore.needReason', { min: REASON.min }));

  config.ignore = (config.ignore || []).concat(args.ignore ? args.ignore.split(',') : []);
  const planned = plan(given, config, args.only);
  if (!planned.found.resources.length) fail(t('cli.noResources', { path: planned.found.root }));
  if (args.only && !planned.wanted.length) fail(t('cli.unknownResource', { name: args.only }));

  console.log(bold('Vantix Backdoor Scanner') + ' ' + engine.VERSION);
  console.log(t('ui.scanning', { path: planned.found.root }));
  if (args['no-redact']) console.log(paint('33', t('ui.unredacted')));
  console.log('');

  const ignored = store.loadSuppressions(dataDir);
  const history = !args['no-history'] && config.history !== false;
  const before = history ? store.loadBaseline(dataDir, 'console', planned.found.root) : null;
  const control = {};
  process.on('SIGINT', () => {
    control.cancelled = true;
    disk.discardPending();
    if (control.stop) control.stop();
  });
  const live = process.stdout.isTTY && !args.quiet;
  const result = await scan(planned, {
    config,
    only: args.only,
    redact: !args['no-redact'],
    control,
    suppressions: ignored.items,
    baseline: before,
    onProgress: (done, total) => live && process.stdout.write('\r' + t('ui.progress', { done, total }) + '   '),
  });
  if (live) process.stdout.write('\r' + ' '.repeat(40) + '\r');
  if (!result) {
    console.error(t('ui.cancelled'));
    process.exitCode = 2;
    return;
  }
  result.history = history;

  if (args.suppress) {
    const wanted = String(args.suppress).replace(/^#/, '');
    const finding = engine.suppress.find(result.resources, wanted);
    if (!finding) fail(t('ignore.unknown', { id: wanted }));
    const items = ignored.items.filter((item) => item.id !== wanted).concat(engine.suppress.entry(finding, reason, 'console', new Date().toISOString()));
    store.saveSuppressions(dataDir, items);
    console.log(t.rule(finding.rule, 'title', finding.vars) + '  ' + dim(finding.resource + '/' + finding.file + (finding.line ? ':' + finding.line : '')));
    console.log(wrap(t('ignore.done', { id: wanted }), 0));
    return;
  }

  const floor = SEVERITIES.length - 1;
  if (!args.quiet) for (const r of result.resources) if (r.findings.length || r.notes.length || r.suppressed.length) printResource(r, floor);
  printSummary(result);
  if (ignored.broken) console.log('\n' + paint('33', wrap(t('ignore.broken'), 0)));
  printChanges(result);
  // only a scan of the whole server becomes what the next one is compared against
  if (history && !args.only) store.saveBaseline(dataDir, 'console', planned.found.root, engine.changes.baseline(result, before));

  if (args.json) {
    disk.writeAtomic(path.resolve(args.json), json.render(result, t));
    console.log('\n' + t('ui.reportSaved', { path: path.resolve(args.json) }));
  }
  if (args.html) {
    disk.writeAtomic(path.resolve(args.html), report.render(result, t, disk.reportAssets()));
    console.log('\n' + t('ui.reportSaved', { path: path.resolve(args.html) }));
  }
  await sendSummary(result, config);
  const threshold = failOn === 'none' ? -1 : SEVERITIES.indexOf(failOn);
  process.exitCode = SEVERITIES.some((sev, i) => i <= threshold && result.totals[sev] > 0) ? 1 : 0;
}

main().catch((err) => {
  console.error(paint('31', err instanceof Stop ? err.message : err.stack || String(err)));
  process.exitCode = 2;
});
