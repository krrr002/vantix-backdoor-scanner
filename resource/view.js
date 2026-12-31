// Shapes a finished scan into the small pages the panel asks for. What leaves here is already
// translated and already has its secrets hidden, and none of it is a path on the server's disk.
const i18n = require('../lib/i18n');
const facts = require('../report/facts');
const changeLines = require('../report/changes');
const { SEVERITIES } = require('../engine/score');

const PAGE = { resources: 50, findings: 20 };
const MAX_IGNORED = 100;
const SECTIONS = ['severity', 'confidence', 'category', 'status', 'ui', 'panel', 'changes', 'ignore'];

// The interface text the panel needs, in one language, with English wherever a text is missing.
function text(t) {
  const main = i18n.load(t.lang);
  const english = i18n.load('en');
  const out = {};
  for (const section of SECTIONS) out[section] = Object.assign({}, english[section], main[section]);
  return out;
}

function pages(total, size) {
  return Math.max(1, Math.ceil(total / size));
}

function page(value, count) {
  const n = Number.isInteger(value) ? value : 0;
  return Math.min(Math.max(n, 0), count - 1);
}

function summary(result, t) {
  const totals = result.totals;
  const lines = [{ tone: '', text: t('ui.done', { resources: totals.resources, files: totals.files, lines: totals.lines, time: (result.durationMs / 1000).toFixed(2) + ' s' }) }];
  if (result.only) lines.push({ tone: '', text: t('panel.onlyOne', { name: result.only }) });
  lines.push(...facts(result, t));
  if (result.longestStepMs !== undefined) lines.push({ tone: 'muted', text: t('ui.longestStep', { ms: result.longestStepMs }) });
  lines.push({ tone: 'muted', text: totals.findings ? t('ui.estimate') : t('ui.noIssuesHint') });
  return {
    id: result.scanId,
    generated: t('ui.generated', { date: i18n.when(t.lang, result.startedAt) }),
    versions: t('ui.versions', { version: result.version, catalog: result.catalog_version }),
    score: result.score,
    worst: result.worst && totals.graded > 1 ? t('ui.worst', result.worst) : '',
    counts: SEVERITIES.map((sev) => totals[sev]),
    lines,
    changes: changeLines(result, t),
    resources: result.resources.length,
  };
}

// Lowest score first, and what could not be analyzed before everything else.
function ordered(result) {
  return result.resources
    .map((r, index) => ({ r, index }))
    .sort((a, b) => (a.r.score === null ? -1 : a.r.score) - (b.r.score === null ? -1 : b.r.score) || (a.r.name < b.r.name ? -1 : 1));
}

function list(result, wanted, t) {
  const all = ordered(result);
  const count = pages(all.length, PAGE.resources);
  const at = page(wanted, count);
  const rows = all.slice(at * PAGE.resources, (at + 1) * PAGE.resources).map(({ r, index }) => ({
    index,
    name: r.name,
    path: r.kind === 'config' ? t('ui.serverConfig') : r.path,
    score: r.score,
    counts: SEVERITIES.map((sev) => r.findings.filter((f) => f.severity === sev).length),
    fresh: r.findings.filter((f) => f.isNew).length,
    ignored: (r.suppressed || []).length,
    note: r.status === 'unreadable' ? t('status.unreadable') : r.status === 'partial' ? t('status.partial') : r.findings.length ? '' : t('ui.noIssues'),
    noteTone: r.status === 'ok' ? 'ok' : 'warn',
  }));
  return { page: at, pages: count, total: all.length, rows };
}

function entry(f, t, uniform, shared) {
  const out = { id: f.id, where: f.file + (f.line ? ':' + f.line : ''), snippet: f.snippet || '' };
  if (f.isNew) out.fresh = true;
  if (f.suppression && f.suppression.stale) out.stale = t('ignore.stale', { reason: f.suppression.reason });
  if (!uniform) out.tags = [{ text: t('severity.' + f.severity), tone: f.severity }, { text: t('confidence.' + f.confidence), tone: '' }];
  if (!shared) {
    out.what = t.rule(f.rule, 'what', f.vars);
    out.fix = t.rule(f.rule, 'fix', f.vars);
  }
  if (f.count > 1) {
    out.times = t('ui.times', { n: f.count });
    const lines = f.occurrences.slice(1).map((o) => o.line);
    const more = f.count - f.occurrences.length;
    if (lines.length) out.also = t('ui.alsoAt', { lines: lines.join(', ') }) + (more > 0 ? ' ' + t('ui.andMore', { n: more }) : '');
  }
  if (f.decoded) out.decoded = f.decoded;
  if (f.vars && f.vars.call) out.call = String(f.vars.call);
  return out;
}

// One resource, a page of warnings at a time. Warnings of the same rule share one explanation.
function detail(result, index, wanted, t) {
  const r = Number.isInteger(index) ? result.resources[index] : undefined;
  if (!r) return null;
  const byRule = new Map();
  for (const f of r.findings) {
    if (!byRule.has(f.rule)) byRule.set(f.rule, []);
    byRule.get(f.rule).push(f);
  }
  const flat = [].concat(...byRule.values());
  const count = pages(flat.length, PAGE.findings);
  const at = page(wanted, count);
  const shown = new Map();
  for (const f of flat.slice(at * PAGE.findings, (at + 1) * PAGE.findings)) {
    if (!shown.has(f.rule)) shown.set(f.rule, []);
    shown.get(f.rule).push(f);
  }
  const groups = [];
  for (const [rule, some] of shown) {
    const whole = byRule.get(rule);
    const head = whole[0];
    const uniform = whole.every((f) => f.severity === head.severity && f.confidence === head.confidence);
    const what = t.rule(rule, 'what', head.vars);
    const fix = t.rule(rule, 'fix', head.vars);
    const shared = whole.every((f) => t.rule(rule, 'what', f.vars) === what && t.rule(rule, 'fix', f.vars) === fix);
    groups.push({
      rule,
      title: t.rule(rule, 'title', {}),
      category: t('category.' + head.category),
      severity: head.severity,
      tags: [{ text: t('severity.' + head.severity), tone: head.severity }].concat(uniform ? [{ text: t('confidence.' + head.confidence), tone: '' }] : []),
      what: shared ? what : '',
      fix: shared ? fix : '',
      entries: some.map((f) => entry(f, t, uniform, shared)),
    });
  }
  return {
    index,
    name: r.name,
    path: r.kind === 'config' ? t('ui.serverConfig') : r.path,
    score: r.score,
    grade: r.score === null ? t('status.unreadable') : t('ui.score') + ' ' + r.score,
    partial: r.status === 'partial' ? t('status.partial') : '',
    notes: r.notes.map((n) => t('notes.' + n.key, n.vars)),
    clean: r.status !== 'unreadable' && !r.findings.length ? t('ui.noIssues') : '',
    dropped: r.dropped.findings ? t('ui.dropped', { n: r.dropped.findings }) : '',
    ignored: (r.suppressed || []).slice(0, MAX_IGNORED).map((f) => ({
      id: f.id,
      title: t.rule(f.rule, 'title', f.vars),
      where: f.file + (f.line ? ':' + f.line : ''),
      tags: [{ text: t('severity.' + f.severity), tone: f.severity }],
      reason: f.suppression.reason,
      by: t('ignore.by', { by: f.suppression.by, date: i18n.when(t.lang, f.suppression.at) }) + (f.suppression.fileChanged ? ' · ' + t('ignore.fileChanged') : ''),
    })),
    page: at,
    pages: count,
    groups,
  };
}

// The summary as plain lines, for the server console.
function lines(result, t) {
  const totals = result.totals;
  const out = [
    t('ui.done', { resources: totals.resources, files: totals.files, lines: totals.lines, time: (result.durationMs / 1000).toFixed(2) + ' s' }),
    t('ui.versions', { version: result.version, catalog: result.catalog_version }),
  ];
  if (result.score !== null) out.push(t('ui.overall') + ': ' + result.score);
  if (result.worst && totals.graded > 1) out.push(t('ui.worst', result.worst));
  out.push(SEVERITIES.map((sev) => t('severity.' + sev) + ' ' + totals[sev]).join('  ·  '));
  for (const fact of facts(result, t)) out.push(fact.text);
  if (result.longestStepMs !== undefined) out.push(t('ui.longestStep', { ms: result.longestStepMs }));
  const changed = changeLines(result, t);
  if (result.changes) out.push(t('changes.title') + ':');
  for (const line of changed) out.push('  ' + line.text);
  const flagged = ordered(result).map((x) => x.r).filter((r) => r.findings.length || r.status === 'unreadable').slice(0, 15);
  const longest = Math.max.apply(null, flagged.map((r) => r.name.length).concat(8));
  for (const r of flagged) {
    const counts = SEVERITIES.map((sev) => [sev, r.findings.filter((f) => f.severity === sev).length]).filter((pair) => pair[1]);
    const what = r.status === 'unreadable' ? t('status.unreadable') : counts.map((pair) => t('severity.' + pair[0]) + ' ' + pair[1]).join(', ');
    out.push('  ' + (r.score === null ? '  –' : String(r.score).padStart(3)) + '  ' + r.name.padEnd(longest) + '  ' + what);
  }
  return out;
}

module.exports = { PAGE, text, summary, list, detail, lines };
