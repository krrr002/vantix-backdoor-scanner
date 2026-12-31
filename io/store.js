// What the scanner remembers between runs: the warnings somebody chose to ignore, and what
// the last full scan looked like. Both live in the scanner's own data folder as plain JSON.
const fs = require('fs');
const path = require('path');
const disk = require('./disk');
const { shortHash } = require('../engine/input');

const SCHEMA = 1;

function folder(config) {
  return config && config.dataDir ? path.resolve(config.dataDir) : path.join(disk.OWN_DIR, 'data');
}

function readJson(file) {
  if (!fs.existsSync(file)) return { value: null };
  try {
    return { value: JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch (err) {
    return { value: null, broken: true };
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  disk.writeAtomic(file, JSON.stringify(value, null, 2) + '\n');
}

function suppressionsFile(dir) {
  return path.join(dir, 'suppressions.json');
}

function loadSuppressions(dir) {
  const read = readJson(suppressionsFile(dir));
  const items = read.value && Array.isArray(read.value.items) ? read.value.items.filter((item) => item && typeof item.id === 'string' && typeof item.reason === 'string') : [];
  return { items, broken: Boolean(read.broken) };
}

// A file that could not be understood is set aside under another name, never overwritten.
function saveSuppressions(dir, items) {
  const file = suppressionsFile(dir);
  if (readJson(file).broken) fs.renameSync(file, path.join(dir, 'suppressions.unreadable-' + Date.now() + '.json'));
  writeJson(file, { schema_version: SCHEMA, items });
}

// One baseline per server and per way of scanning it: the console sees server.cfg and a
// running server does not, so comparing one with the other would invent changes.
function baselineFile(dir, mode, root) {
  const where = path.normalize(String(root || '')).replace(/[\\/]+$/, '').toLowerCase();
  return path.join(dir, 'last-scan-' + mode + '-' + shortHash(where) + '.json');
}

function loadBaseline(dir, mode, root) {
  return readJson(baselineFile(dir, mode, root)).value;
}

function saveBaseline(dir, mode, root, baseline) {
  writeJson(baselineFile(dir, mode, root), baseline);
}

module.exports = { folder, loadSuppressions, saveSuppressions, loadBaseline, saveBaseline };
