// What is different since the last full scan: files, warnings, scores and txAdmin's admins.
// Files are compared by their hash. Warnings are only compared when both scans used the same
// rule catalog: with different rules, "new" and "gone" would mean nothing.
const SHOWN = 12;

// Two folders can carry the same name ([cars]/garage and [old]/garage), so a resource is told
// apart by where it is, not by what it is called.
function keyOf(resource) {
  return resource.path || resource.name;
}

function nameOf(entry, key) {
  return entry.name || key;
}

// A resource moved to another folder is still the same resource, as long as it is the only
// one of that name that moved.
function moved(before, resource, current) {
  const gone = Object.keys(before.resources).filter((key) => nameOf(before.resources[key], key) === resource.name && !current.has(key));
  const arrived = [...current.values()].filter((r) => r.name === resource.name && !before.resources[keyOf(r)]);
  return gone.length === 1 && arrived.length === 1 ? gone[0] : null;
}

// What is kept from a scan to compare the next one against. No code and no secrets: names,
// hashes and scores. A resource left out on purpose this time keeps what was known about it.
function baseline(result, before) {
  const resources = {};
  const known = (before && before.resources) || {};
  for (const skipped of result.skipped || []) {
    for (const key of Object.keys(known)) if (nameOf(known[key], key) === skipped.name) resources[key] = known[key];
  }
  for (const r of result.resources) {
    const findings = {};
    for (const f of r.findings.concat(r.suppressed || [])) findings[f.id] = [f.rule, f.severity, f.file];
    resources[keyOf(r)] = { name: r.name, kind: r.kind, status: r.status, score: r.score, fingerprints: r.fingerprints || {}, findings };
  }
  return {
    schema_version: result.schema_version,
    version: result.version,
    catalog_version: result.catalog_version,
    at: result.startedAt,
    resources,
    txAdmin: result.txWatch ? { files: result.txWatch.files, admins: result.txWatch.admins } : before && before.txAdmin ? before.txAdmin : null,
  };
}

function diffKeys(before, after) {
  const out = { added: [], removed: [], changed: [] };
  for (const key of Object.keys(after)) {
    if (!(key in before)) out.added.push(key);
    else if (before[key] !== after[key]) out.changed.push(key);
  }
  for (const key of Object.keys(before)) if (!(key in after)) out.removed.push(key);
  return out;
}

function short(list) {
  return { total: list.length, names: list.slice(0, SHOWN) };
}

function admins(before, after) {
  if (!before || !after) return null;
  const names = diffKeys(before.admins || {}, after.admins || {});
  const files = diffKeys(before.files || {}, after.files || {});
  if (!names.added.length && !names.removed.length && !names.changed.length && !files.added.length && !files.removed.length && !files.changed.length) return null;
  return { added: names.added, removed: names.removed, changed: names.changed, files: files.added.concat(files.changed, files.removed) };
}

// Marks the warnings that were not there before and returns the summary, or null when there
// is nothing to compare against.
function compare(before, result) {
  if (!before || !before.resources) return null;
  if (before.schema_version !== result.schema_version) return null;
  const sameRules = before.catalog_version === result.catalog_version;
  const out = {
    since: before.at,
    previous: { version: before.version, catalog_version: before.catalog_version },
    rulesChanged: !sameRules,
    added: [],
    removed: [],
    changed: [],
    newFindings: sameRules ? 0 : null,
    resolved: sameRules ? [] : null,
    txAdmin: admins(before.txAdmin, result.txWatch),
  };
  const current = new Map(result.resources.map((r) => [keyOf(r), r]));
  const names = {};
  for (const r of result.resources) names[r.name] = (names[r.name] || 0) + 1;
  for (const key of Object.keys(before.resources)) if (!current.has(key)) names[nameOf(before.resources[key], key)] = (names[nameOf(before.resources[key], key)] || 0) + 1;
  // the folder is only shown where the name alone would not say which copy it is
  const label = (name, key) => (names[name] > 1 ? key : name);
  const seen = new Set();
  for (const r of result.resources) {
    const key = before.resources[keyOf(r)] ? keyOf(r) : moved(before, r, current);
    const old = key ? before.resources[key] : null;
    if (key) seen.add(key);
    const shown = label(r.name, keyOf(r));
    const all = r.findings.concat(r.suppressed || []);
    if (!old) {
      // a single resource scanned by itself may simply never have been in a full scan
      if (!result.only) out.added.push(shown);
      if (sameRules && !result.only) {
        for (const f of all) f.isNew = true;
        out.newFindings += r.findings.length;
      }
      continue;
    }
    const files = diffKeys(old.fingerprints || {}, r.fingerprints || {});
    const entry = { name: shown, files: { added: short(files.added), removed: short(files.removed), changed: short(files.changed) }, scoreBefore: old.score, score: r.score, newFindings: 0, resolved: 0 };
    if (old.status !== r.status) entry.statusBefore = old.status;
    if (sameRules) {
      const now = new Set(all.map((f) => f.id));
      // an ignored warning is marked too, but only what is shown is counted
      for (const f of all) {
        if (f.id in old.findings) continue;
        f.isNew = true;
        if (r.findings.includes(f)) entry.newFindings++;
      }
      for (const id of Object.keys(old.findings)) {
        if (now.has(id)) continue;
        entry.resolved++;
        out.resolved.push({ resource: shown, rule: old.findings[id][0], severity: old.findings[id][1], file: old.findings[id][2] });
      }
      out.newFindings += entry.newFindings;
    }
    const touched = files.added.length || files.removed.length || files.changed.length || entry.newFindings || entry.resolved || entry.statusBefore;
    if (touched) out.changed.push(entry);
  }
  const skipped = new Set((result.skipped || []).map((s) => s.name));
  if (!result.only) {
    for (const key of Object.keys(before.resources)) {
      const name = nameOf(before.resources[key], key);
      if (!seen.has(key) && !skipped.has(name)) out.removed.push(label(name, key));
    }
  }
  out.any = Boolean(out.added.length || out.removed.length || out.changed.length || out.txAdmin);
  return out;
}

module.exports = { baseline, compare };
