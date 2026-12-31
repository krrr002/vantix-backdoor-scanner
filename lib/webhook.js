// The optional summary for Discord. It is built here, in one place, so there is one place to
// check what leaves the machine: scores, counts and resource names. No code, no file names,
// no secrets, no names of administrators.
const { SEVERITIES } = require('../engine/score');

// Discord's own limits for one message.
const LIMIT = { embed: 6000, description: 4096, field: 1024 };
const HOSTS = /^(?:(?:canary|ptb)\.)?discord(?:app)?\.com$/i;
const LISTED = 8;
const COLORS = { good: 0x6fdc8c, mid: 0xffb454, bad: 0xff6b7d, none: 0x9db0d0 };

// Only a Discord webhook address is accepted, so this can never be pointed anywhere else.
function target(url) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch (err) {
    return null;
  }
  if (parsed.protocol !== 'https:' || !HOSTS.test(parsed.hostname) || parsed.port) return null;
  return /^\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+\/?$/.test(parsed.pathname) ? parsed : null;
}

// A resource is named by its folder, and a folder can be called anything.
function name(value) {
  return '`' + String(value).replace(/[`\r\n\t]/g, '').slice(0, 60) + '`';
}

// As many lines as fit, and how many were left out.
function fit(lines, limit, more) {
  const kept = [];
  let used = 0;
  for (let i = 0; i < lines.length; i++) {
    const rest = lines.length - i - 1;
    const reserve = rest > 0 ? more(rest).length + 1 : 0;
    if (used + lines[i].length + 1 + reserve > limit) return kept.concat(more(lines.length - i)).join('\n');
    kept.push(lines[i]);
    used += lines[i].length + 1;
  }
  return kept.join('\n');
}

function payload(result, t) {
  const totals = result.totals;
  const more = (n) => '… ' + t('ui.andMore', { n });
  const about = [
    '**' + t('ui.overall') + ': ' + (result.score === null ? '–' : result.score) + '**',
    SEVERITIES.map((sev) => t('severity.' + sev) + ' ' + totals[sev]).join(' · '),
    t('ui.done', { resources: totals.resources, files: totals.files, lines: totals.lines, time: (result.durationMs / 1000).toFixed(2) + ' s' }),
  ];
  if (result.only) about.push(t('panel.onlyOne', { name: name(result.only) }));
  if (totals.unreadable) about.push(t('ui.excluded', { n: totals.unreadable }));
  if (totals.suppressed) about.push(t('ui.ignoredCount', { n: totals.suppressed }));

  const fields = [];
  const flagged = result.resources
    .filter((r) => r.findings.length || r.status === 'unreadable')
    .sort((a, b) => (a.score === null ? -1 : a.score) - (b.score === null ? -1 : b.score))
    .map((r) => (r.score === null ? '–' : r.score) + '  ' + (r.kind === 'config' ? t('ui.serverConfig') : name(r.name)));
  if (flagged.length) fields.push({ name: t('hook.lowest'), value: fit(flagged, LIMIT.field, more) });

  // the first few names of a list, and how many more there are
  const some = (list) => list.slice(0, LISTED).map(name).join(', ') + (list.length > LISTED ? ' ' + more(list.length - LISTED) : '');
  const changes = result.changes;
  if (changes) {
    const lines = [];
    if (changes.rulesChanged) lines.push(t('hook.rulesChanged'));
    else lines.push(t('changes.newFindings', { n: changes.newFindings }) + ' · ' + t('changes.resolved', { n: changes.resolved.length }));
    if (changes.added.length) lines.push(t('changes.added', { list: some(changes.added) }));
    if (changes.removed.length) lines.push(t('changes.removed', { list: some(changes.removed) }));
    if (changes.changed.length) lines.push(t('hook.touched', { list: some(changes.changed.map((c) => c.name)) }));
    if (changes.txAdmin) lines.push(t('hook.admins'));
    fields.push({ name: t('hook.changes'), value: fit(lines, LIMIT.field, more) });
  }

  const embed = {
    title: 'Vantix Backdoor Scanner · ' + t('hook.title'),
    description: about.join('\n').slice(0, LIMIT.description),
    color: result.score === null ? COLORS.none : result.score >= 80 ? COLORS.good : result.score >= 50 ? COLORS.mid : COLORS.bad,
    fields,
    footer: { text: t('ui.versions', { version: result.version, catalog: result.catalog_version }) },
    timestamp: result.startedAt,
  };
  // the fields are far below the limit for a whole message; this only guards against a change that breaks that
  const size = () => embed.title.length + embed.description.length + embed.footer.text.length + embed.fields.reduce((n, f) => n + f.name.length + f.value.length, 0);
  while (size() > LIMIT.embed && embed.fields.length) embed.fields.pop();
  return { username: 'Vantix Backdoor Scanner', allowed_mentions: { parse: [] }, embeds: [embed] };
}

// Whether a failed attempt is worth the one retry: a network problem or a busy server, not a wrong address.
function retryable(status) {
  return !status || status === 429 || status >= 500;
}

module.exports = { LIMIT, target, payload, retryable };
