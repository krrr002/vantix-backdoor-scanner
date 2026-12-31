// The lines under the totals: what was left out of the scan, and why.
// say(key, vars) gives the text; the caller decides how each tone looks.
function facts(result, say) {
  const totals = result.totals;
  const out = [];
  const add = (tone, text) => out.push({ tone, text });
  // what was left out only matters when the whole server was asked for
  const skipped = (reason) => (result.only ? [] : result.skipped.filter((s) => s.reason === reason).map((s) => s.name));

  if (totals.unreadable) add('warn', say('ui.excluded', { n: totals.unreadable }));
  if (totals.partial) add('', say('status.partial') + ': ' + totals.partial);
  if (totals.suppressed) add('muted', say('ui.ignoredCount', { n: totals.suppressed }));
  if (result.serverCfg === 'denied') add('warn', say('ui.cfgUnread'));
  const refused = result.resources.some((r) => r.notes.some((n) => n.key === 'denied' || n.key === 'deniedPartial'));
  if (refused && result.mode === 'server') add('warn', say('ui.deniedHint'));
  if (skipped('self').length) add('muted', say('ui.skippedSelf'));
  if (skipped('ignored').length) add('muted', say('ui.skippedIgnored', { list: skipped('ignored').join(', ') }));
  if (skipped('system').length) add('muted', say('ui.skippedSystem', { list: skipped('system').join(', ') }));
  if (result.errors.length) add('warn', say('ui.ruleErrors', { n: result.errors.length }));
  return out;
}

module.exports = facts;
