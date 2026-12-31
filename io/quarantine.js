// Taking a resource out of the server and bringing it back. Only the console does this, and
// only after the person has typed the resource's name.
// Nothing is ever deleted here. Quarantine moves the folder as it is; restoring copies it
// back and leaves the quarantined copy where it was, as a backup.
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const engine = require('../engine');
const disk = require('./disk');

const RECORD = 'quarantine.json';
const FILES = 'resource';
const CHUNK = 1024 * 1024;

function folder(root, config) {
  return config && config.quarantineDir ? path.resolve(config.quarantineDir) : path.join(path.dirname(root), 'vantix-quarantine');
}

function inside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function hashFile(file) {
  const sum = crypto.createHash('sha256');
  const buf = Buffer.alloc(CHUNK);
  const fd = fs.openSync(file, 'r');
  try {
    let read;
    while ((read = fs.readSync(fd, buf, 0, CHUNK, null)) > 0) sum.update(buf.subarray(0, read));
  } finally {
    fs.closeSync(fd);
  }
  return sum.digest('hex');
}

// Every file of a folder with its hash, and one hash for the whole. Links are recorded as
// links and never followed.
function fingerprint(dir) {
  const files = {};
  let bytes = 0;
  const walk = (abs, rel) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const full = path.join(abs, entry.name);
      const sub = rel ? rel + '/' + entry.name : entry.name;
      if (entry.isSymbolicLink()) files[sub] = 'link:' + fs.readlinkSync(full);
      else if (entry.isDirectory()) walk(full, sub);
      else if (entry.isFile()) {
        files[sub] = hashFile(full);
        bytes += fs.statSync(full).size;
      }
    }
  };
  walk(dir, '');
  const sum = crypto.createHash('sha256');
  for (const name of Object.keys(files).sort()) sum.update(name + '\0' + files[name] + '\n');
  return { hash: sum.digest('hex'), count: Object.keys(files).length, bytes, files };
}

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(source), target);
    else if (entry.isDirectory()) copyTree(source, target);
    else if (entry.isFile()) fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
  }
}

function readRecord(dir) {
  try {
    const record = JSON.parse(fs.readFileSync(path.join(dir, RECORD), 'utf8'));
    return record && typeof record.name === 'string' && typeof record.hash === 'string' ? record : null;
  } catch (err) {
    return null;
  }
}

function list(quarantine) {
  let entries;
  try {
    entries = fs.readdirSync(quarantine, { withFileTypes: true });
  } catch (err) {
    return [];
  }
  return entries.filter((e) => e.isDirectory()).map((e) => readRecord(path.join(quarantine, e.name))).filter(Boolean);
}

// Everything that can be decided before asking the person to confirm.
// found: what disk.locate returned for the resources folder.
function prepare(found, name, config) {
  const resource = found.resources.find((r) => r.name.toLowerCase() === String(name).toLowerCase());
  if (!resource) return { error: 'cli.unknownResource', vars: { name } };
  if (disk.isOwn(resource)) return { error: 'quarantine.self' };
  if (fs.lstatSync(resource.dir).isSymbolicLink()) return { error: 'quarantine.link', vars: { name: resource.name } };
  const quarantine = folder(found.root, config);
  const root = disk.realpath(found.root) || found.root;
  const resolved = disk.realpath(quarantine) || quarantine;
  if (inside(root, resolved)) return { error: 'quarantine.inside', vars: { path: quarantine } };
  const target = path.join(quarantine, resource.name);
  if (fs.existsSync(target)) return { error: 'quarantine.exists', vars: { name: resource.name, path: target } };
  return { resource, quarantine, target };
}

// Where the server listens, taken from its configuration.
function endpoint(configs, config) {
  let address = config && config.endpoint ? String(config.endpoint) : '';
  for (const file of address ? [] : configs) {
    const m = /^[ \t]*endpoint_add_tcp[ \t]+"?([^"\s#]+)"?/m.exec(file.data.toString('utf8'));
    if (m) {
      address = m[1];
      break;
    }
  }
  const parts = /^(.*):(\d+)$/.exec(address || '127.0.0.1:30120');
  const host = !parts || /^(?:0\.0\.0\.0|\[?::\]?|)$/.test(parts[1]) ? '127.0.0.1' : parts[1];
  return { host, port: parts ? Number(parts[2]) : 30120 };
}

// Asks the server on this machine, if one is running, which resources it has started.
// 'off' nobody answered · 'started' · 'stopped' · 'unknown' something answered but did not say
function running(at, name) {
  return new Promise((resolve) => {
    const request = http.get({ host: at.host, port: at.port, path: '/info.json', timeout: 2000 }, (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        if (text.length < 4 * 1024 * 1024) text += chunk;
      });
      response.on('end', () => {
        try {
          const started = JSON.parse(text).resources;
          if (!Array.isArray(started)) return resolve('unknown');
          return resolve(started.some((r) => String(r).toLowerCase() === name.toLowerCase()) ? 'started' : 'stopped');
        } catch (err) {
          return resolve('unknown');
        }
      });
    });
    request.on('timeout', () => request.destroy(new Error('timeout')));
    request.on('error', () => resolve('off'));
  });
}

// The lines of the server configuration that would still try to start the resource.
function orphans(configs, name) {
  const out = [];
  const wanted = name.toLowerCase();
  for (const file of configs) {
    file.data.toString('utf8').split(/\r?\n/).forEach((text, i) => {
      const m = /^[ \t]*(?:ensure|start)[ \t]+"?([^"\s#]+)"?/i.exec(text);
      if (m && m[1].toLowerCase() === wanted) out.push({ file: file.path, line: i + 1, text: text.trim() });
    });
  }
  return out;
}

// prepared: what prepare() returned. The folder is renamed, not copied: if it cannot be
// moved in one step (another drive), nothing happens at all.
function move(prepared, found) {
  const { resource, target } = prepared;
  const print = fingerprint(resource.dir);
  fs.mkdirSync(target, { recursive: true });
  try {
    fs.renameSync(resource.dir, path.join(target, FILES));
  } catch (err) {
    fs.rmdirSync(target);
    if (err.code === 'EXDEV') return { error: 'quarantine.otherDrive', vars: { path: prepared.quarantine } };
    // Windows refuses to move a folder while any program has a file of it open
    if (['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(err.code)) return { error: 'quarantine.busy', vars: { name: resource.name } };
    throw err;
  }
  const record = {
    schema_version: 1,
    scanner: engine.VERSION,
    name: resource.name,
    originalPath: resource.dir,
    relativePath: resource.rel,
    resourcesFolder: found.root,
    movedAt: new Date().toISOString(),
    hash: print.hash,
    count: print.count,
    bytes: print.bytes,
    restored: [],
    files: print.files,
  };
  disk.writeAtomic(path.join(target, RECORD), JSON.stringify(record, null, 2) + '\n');
  return { record, target };
}

// Checks a quarantined resource against its record before anything is copied back.
function inspect(found, name, config) {
  const quarantine = folder(found.root, config);
  const record = list(quarantine).find((r) => r.name.toLowerCase() === String(name).toLowerCase());
  if (!record) return { error: 'restore.none', vars: { name } };
  const source = path.join(quarantine, record.name, FILES);
  const root = disk.realpath(found.root) || found.root;
  // the record is a file anybody could edit: it does not get to choose a folder outside the server
  const destination = path.resolve(String(record.originalPath));
  if (!inside(root, destination) || destination === root) return { error: 'restore.outside', vars: { path: destination, root } };
  if (!fs.existsSync(source)) return { error: 'restore.none', vars: { name } };
  const now = fingerprint(source);
  if (now.hash !== record.hash) {
    const before = record.files || {};
    const names = new Set(Object.keys(before).concat(Object.keys(now.files)));
    let differ = 0;
    for (const file of names) if (before[file] !== now.files[file]) differ++;
    return { error: 'restore.tampered', vars: { n: differ } };
  }
  if (fs.existsSync(destination)) return { error: 'restore.collision', vars: { path: destination } };
  return { record, source, destination, backup: path.join(quarantine, record.name) };
}

function restore(inspected) {
  const { record, source, destination, backup } = inspected;
  copyTree(source, destination);
  if (fingerprint(destination).hash !== record.hash) return { error: 'restore.copy', vars: { path: destination } };
  record.restored = (record.restored || []).concat(new Date().toISOString());
  disk.writeAtomic(path.join(backup, RECORD), JSON.stringify(record, null, 2) + '\n');
  return { destination, backup };
}

module.exports = { folder, fingerprint, list, prepare, endpoint, running, orphans, move, inspect, restore };
