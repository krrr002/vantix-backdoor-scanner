// Warnings somebody chose to ignore, with the reason they gave.
// A warning is recognised by its rule, its file and the code it points at, never by its line
// number, so a line added above it changes nothing. The choice holds for exactly the code
// that was looked at: when that code changes, or the same rule finds more of it in the file,
// the warning is shown again.
const { compare } = require('./score');

// What gets stored when a warning is ignored.
function entry(finding, reason, by, at) {
  return {
    id: finding.id,
    rule: finding.rule,
    resource: finding.resource,
    file: finding.file,
    fragment: finding.fragment,
    fileHash: finding.fileHash,
    reason,
    by,
    at,
  };
}

// Sorts every resource's warnings into `findings` (shown and counted) and `suppressed`.
// It can be run again on the same result after the list of ignored warnings changes.
function apply(resources, items) {
  const byId = new Map((items || []).map((item) => [item.id, item]));
  for (const r of resources) {
    const all = r.findings.concat(r.suppressed || []).sort(compare);
    r.findings = [];
    r.suppressed = [];
    for (const f of all) {
      delete f.suppression;
      const item = byId.get(f.id);
      if (!item) {
        r.findings.push(f);
        continue;
      }
      const note = { reason: item.reason, by: item.by, at: item.at };
      if (item.fragment === f.fragment) {
        if (item.fileHash !== f.fileHash) note.fileChanged = true;
        f.suppression = note;
        r.suppressed.push(f);
      } else {
        f.suppression = Object.assign({ stale: true }, note);
        r.findings.push(f);
      }
    }
  }
}

function find(resources, id) {
  for (const r of resources) {
    for (const f of r.findings.concat(r.suppressed || [])) if (f.id === id) return f;
  }
  return null;
}

module.exports = { entry, apply, find };
