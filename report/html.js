// Turns a scan result into one HTML page that needs nothing else: no network, no fonts, no
// libraries. Everything that comes from the scanned files is escaped before it is written,
// and the page's own policy refuses any script or style other than the two it ships with.
const crypto = require('crypto');
const i18n = require('../lib/i18n');
const summaryFacts = require('./facts');
const changeLines = require('./changes');
const { SEVERITIES, CONFIDENCES, POINTS, FACTOR, FULL_WEIGHT } = require('../engine/score');

// Private-use characters that mark where a value was dropped into a sentence. They survive
// escaping and become <bdi>, so a name or a piece of code keeps its own reading direction
// inside right-to-left text.
const OPEN = '\uE000';
const CLOSE = '\uE001';
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

function plain(value) {
  return String(value === undefined || value === null ? '' : value).replace(/[\uE000\uE001]/g, '');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"'`]/g, (c) => ENTITIES[c]);
}

const esc = (value) => escapeHtml(plain(value));

function marked(vars) {
  const out = {};
  for (const [name, value] of Object.entries(vars || {})) out[name] = OPEN + plain(value) + CLOSE;
  return out;
}

// In right-to-left text, a run of Latin text such as "Wait(0)" or "server.cfg" is kept together.
function isolateLatin(text) {
  return text.split(/(\uE000[^\uE001]*\uE001)/).map((part) => {
    if (part.startsWith(OPEN)) return part;
    return part.replace(/[\x21-\x7e]+(?: [\x21-\x7e]+)*/g, (run) => {
      if (!/[A-Za-z]/.test(run)) return run;
      let lead = '';
      let tail = (/[.,;:!?]+$/.exec(run) || [''])[0];
      let core = run.slice(0, run.length - tail.length);
      if (core.startsWith('(') && !core.includes(')')) {
        lead = '(';
        core = core.slice(1);
      }
      if (core.endsWith(')') && !core.includes('(')) {
        tail = ')' + tail;
        core = core.slice(0, -1);
      }
      return lead + OPEN + core + CLOSE + tail;
    });
  }).join('');
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('base64');
}

function embeddable(text, closing) {
  const clean = String(text).replace(/\r\n?/g, '\n');
  if (clean.toLowerCase().includes(closing)) throw new Error('The report assets must not contain ' + closing);
  return clean;
}

function tone(value) {
  if (value === null || value === undefined) return 'c-none';
  return value >= 80 ? 'c-ok' : value >= 50 ? 'c-mid' : 'c-bad';
}

// result: what engine.summarize returned. t: a translator from lib/i18n.
// assets: { css, js }, the text of report/style.css and report/client.js.
function render(result, t, assets) {
  const css = embeddable(assets.css, '</style');
  const js = embeddable(assets.js, '</script');
  const say = (key, vars) => {
    const text = t(key, marked(vars));
    return escapeHtml(t.rtl ? isolateLatin(text) : text).replace(/\uE000/g, '<bdi>').replace(/\uE001/g, '</bdi>');
  };
  say.lang = t.lang;
  const sayRule = (id, field, vars) => {
    const text = t.rule(id, field, marked(vars));
    return escapeHtml(t.rtl ? isolateLatin(text) : text).replace(/\uE000/g, '<bdi>').replace(/\uE001/g, '</bdi>');
  };
  const code = (value, cls) => '<bdi class="mono' + (cls ? ' ' + cls : '') + '">' + esc(value) + '</bdi>';
  const tag = (text, cls) => '<span class="tag' + (cls ? ' ' + cls : '') + '">' + text + '</span>';

  function entry(f, texts, uniform, sharedText) {
    const where = f.file + (f.line ? ':' + f.line : '');
    const parts = ['<div class="entry" data-sev="' + esc(f.severity) + '" data-conf="' + esc(f.confidence) + '">'];
    parts.push('<div class="where">' + code(where, 'file')
      + (uniform ? '' : tag(say('severity.' + f.severity), 'c-' + f.severity) + tag(say('confidence.' + f.confidence)))
      + (f.isNew ? tag(say('changes.isNew'), 'c-new') : '')
      + (f.count > 1 ? '<span class="muted small">' + say('ui.times', { n: f.count }) + '</span>' : '')
      + '<span class="id mono" dir="ltr">#' + esc(f.id) + '</span></div>');
    if (f.suppression && f.suppression.stale) parts.push('<p class="extra c-high">' + say('ignore.stale', { reason: f.suppression.reason }) + '</p>');
    if (!sharedText) parts.push(explain(texts));
    if (f.snippet) parts.push('<pre dir="ltr"><code>' + esc(f.snippet) + '</code></pre>');
    if (f.count > 1) {
      const lines = f.occurrences.slice(1).map((o) => o.line);
      const more = f.count - f.occurrences.length;
      if (lines.length) parts.push('<p class="extra">' + say('ui.alsoAt', { lines: lines.join(', ') }) + (more > 0 ? ' ' + say('ui.andMore', { n: more }) : '') + '</p>');
    }
    if (f.decoded) parts.push('<p class="extra"><b>' + say('ui.decoded') + '</b> ' + code(f.decoded) + '</p>');
    if (f.vars && f.vars.call) parts.push('<p class="extra"><b>' + say('ui.call') + '</b> ' + code(f.vars.call) + '</p>');
    parts.push('</div>');
    return parts.join('');
  }

  function explain(texts) {
    return '<div class="explain"><div><h3>' + say('ui.why') + '</h3><p>' + texts.what + '</p></div>'
      + '<div><h3>' + say('ui.fix') + '</h3><p>' + texts.fix + '</p></div></div>';
  }

  // Warnings of the same rule share one explanation.
  function group(rule, list) {
    const texts = list.map((f) => ({ what: sayRule(rule, 'what', f.vars), fix: sayRule(rule, 'fix', f.vars) }));
    const head = list[0];
    const uniform = list.every((f) => f.severity === head.severity && f.confidence === head.confidence);
    const sharedText = texts.every((x) => x.what === texts[0].what && x.fix === texts[0].fix);
    const serious = head.severity === 'critical' || head.severity === 'high';
    return '<details class="group" data-cat="' + esc(head.category) + '"' + (serious ? ' open' : '') + '><summary>'
      + tag(say('severity.' + head.severity), 'c-' + head.severity)
      + (uniform ? tag(say('confidence.' + head.confidence)) : '')
      + '<span class="title">' + sayRule(rule, 'title', {}) + '</span>'
      + '<span class="rule mono" dir="ltr">' + esc(rule) + '</span>'
      + '<span class="times">' + say('category.' + head.category) + '</span>'
      + '</summary><div class="group-body">'
      + (sharedText ? explain(texts[0]) : '')
      + list.map((f, i) => entry(f, texts[i], uniform, sharedText)).join('')
      + '</div></details>';
  }

  // What somebody chose not to see, with the reason they gave. It does not count for the score.
  function ignored(list) {
    return '<details class="ignored"><summary>' + say('ignore.title') + ' (' + list.length + ')</summary>'
      + list.map((f) => '<div class="ignored-item"><div class="where">' + tag(say('severity.' + f.severity), 'c-' + f.severity)
        + '<span class="title">' + sayRule(f.rule, 'title', f.vars) + '</span>' + code(f.file + (f.line ? ':' + f.line : ''), 'file')
        + '<span class="id mono" dir="ltr">#' + esc(f.id) + '</span></div>'
        + '<p class="extra"><b>' + say('ignore.reason') + '</b> <bdi>' + esc(f.suppression.reason) + '</bdi></p>'
        + '<p class="muted small">' + say('ignore.by', { by: f.suppression.by, date: i18n.when(t.lang, f.suppression.at) })
        + (f.suppression.fileChanged ? ' · ' + say('ignore.fileChanged') : '') + '</p></div>').join('')
      + '</details>';
  }

  function resource(r, index) {
    const groups = new Map();
    for (const f of r.findings) {
      if (!groups.has(f.rule)) groups.set(f.rule, []);
      groups.get(f.rule).push(f);
    }
    const grade = r.score === null ? say('status.unreadable') : say('ui.score') + ' ' + r.score;
    const parts = ['<section class="card res" id="r-' + index + '" data-name="' + esc(r.name) + '">'];
    parts.push('<div class="res-head"><h2><bdi>' + esc(r.name) + '</bdi></h2>'
      + (r.kind === 'config' ? '<span class="path">' + say('ui.serverConfig') + '</span>' : code(r.path, 'path'))
      + (r.status === 'partial' ? tag(say('status.partial'), 'c-high') : '')
      + '<span class="score ' + tone(r.score) + '">' + grade + '</span></div>');
    if (r.notes.length) parts.push('<ul class="notes">' + r.notes.map((n) => '<li>' + say('notes.' + n.key, n.vars) + '</li>').join('') + '</ul>');
    if (r.status !== 'unreadable' && !r.findings.length) parts.push('<p class="clean c-ok">' + say('ui.noIssues') + '</p>');
    for (const [rule, list] of groups) parts.push(group(rule, list));
    if (r.dropped.findings) parts.push('<p class="muted small">' + say('ui.dropped', { n: r.dropped.findings }) + '</p>');
    if (r.suppressed && r.suppressed.length) parts.push(ignored(r.suppressed));
    parts.push('</section>');
    return parts.join('');
  }

  const totals = result.totals;
  const ordered = result.resources.slice().sort((a, b) => (a.score === null ? -1 : a.score) - (b.score === null ? -1 : b.score));
  const categories = [...new Set([].concat(...ordered.map((r) => r.findings.map((f) => f.category))))];
  const folder = plain(result.root || '').split(/[\\/]/).filter(Boolean).slice(-2).join('/');
  const date = i18n.when(t.lang, result.startedAt);

  // the ring is drawn with attributes, because the page's policy allows no inline styles
  const ring = 2 * Math.PI * 30;
  const filled = result.score === null ? 0 : (result.score / 100) * ring;
  const gauge = '<div class="gauge ' + tone(result.score) + '"><svg viewBox="0 0 72 72" role="img" aria-label="' + say('ui.overall') + '">'
    + '<circle class="track" cx="36" cy="36" r="30"/>'
    + '<circle class="value" cx="36" cy="36" r="30" transform="rotate(-90 36 36)" stroke-dasharray="' + filled.toFixed(1) + ' ' + ring.toFixed(1) + '"/>'
    + '<text x="36" y="37" text-anchor="middle" dominant-baseline="middle">' + (result.score === null ? '–' : result.score) + '</text></svg>'
    + '<div><div class="gauge-label">' + say('ui.overall') + '</div>'
    + (result.worst && totals.graded > 1 ? '<div class="muted small">' + say('ui.worst', result.worst) + '</div>' : '') + '</div></div>';

  const nav = ordered.map((r) => '<a href="#r-' + result.resources.indexOf(r) + '"><span class="num ' + tone(r.score) + '">'
    + (r.score === null ? '–' : r.score) + '</span><span class="name"><bdi>' + esc(r.name) + '</bdi></span></a>').join('');

  const TONES = { warn: 'c-high', muted: 'muted' };
  const facts = summaryFacts(result, say).map((fact) => '<p' + (TONES[fact.tone] ? ' class="' + TONES[fact.tone] + '"' : '') + '>' + fact.text + '</p>');
  if (!totals.findings) facts.push('<p class="muted">' + say('ui.noIssuesHint') + '</p>');

  const changed = changeLines(result, say, (value) => '<bdi>' + esc(value) + '</bdi>');
  const changes = !changed.length ? '' : '<section class="card facts changes"><h2>' + say('changes.title') + '</h2>'
    + changed.map((line) => '<p' + (TONES[line.tone] ? ' class="' + TONES[line.tone] + '"' : '') + '>' + line.text + '</p>').join('') + '</section>\n';

  const chips = (kind, values, prefix) => '<div class="chips">' + values.map((v) => '<button type="button" class="chip" data-kind="' + kind
    + '" data-value="' + v + '" aria-pressed="false">' + say(prefix + '.' + v) + '</button>').join('') + '</div>';
  const filters = !totals.findings ? '' : '<section class="card filters" id="filters" hidden>'
    + '<span class="group-label">' + say('ui.severity') + '</span>' + chips('sev', SEVERITIES, 'severity')
    + '<span class="group-label">' + say('ui.confidence') + '</span>' + chips('conf', CONFIDENCES, 'confidence')
    + '<select class="field" id="category" aria-label="' + say('ui.category') + '"><option value="">' + say('ui.category') + ': ' + say('ui.all') + '</option>'
    + categories.map((c) => '<option value="' + esc(c) + '">' + say('category.' + c) + '</option>').join('') + '</select>'
    + '<input class="field" id="search" type="search" autocomplete="off" placeholder="' + say('ui.search') + '" aria-label="' + say('ui.search') + '">'
    + '<button type="button" class="chip" id="clear" hidden>' + say('ui.clear') + '</button>'
    + '<span class="count" id="counter" data-template="' + esc(t('ui.showing')) + '"></span></section>'
    + '<p class="card muted" id="empty" hidden>' + say('ui.noMatch') + '</p>';

  const policy = [
    "default-src 'none'",
    "style-src 'sha256-" + sha256(css) + "'",
    "script-src 'sha256-" + sha256(js) + "'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');

  return '<!doctype html>\n<html lang="' + esc(t.lang) + '" dir="' + (t.rtl ? 'rtl' : 'ltr') + '">\n<head>\n<meta charset="utf-8">\n'
    + '<meta http-equiv="Content-Security-Policy" content="' + policy + '">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="referrer" content="no-referrer">\n<meta name="robots" content="noindex">\n'
    + '<title>Vantix Backdoor Scanner · ' + say('ui.reportTitle') + '</title>\n<style>' + css + '</style>\n</head>\n<body>\n'
    + '<aside class="side"><div class="brand"><div class="brand-mark"></div><div><div class="brand-name">Vantix Backdoor Scanner</div>'
    + '<div class="brand-sub">' + say('ui.reportTitle') + '</div></div></div>' + gauge
    + '<div class="nav-title">' + say('ui.resources') + '</div><nav class="nav">' + nav + '</nav></aside>\n'
    + '<main><div class="wrap">\n'
    + '<header class="head"><h1>' + say('ui.reportTitle') + '</h1><div class="meta">'
    + '<span>' + say('ui.generated', { date }) + '</span>'
    + '<span>' + say('ui.versions', { version: result.version, catalog: result.catalog_version }) + '</span>'
    + (folder ? '<span>' + say('ui.folder') + ': ' + code(folder) + '</span>' : '') + '</div></header>\n'
    + (result.redacted ? '' : '<p class="card banner warn">' + say('ui.unredacted') + '</p>\n')
    + '<section class="tiles">' + SEVERITIES.map((s) => '<div class="card tile"><span class="count ' + (totals[s] ? 'c-' + s : 'c-none') + '">' + totals[s]
      + '</span><span class="label">' + say('severity.' + s) + '</span></div>').join('') + '</section>\n'
    + '<section class="card facts"><p>' + say('ui.done', { resources: totals.resources, files: totals.files, lines: totals.lines, time: (result.durationMs / 1000).toFixed(2) + ' s' }) + '</p>'
    + facts.join('') + '</section>\n'
    + changes
    + filters + '\n'
    + result.resources.map((r, i) => ({ r, i })).sort((a, b) => ordered.indexOf(a.r) - ordered.indexOf(b.r)).map(({ r, i }) => resource(r, i)).join('\n') + '\n'
    + '<section class="card how"><h2>' + say('score.title') + '</h2><p>' + say('score.how', Object.assign({ full: FULL_WEIGHT }, POINTS, FACTOR)) + '</p><p>' + say('score.overall') + '</p>'
    + (totals.findings ? '<p>' + say('ui.estimate') + '</p>' : '') + (result.redacted ? '<p>' + say('ui.redacted') + '</p>' : '') + '</section>\n'
    + '<footer>' + say('ui.versions', { version: result.version, catalog: result.catalog_version }) + '</footer>\n'
    + '</div></main>\n<script>' + js + '</script>\n</body>\n</html>\n';
}

module.exports = { render };
