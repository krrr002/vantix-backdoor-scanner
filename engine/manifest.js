// Reads fxmanifest.lua / __resource.lua as text. The manifest is never executed.
const { prepare } = require('./source');
const { closing } = require('./blocks');

const SINGULAR = {
  client_scripts: 'client_script',
  server_scripts: 'server_script',
  shared_scripts: 'shared_script',
  files: 'file',
  dependencies: 'dependency',
  games: 'game',
  data_files: 'data_file',
};
const SCRIPT_KEYS = { client_script: 'client', server_script: 'server', shared_script: 'shared' };

function parse(text, name) {
  const src = prepare(text, 'lua');
  const entries = [];
  const key = /(^|[\s;])([A-Za-z_]\w*)[ \t]*\(?[ \t]*(?=['"{])/g;
  let m;
  while ((m = key.exec(src.bare))) {
    const at = key.lastIndex;
    let end = at;
    if (src.bare[at] === '{') {
      end = closing(src.bare, at);
      if (end < 0) end = src.bare.length;
    } else {
      // one or more adjacent strings: data_file 'TYPE' 'file.meta'
      const adjacent = /(['"])[^\n]*?\1[ \t]*\)?[ \t]*/y;
      adjacent.lastIndex = at;
      while (adjacent.exec(src.bare)) end = adjacent.lastIndex;
    }
    const keyName = SINGULAR[m[2].toLowerCase()] || m[2].toLowerCase();
    for (const s of src.strings) {
      if (s.start >= at && s.end <= end) entries.push({ key: keyName, value: s.raw, line: src.lineAt(s.start) });
    }
    key.lastIndex = Math.max(end, at);
  }
  return {
    file: name,
    old: name === '__resource.lua',
    text,
    entries,
    lineText: (line) => src.lineText(line),
    values: (wanted) => entries.filter((e) => e.key === wanted).map((e) => e.value),
  };
}

function normalize(p) {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/{2,}/g, '/');
}

function isGlob(p) {
  return /[*?]/.test(p);
}

function globToRegex(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') {
        out += '(?:.*/)?';
        i += 2;
      } else {
        out += '.*';
        i++;
      }
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + out + '$', 'i');
}

// rel paths -> Set of 'server' | 'client' | 'shared' | 'nui'
function roles(manifest, paths) {
  const map = new Map();
  if (!manifest) return map;
  const add = (rel, role) => {
    if (!map.has(rel)) map.set(rel, new Set());
    map.get(rel).add(role);
  };
  const lower = new Map(paths.map((p) => [p.toLowerCase(), p]));
  for (const entry of manifest.entries) {
    const role = SCRIPT_KEYS[entry.key] || (['file', 'ui_page', 'loadscreen'].includes(entry.key) ? 'nui' : null);
    if (!role || entry.value.startsWith('@') || /^(?:https?|nui):/i.test(entry.value)) continue;
    const wanted = normalize(entry.value);
    if (isGlob(wanted)) {
      const re = globToRegex(wanted);
      for (const p of paths) if (re.test(p)) add(p, role);
    } else if (lower.has(wanted.toLowerCase())) {
      add(lower.get(wanted.toLowerCase()), role);
    }
  }
  return map;
}

module.exports = { parse, roles, normalize, isGlob, globToRegex, SCRIPT_KEYS };
