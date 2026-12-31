// Everything the console version reads from disk goes through here.
// The engine only ever sees the names and bytes this file hands it.
const fs = require('fs');
const path = require('path');
const engine = require('../engine');

const OWN_DIR = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['.git', '.svn', '.hg', '.github', '.vscode', '.idea', 'node_modules']);
// ERR_ACCESS_DENIED is what FXServer's own sandbox answers when a resource may not read a path.
const DENIED = new Set(['EACCES', 'EPERM', 'ERR_ACCESS_DENIED']);

function inside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function realpath(p) {
  try {
    return fs.realpathSync(p);
  } catch (err) {
    return null;
  }
}

function list(dir) {
  try {
    return { items: fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) };
  } catch (err) {
    return { items: [], refused: DENIED.has(err.code) ? 'denied' : 'error' };
  }
}

function entries(dir) {
  return list(dir).items;
}

// What a directory entry really is. A link is followed only while it stays inside `boundary`;
// a link that cannot be resolved (a sandbox refusing it, a dangling target) counts as outside.
function kind(entry, abs, boundary) {
  if (!entry.isSymbolicLink()) return entry.isDirectory() ? 'dir' : entry.isFile() ? 'file' : 'other';
  const real = realpath(abs);
  if (!real || !inside(boundary, real)) return 'outside';
  try {
    const stat = fs.statSync(real);
    return stat.isDirectory() ? 'dir' : stat.isFile() ? 'file' : 'other';
  } catch (err) {
    return 'outside';
  }
}

function hasManifest(dir) {
  return engine.MANIFESTS.some((name) => fs.existsSync(path.join(dir, name)));
}

// Finds resources the way FXServer does: a folder with a manifest is a resource and a
// [bracketed] folder is a category that is searched further.
function locate(given) {
  let root = path.resolve(given);
  const found = { root, single: false, resources: [], categories: [], links: 0 };
  if (hasManifest(root)) {
    found.single = true;
    found.resources.push({ name: path.basename(root), dir: root, rel: path.basename(root), loadable: true });
    return found;
  }
  if (!entries(root).some((e) => /^\[.*\]$/.test(e.name) || hasManifest(path.join(root, e.name)))) {
    const inner = path.join(root, 'resources');
    if (fs.existsSync(inner)) root = found.root = inner;
  }
  const boundary = realpath(root) || root;
  // A fresh download often ends up one folder too deep. FXServer would not load it there,
  // but it is still worth scanning before anyone moves it into place.
  const walk = (dir, rel, loadable, depth) => {
    for (const entry of entries(dir)) {
      const abs = path.join(dir, entry.name);
      const sub = rel ? rel + '/' + entry.name : entry.name;
      const what = kind(entry, abs, boundary);
      if (what === 'outside') found.links++;
      if (what !== 'dir' || entry.name.startsWith('.')) continue;
      // the scanner's own test examples are not part of anybody's server
      if (!hasManifest(abs) && realpath(abs) === realpath(OWN_DIR)) continue;
      if (hasManifest(abs)) found.resources.push({ name: entry.name, dir: abs, rel: sub, loadable });
      else if (/^\[.*\]$/.test(entry.name)) {
        found.categories.push(entry.name);
        walk(abs, sub, loadable, depth);
      } else if (depth < 2 && entry.name !== 'node_modules') walk(abs, sub, false, depth + 1);
    }
  };
  walk(root, '', true, 0);
  return found;
}

function isOwn(resource) {
  return realpath(resource.dir) === realpath(OWN_DIR);
}

function readBytes(abs, bytes) {
  let fd;
  try {
    fd = fs.openSync(abs, 'r');
    const buf = Buffer.alloc(bytes);
    return { data: buf.subarray(0, fs.readSync(fd, buf, 0, bytes, 0)) };
  } catch (err) {
    return { skipped: DENIED.has(err.code) ? 'denied' : 'error' };
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function readFile(abs) {
  try {
    return { data: fs.readFileSync(abs) };
  } catch (err) {
    return { skipped: DENIED.has(err.code) ? 'denied' : 'error' };
  }
}

// Only the manifest: enough for the checks that look at how resources depend on each other.
function readManifest(resource) {
  const files = [];
  for (const name of engine.MANIFESTS) {
    const abs = path.join(resource.dir, name);
    if (fs.existsSync(abs)) files.push(Object.assign({ path: name }, readFile(abs)));
  }
  return files;
}

// Reads one resource a file at a time. Every yield is a place where the caller may stop and
// carry on later, which is how a scan inside a running server avoids freezing it.
// budget: { limits, left } where `left` is how many more files this scan may read.
function* readSteps(resource, boundary, budget) {
  const limits = budget.limits;
  const out = { name: resource.name, path: resource.rel, loadable: resource.loadable, files: [], links: 0, truncated: false };
  const own = isOwn(resource);
  const seen = new Set();
  const walk = function* (dir, rel, depth) {
    const real = realpath(dir) || path.resolve(dir);
    if (seen.has(real)) return;
    seen.add(real);
    const listing = list(dir);
    // a folder that cannot be listed counts as something unread, never as an empty folder
    if (listing.refused) out.files.push({ path: rel || '.', size: 0, skipped: listing.refused });
    for (const entry of listing.items) {
      const abs = path.join(dir, entry.name);
      const sub = rel ? rel + '/' + entry.name : entry.name;
      const what = kind(entry, abs, boundary);
      if (what === 'outside') out.links++;
      else if (what === 'dir') {
        if (SKIP_DIRS.has(entry.name) || (own && sub === 'tests/fixtures')) continue;
        if (depth >= limits.maxDepth) out.truncated = true;
        else yield* walk(abs, sub, depth + 1);
      } else if (what === 'file') {
        const want = engine.wants(sub);
        const file = { path: sub, size: 0 };
        if (want !== 'name') {
          if (budget.left <= 0) {
            out.truncated = true;
            continue;
          }
          budget.left--;
          try {
            file.size = fs.statSync(abs).size;
          } catch (err) {
            file.skipped = DENIED.has(err.code) ? 'denied' : 'error';
          }
          if (file.skipped) {
            // nothing more to do
          } else if (want === 'head') Object.assign(file, readBytes(abs, engine.HEAD_BYTES));
          else if (file.size > limits.maxFileBytes) file.skipped = 'large';
          else Object.assign(file, readFile(abs));
        }
        out.files.push(file);
        yield;
      }
    }
  };
  yield* walk(resource.dir, '', 1);
  return out;
}

function readResource(resource, boundary, budget) {
  const steps = readSteps(resource, boundary, budget);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

// server.cfg and the .cfg files it runs with "exec". Nothing outside the server folder is followed.
function readConfigs(start) {
  const base = path.dirname(start);
  const out = [];
  const queue = [start];
  const seen = new Set();
  while (queue.length && out.length < 12) {
    const abs = queue.shift();
    const real = realpath(abs);
    if (!real || seen.has(real) || !inside(base, real)) continue;
    seen.add(real);
    const read = readFile(abs);
    if (!read.data || read.data.length > 2 * 1024 * 1024) continue;
    out.push({ path: path.relative(base, abs).replace(/\\/g, '/'), data: read.data });
    const exec = /^[ \t]*exec[ \t]+"?([^\s"#]+\.cfg)"?/gm;
    const text = read.data.toString('utf8');
    let m;
    while ((m = exec.exec(text))) if (!m[1].startsWith('@')) queue.push(path.resolve(base, m[1]));
  }
  return out;
}

function findConfig(root) {
  const guess = path.join(path.dirname(root), 'server.cfg');
  return fs.existsSync(guess) ? guess : null;
}

// 'read', 'missing' or 'denied': a file the scanner is not allowed to see is not a missing file.
// A refusal is remembered, so a server that forbids it is asked once and not on every scan.
const refused = new Set();
function configState(file) {
  if (refused.has(file)) return 'denied';
  try {
    fs.accessSync(file, fs.constants.R_OK);
    return 'read';
  } catch (err) {
    if (!DENIED.has(err.code)) return 'missing';
    refused.add(file);
    return 'denied';
  }
}

// Written whole or not at all: an interrupted scan never leaves half a report behind.
const pending = new Set();
function writeAtomic(file, text) {
  const temp = file + '.' + process.pid + '.tmp';
  pending.add(temp);
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, file);
  pending.delete(temp);
}
function discardPending() {
  for (const temp of pending) {
    try {
      fs.unlinkSync(temp);
    } catch (err) {
      // already gone
    }
  }
}

function reportAssets() {
  const read = (name) => fs.readFileSync(path.join(OWN_DIR, 'report', name), 'utf8');
  return { css: read('style.css'), js: read('client.js') };
}

module.exports = {
  OWN_DIR, reportAssets, locate, isOwn, realpath, readManifest, readResource, readSteps, readConfigs, findConfig, configState, writeAtomic, discardPending,
};
