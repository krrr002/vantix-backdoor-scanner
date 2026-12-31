// What changed since the last scan, as lines of text for the console, the report and the panel.
// say(key, vars) gives the text; the caller decides how each tone looks. raw(value) prepares
// a name that is not part of a sentence, for a caller that writes HTML.
const i18n = require('../lib/i18n');

function named(part) {
  const more = part.total - part.names.length;
  return part.names.join(', ') + (more > 0 ? ', …+' + more : '');
}

function lines(result, say, raw) {
  const changes = result.changes;
  const name = raw || ((value) => value);
  const out = [];
  const add = (tone, text) => out.push({ tone, text });
  if (!changes) {
    if (!result.only && result.history !== false) add('muted', say('changes.first'));
    return out;
  }
  add('muted', say('changes.since', { date: i18n.when(say.lang, changes.since) }));
  if (changes.rulesChanged) add('warn', say('changes.rulesChanged', { before: changes.previous.catalog_version, now: result.catalog_version }));
  else if (changes.newFindings || changes.resolved.length) {
    add(changes.newFindings ? 'warn' : '', say('changes.newFindings', { n: changes.newFindings }) + ' · ' + say('changes.resolved', { n: changes.resolved.length }));
  }
  if (changes.added.length) add('warn', say('changes.added', { list: changes.added.join(', ') }));
  if (changes.removed.length) add('', say('changes.removed', { list: changes.removed.join(', ') }));
  for (const entry of changes.changed) {
    const parts = [];
    if (entry.files.changed.total) parts.push(say('changes.partChanged', { n: entry.files.changed.total, list: named(entry.files.changed) }));
    if (entry.files.added.total) parts.push(say('changes.partAdded', { n: entry.files.added.total, list: named(entry.files.added) }));
    if (entry.files.removed.total) parts.push(say('changes.partRemoved', { n: entry.files.removed.total, list: named(entry.files.removed) }));
    if (entry.newFindings) parts.push(say('changes.partNew', { n: entry.newFindings }));
    if (entry.resolved) parts.push(say('changes.partGone', { n: entry.resolved }));
    if (entry.scoreBefore !== entry.score && entry.scoreBefore !== null && entry.score !== null) parts.push(say('changes.partScore', { before: entry.scoreBefore, now: entry.score }));
    add(entry.newFindings ? 'warn' : '', name(entry.name) + ' — ' + parts.join(' · '));
  }
  const tx = changes.txAdmin;
  if (tx) {
    if (tx.added.length) add('warn', say('changes.adminsAdded', { list: tx.added.join(', ') }));
    if (tx.changed.length) add('warn', say('changes.adminsChanged', { list: tx.changed.join(', ') }));
    if (tx.removed.length) add('', say('changes.adminsRemoved', { list: tx.removed.join(', ') }));
    if (tx.files.length) add('warn', say('changes.txFiles', { list: tx.files.join(', ') }));
  }
  if (!changes.any && !changes.rulesChanged && !changes.newFindings && !changes.resolved.length) add('', say('changes.none'));
  return out;
}

module.exports = lines;
