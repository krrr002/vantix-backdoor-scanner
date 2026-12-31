// txAdmin keeps its administrators in a folder outside resources. A backdoor that adds one
// there owns the server, so the list is watched from one scan to the next.
// Only names and hashes are kept: password hashes and tokens are never copied anywhere.
const fs = require('fs');
const path = require('path');
const { hash } = require('../engine/input');

const LIMIT = 4 * 1024 * 1024;

function guess(root) {
  const up = path.dirname(root);
  for (const dir of [path.join(up, 'txData'), path.join(path.dirname(up), 'txData')]) if (fs.existsSync(dir)) return dir;
  return null;
}

function small(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size <= LIMIT ? fs.readFileSync(file) : null;
  } catch (err) {
    return null;
  }
}

// root: the resources folder. given: the folder from the configuration, if any.
function read(root, given) {
  const dir = given ? path.resolve(given) : root ? guess(root) : null;
  if (!dir) return { state: 'missing' };
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    return { state: err.code === 'ENOENT' ? 'missing' : 'denied' };
  }
  const files = {};
  const admins = {};
  const list = small(path.join(dir, 'admins.json'));
  if (list) {
    files['admins.json'] = hash(list);
    try {
      for (const admin of JSON.parse(list.toString('utf8'))) {
        if (!admin || typeof admin.name !== 'string') continue;
        // what the admin may do, so a quiet promotion shows up as a change
        admins[admin.name.slice(0, 64)] = hash(JSON.stringify([admin.master === true, admin.permissions || []])).slice(0, 12);
      }
    } catch (err) {
      // not the format this version knows: the file hash still shows that it changed
    }
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const config = small(path.join(dir, entry.name, 'config.json'));
    if (config) files[entry.name + '/config.json'] = hash(config);
  }
  return { state: 'read', files, admins };
}

module.exports = { read };
