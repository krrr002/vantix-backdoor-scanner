// Rules only say what they saw. This layer puts the sightings together: it checks each rule's
// conditions against everything else found in the file and the resource, settles the final
// severity and confidence, folds repeats into one warning and applies the limits.
const score = require('./score');
const { redact } = require('./secrets');
const { shortHash } = require('./input');

const MAX_OCCURRENCES = 10;

function handlerAt(file, at) {
  return file.handlers.some((h) => at > h.bodyStart && at < h.bodyEnd);
}

// localOnly: conditions about other rules count as met. Used for the first pass, which decides
// what each rule really saw before anything is combined.
function holds(cond, hit, env, localOnly) {
  if (!cond) return true;
  const file = hit.source;
  if (cond.all) return cond.all.every((c) => holds(c, hit, env, localOnly));
  if (cond.any) return cond.any.some((c) => holds(c, hit, env, localOnly));
  if (cond.not) return localOnly && mentionsSignal(cond.not) ? true : !holds(cond.not, hit, env, localOnly);
  if (cond.signal) {
    if (localOnly) return true;
    if (cond.scope === 'resource') return env.resourceSignals.has(cond.signal);
    const lines = (env.fileSignals.get(hit.file) || new Map()).get(cond.signal);
    if (!lines) return false;
    return cond.within === undefined || lines.some((line) => Math.abs(line - hit.line) <= cond.within);
  }
  if (cond.fact !== undefined) return 'is' in cond ? hit.facts[cond.fact] === cond.is : Boolean(hit.facts[cond.fact]);
  if (!file) return false;
  if (cond.side) return cond.side.includes(file.side);
  if (cond.path) return cond.path.test(file.path);
  if (cond.clientVisible) return file.clientVisible;
  if (cond.minified) return file.minified;
  if (cond.inHandler) return hit.at !== undefined && handlerAt(file, hit.at);
  if (cond.fileHas) return cond.fileHas.test(file.code);
  if (cond.lineHas) return cond.lineHas.test(file.lineText(hit.line));
  return false;
}

function mentionsSignal(cond) {
  if (cond.signal) return true;
  return [].concat(cond.all || [], cond.any || [], cond.not || []).some(mentionsSignal);
}

function grade(rule, hit, env) {
  const out = { severity: rule.severity, confidence: rule.confidence };
  for (const step of rule.escalate || []) {
    if (!holds(step.if, hit, env, false)) continue;
    if (step.drop) return null;
    if (step.severity) out.severity = step.severity;
    if (step.confidence) out.confidence = step.confidence;
    break;
  }
  // less sure when the rule says so, when the code cannot be read, and when the manifest never
  // loads the file: it only runs if something else pulls it in
  const loose = hit.source && hit.source.listed === false;
  const unsure = loose || (hit.source && hit.source.minified && !hit.rule.firm) || (hit.rule.soften && holds(hit.rule.soften, hit, env, false));
  if (unsure && out.confidence !== 'review') {
    out.confidence = score.CONFIDENCES[score.CONFIDENCES.indexOf(out.confidence) + 1];
  }
  return out;
}

function clean(text, masked) {
  let out = String(text).replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  out = out.replace(/\t/g, '  ').replace(/ {12,}/g, (run) => ' [' + run.length + '×␠] ').trim();
  if (out.length > 280) out = out.slice(0, 280) + '…';
  return masked ? redact(out) : out;
}

// hits: [{ rule, file, line, at, facts, vars, decoded, snippet, source }]
function correlate(hits, context) {
  const env = { fileSignals: new Map(), resourceSignals: new Set() };
  const seen = hits.filter((hit) => holds(hit.rule.when, hit, env, true));
  for (const hit of seen) {
    if (!env.fileSignals.has(hit.file)) env.fileSignals.set(hit.file, new Map());
    const bySignal = env.fileSignals.get(hit.file);
    if (!bySignal.has(hit.rule.id)) bySignal.set(hit.rule.id, []);
    bySignal.get(hit.rule.id).push(hit.line);
    env.resourceSignals.add(hit.rule.id);
  }

  let graded = [];
  for (const hit of seen) {
    if (!holds(hit.rule.when, hit, env, false)) continue;
    const result = grade(hit.rule, hit, env);
    if (result) graded.push(Object.assign({}, hit, result));
  }
  // a stronger rule about the same line replaces the weaker ones it names
  const stronger = new Set();
  for (const hit of graded) for (const id of hit.rule.supersedes || []) stronger.add(id + '\n' + hit.file + '\n' + hit.line);
  graded = graded.filter((hit) => hit.rule.report !== false && !stronger.has(hit.rule.id + '\n' + hit.file + '\n' + hit.line));

  const groups = new Map();
  for (const hit of graded) {
    const key = hit.rule.id + '\n' + hit.file;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(hit);
  }
  const dropped = { occurrences: 0, findings: 0 };
  let findings = [];
  for (const group of groups.values()) {
    group.sort((a, b) => score.rank(a) - score.rank(b) || a.line - b.line);
    const worst = group[0];
    const byLine = group.slice().sort((a, b) => a.line - b.line);
    // every piece of code this warning points at, wherever in the file it now sits
    const pieces = [...new Set(group.map((h) => String(h.snippet).replace(/\s+/g, ' ').trim()))].sort();
    dropped.occurrences += Math.max(0, byLine.length - MAX_OCCURRENCES);
    const finding = {
      id: shortHash([worst.rule.id, context.resource, worst.file, String(worst.snippet).replace(/\s+/g, ' ').trim()].join('\n')),
      rule: worst.rule.id,
      category: worst.rule.category,
      severity: worst.severity,
      confidence: worst.confidence,
      resource: context.resource,
      file: worst.file,
      line: worst.line,
      snippet: clean(worst.snippet, context.redact),
      count: group.length,
      occurrences: byLine.slice(0, MAX_OCCURRENCES).map((h) => ({ line: h.line, snippet: clean(h.snippet, context.redact) })),
      vars: worst.vars || {},
      fileHash: context.fingerprints[worst.file] || null,
      fragment: shortHash(pieces.join('\n')),
    };
    if (worst.decoded) finding.decoded = clean(worst.decoded, context.redact);
    findings.push(finding);
  }
  findings.sort(score.compare);
  if (findings.length > context.maxFindings) {
    dropped.findings = findings.length - context.maxFindings;
    findings = findings.slice(0, context.maxFindings);
  }
  return { findings, dropped };
}

module.exports = { correlate, holds };
