// Detectors find things a single pattern cannot express and describe each one with plain facts.
// They never decide how serious something is: the rule that names a detector does, in its own file.
const { matches, uses, inspect, esc } = require('./analysis');
const { closing, splitArgs } = require('./blocks');
const { loops } = require('./loops');
const decode = require('./decode');
const secrets = require('./secrets');
const hosts = require('./hosts');
const manifests = require('./manifest');

const D = {};

function handlerAt(file, at) {
  return file.handlers.find((h) => at > h.bodyStart && at < h.bodyEnd) || null;
}

function paramNames(text) {
  const m = /function\s*\w*\s*\(([^)]*)\)|\(([^)]*)\)\s*=>|([A-Za-z_$][\w$]*)\s*=>/.exec(text);
  return m ? (m[1] || m[2] || m[3] || '').split(',').map((p) => p.trim()).filter(Boolean) : [];
}

// --- code built and run at runtime ---------------------------------------------------------

const EXEC = {
  lua: /(?<![.:\w])(?:load|loadstring)\s*\(|(?<!\w)_(?:G|ENV)\s*\.\s*(?:load|loadstring)\b/g,
  js: /(?<![.\w$])eval\s*\(|\bnew\s+Function\s*\(|\bvm\s*\.\s*(?:runIn\w+|compileFunction)\s*\(|\bnew\s+vm\s*\.\s*Script\s*\(/g,
};
const HTTP_CALL = {
  lua: /\bPerformHttpRequest\w*\s*\(/g,
  js: /(?<![.\w$])fetch\s*\(|\bhttps?\s*\.\s*(?:get|request)\s*\(/g,
};

D.exec = (file) => {
  if (!EXEC[file.lang]) return [];
  const calls = matches(HTTP_CALL[file.lang], file.bare).map((m) => {
    const open = file.bare.indexOf('(', m.index);
    const close = closing(file.bare, open);
    return { open, close, params: close > 0 ? paramNames(file.bare.slice(open, close)) : [] };
  });
  const hits = [];
  for (const m of matches(EXEC[file.lang], file.bare)) {
    if (/function\s+$/.test(file.bare.slice(Math.max(0, m.index - 12), m.index))) continue;
    const open = file.bare.indexOf('(', m.index);
    const close = open >= 0 && open - m.index < 40 ? closing(file.bare, open) : -1;
    const args = close > 0 ? file.bare.slice(open + 1, close) : '';
    const facts = {
      // a plain literal or one of the resource's own files is how module loaders work
      harmless: /^\s*(['"`])\s*\1\s*(?:,|$)/.test(args) || /^\s*LoadResourceFile\s*\(/.test(args),
    };
    const vars = {};
    const handler = handlerAt(file, m.index);
    // on the client, event values come from the server, not from other players
    if (handler && file.side !== 'client' && handler.client.some((p) => uses(args, p))) {
      facts.fromPlayer = true;
      vars.event = handler.event;
    }
    const call = calls.find((c) => c.close > 0 && m.index > c.open && m.index < c.close);
    if (call) {
      facts.inHttpCall = true;
      facts.fromHttp = call.params.some((p) => uses(args, p));
    }
    hits.push({ at: m.index, facts, vars });
  }
  return hits;
};

// --- text written so it cannot be read -----------------------------------------------------

const NUMBER = '(?:0x[0-9a-fA-F]+|\\d{1,3})';
const CHAR_CALL = new RegExp('\\b(?:string\\s*\\.\\s*char|String\\s*\\.\\s*fromCharCode)\\s*\\(\\s*(' + NUMBER + '(?:\\s*,\\s*' + NUMBER + '){4,})\\s*\\)', 'g');
const NUMBER_LIST = new RegExp('[{\\[]\\s*(' + NUMBER + '(?:\\s*,\\s*' + NUMBER + '){7,})\\s*,?\\s*[}\\]]', 'g');
const REVERSED_AFTER = /^['"`]\s*\)?\s*(?::\s*reverse\s*\(|\.\s*split\s*\(\s*['"`]{2}\s*\)\s*\.\s*reverse\s*\()/;

D.hiddenText = (file) => {
  const hits = [];
  const add = (at, text, how, evenIfPlain) => {
    const kind = decode.classify(text);
    if (kind === 'text' && !evenIfPlain) return;
    hits.push({ at, decoded: text, facts: { kind, how } });
  };
  for (const s of file.strings) {
    const escaped = decode.escapes(s.raw);
    if (escaped.count >= 6 && escaped.share >= 0.6) {
      add(s.start, escaped.text, 'escapes', escaped.text.length >= 12);
      continue;
    }
    const plain = decode.base64(s.raw) || decode.hex(s.raw);
    if (plain) add(s.start, plain, 'encoded', false);
    if (s.raw.length >= 10 && REVERSED_AFTER.test(file.code.slice(s.end, s.end + 60))) {
      add(s.start, s.raw.split('').reverse().join(''), 'reversed', false);
    }
  }
  for (const m of matches(CHAR_CALL, file.bare).concat(matches(NUMBER_LIST, file.bare))) {
    const text = decode.numbers(m[1].split(','));
    if (text) add(m.index, text, 'numbers', false);
  }
  return hits;
};

// --- writing where a resource has no business writing --------------------------------------

// paths, not names: 'txAdmin:events:...' is an event, not a file
const SERVER_FILES = /server\.cfg|txData|txAdmin[\\/]|admins\.json/i;
const OTHER_CODE = /fxmanifest\.lua|__resource\.lua|[\\/]resources[\\/]|\.\.[\\/]/i;
const WRITE = {
  lua: /\bio\s*\.\s*open\s*\(/g,
  js: /\bfs\w*\s*\.\s*(?:promises\s*\.\s*)?(?:writeFile|appendFile|createWriteStream|copyFile|rename|cp|rm|unlink)\w*\s*\(/g,
};
const SAVE = /\bSaveResourceFile\s*\(/g;
const NEAR_LINES = 15;

D.foreignWrite = (file, ctx) => {
  if (!WRITE[file.lang]) return [];
  const hits = [];
  const own = ctx.resource.name.toLowerCase();
  const walksResources = /\bGetResourceByFindIndex\s*\(|\bGetNumResources\s*\(/.test(file.bare);

  for (const m of matches(SAVE, file.bare)) {
    if (/function\s+$/.test(file.bare.slice(Math.max(0, m.index - 12), m.index))) continue;
    const open = m.index + m[0].length - 1;
    const close = closing(file.bare, open);
    const args = close > 0 ? splitArgs(file.bare, open, close) : [];
    if (!args.length) continue;
    const target = file.code.slice(args[0][0], args[0][1]).trim();
    const name = args[1] ? file.code.slice(args[1][0], args[1][1]) : '';
    const literal = /^(['"])(.*)\1$/.exec(target);
    const writesCode = /\.(?:lua|js)['"]|fxmanifest/i.test(name);
    if (literal && literal[2].toLowerCase() !== own) hits.push({ at: m.index, facts: { near: true, sure: writesCode }, vars: { target: literal[2] } });
    else if (!literal && walksResources) hits.push({ at: m.index, facts: { near: true, sure: writesCode }, vars: { target } });
  }

  const writes = matches(WRITE[file.lang], file.bare).filter((m) => {
    if (file.lang !== 'lua') return true;
    const close = closing(file.bare, m.index + m[0].length - 1);
    const mode = close > 0 ? /,\s*(['"])([^'"]*)\1\s*$/.exec(file.code.slice(m.index, close)) : null;
    return mode && /[wa+]/.test(mode[2]);
  });
  if (!writes.length) return hits;
  const written = writes.map((w) => {
    const open = w.index + w[0].length - 1;
    const close = closing(file.bare, open);
    return close > 0 ? file.bare.slice(open, close) : '';
  });
  const seen = new Set();
  for (const s of file.strings) {
    const serverFiles = SERVER_FILES.test(s.raw);
    if (!serverFiles && !OTHER_CODE.test(s.raw)) continue;
    // loading a neighbouring file of the resource is not writing to it
    if (/(?:\brequire\s*\(\s*|\bimport\s*\(\s*|\bfrom\s+|\bimport\s+)$/.test(file.bare.slice(Math.max(0, s.start - 20), s.start))) continue;
    const line = file.lineAt(s.start);
    let best = writes[0];
    for (const w of writes) if (Math.abs(file.lineAt(w.index) - line) < Math.abs(file.lineAt(best.index) - line)) best = w;
    const near = Math.abs(file.lineAt(best.index) - line) <= NEAR_LINES;
    if (!near && !serverFiles && !/fxmanifest|__resource|resources[\\/]/i.test(s.raw)) continue;
    if (!near) {
      // Far from any write, a path kept in a variable only matters if that variable is written to:
      // reading server.cfg in one function and saving a log in another is not this.
      const kept = /^\s*(?:local\s+|const\s+|let\s+|var\s+)?([A-Za-z_$][\w$]*)\s*=(?!=)/.exec(file.bare.slice(file.bare.lastIndexOf('\n', s.start) + 1, s.start));
      if (kept && !written.some((args) => new RegExp('(?<![\\w$.])' + esc(kept[1]) + '(?![\\w$])').test(args))) continue;
    }
    const at = near ? best.index : s.start;
    if (seen.has(at)) continue;
    seen.add(at);
    hits.push({ at, facts: { serverFiles, near }, vars: { target: s.raw.slice(0, 80) } });
  }
  return hits;
};

// --- a manifest that loads something odd ---------------------------------------------------

const SCRIPT_NAME = /\.(?:lua|js|cjs|mjs|dll)$/i;
const DOUBLE_EXT = /\.(?:png|jpe?g|gif|webp|ico|svg|ttf|otf|woff2?|ogg|mp3|wav|txt|json|css|html?|md|dat|bin|log|cfg|xml|ya?ml)\.(?:lua|js)$/i;
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\u00a0]/;

function oddity(rel, explicit) {
  const base = rel.split('/').pop();
  if (/(^|\/)\.\.(\/|$)/.test(rel)) return 'outside';
  if (/(^|\/)node_modules\//.test(rel)) return 'node_modules';
  if (INVISIBLE.test(rel)) return 'invisible';
  if (/(^|\/)\.[^./]/.test(rel)) return 'hidden';
  if (DOUBLE_EXT.test(base)) return 'extension';
  if (explicit && !SCRIPT_NAME.test(base)) return 'extension';
  return null;
}

D.manifestEntries = (resource) => {
  const manifest = resource.manifest;
  if (!manifest) return [];
  const hits = [];
  const seen = new Set();
  for (const entry of manifest.entries) {
    if (!manifests.SCRIPT_KEYS[entry.key] || entry.value.startsWith('@')) continue;
    const wanted = manifests.normalize(entry.value);
    const glob = manifests.isGlob(wanted);
    const targets = glob ? resource.paths.filter((p) => manifests.globToRegex(wanted).test(p)) : [wanted];
    for (const rel of targets) {
      const why = oddity(rel, !glob);
      if (!why || seen.has(rel)) continue;
      seen.add(rel);
      hits.push({ file: manifest.file, line: entry.line, snippet: manifest.lineText(entry.line), facts: { why }, vars: { file: rel } });
    }
  }
  return hits;
};

D.oldManifest = (resource) => {
  if (!resource.manifest || !resource.manifest.old) return [];
  return [{ file: resource.manifest.file, line: 1, snippet: resource.manifest.lineText(1), facts: {} }];
};

// --- a file that is not what its name says -------------------------------------------------

const MAGIC = [
  [0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff], [0x47, 0x49, 0x46, 0x38], [0x52, 0x49, 0x46, 0x46],
  [0x00, 0x00, 0x01, 0x00], [0x00, 0x00, 0x02, 0x00], [0x42, 0x4d], [0x00, 0x01, 0x00, 0x00],
  [0x74, 0x72, 0x75, 0x65], [0x4f, 0x54, 0x54, 0x4f], [0x74, 0x74, 0x63, 0x66], [0x77, 0x4f, 0x46],
  [0x4f, 0x67, 0x67, 0x53], [0x49, 0x44, 0x33], [0xff, 0xfb], [0xff, 0xf3], [0xff, 0xf2], [0x1a, 0x45, 0xdf, 0xa3],
];
const LOOKS_LIKE_CODE = /\bfunction\b|\blocal\s+\w|=>|\brequire\s*\(|PerformHttpRequest|RegisterNetEvent|\b(?:var|const|let)\s+\w|\breturn\b/;
const LOADED_FILE = /(?<![.:\w])(?:load|loadstring)\s*\(\s*LoadResourceFile\s*\(/g;

function genuine(head) {
  if (Buffer.from(head.subarray(4, 8)).toString('latin1') === 'ftyp') return true;
  return MAGIC.some((sig) => sig.every((byte, i) => head[i] === byte));
}

D.disguised = (resource) => {
  const hits = [];
  const loaded = new Set();
  for (const file of resource.scripts) {
    if (file.lang !== 'lua') continue;
    for (const m of matches(LOADED_FILE, file.bare)) {
      const end = file.code.indexOf(')', m.index + m[0].length);
      const name = /['"]([^'"]+)['"]\s*$/.exec(file.code.slice(m.index, end));
      if (!name || /\.lua$/i.test(name[1])) continue;
      loaded.add(name[1].toLowerCase());
      hits.push({ file, at: m.index, facts: {}, vars: { file: name[1] } });
    }
  }
  for (const media of resource.media) {
    if (!media.head.length || genuine(media.head)) continue;
    const text = Buffer.from(media.head).toString('latin1');
    if (decode.printable(text) < 0.95 || !LOOKS_LIKE_CODE.test(text)) continue;
    hits.push({
      file: media.path,
      line: 1,
      snippet: text.split(/\r?\n/)[0],
      facts: { loaded: loaded.has(media.path.toLowerCase()) },
      vars: { file: media.path },
    });
  }
  return hits;
};

// --- code nobody can read ------------------------------------------------------------------

const OBFUSCATOR = /\b_0x[0-9a-f]{4,}\b|\b(?:luraph|ironbrew|moonsec|psu obfuscator)\b/i;

D.longLine = (file) => {
  const lua = file.lang === 'lua';
  const obfuscator = OBFUSCATOR.test(file.code);
  // a JavaScript bundle is one long line by design; Lua has no reason to be
  if (!lua && file.minified && !obfuscator) return [];
  const limit = lua ? 600 : 1500;
  const hits = [];
  for (let line = 1; line <= file.lines && hits.length < 3; line++) {
    const start = file.lineStart(line);
    const end = line < file.lines ? file.lineStart(line + 1) : file.text.length;
    if (end - start <= limit) continue;
    if (file.bare.slice(start, end).replace(/\s+/g, '').length > limit) hits.push({ line, facts: { obfuscator } });
  }
  return hits;
};

// --- events and callbacks that hand things out ---------------------------------------------

const EXPOSURE = ['open', 'weak', 'direct'];

D.clientGrant = (file) => {
  const hits = [];
  for (const handler of file.handlers) {
    const info = inspect(file, handler);
    const gated = info.guards.permission || info.guards.cost;
    const guarded = Object.values(info.guards).some(Boolean);
    let worst = null;
    for (const sink of info.sinks) {
      let exposure = null;
      if (sink.unchecked.length) exposure = 'direct';
      else if (sink.weak.length) exposure = 'weak';
      // nothing from the client reaches the call, but nothing stops it being called a thousand times
      else if (!sink.client.length && !info.branches && !guarded) exposure = 'open';
      if (!exposure) continue;
      const valuable = sink.kind === 'money' || sink.kind === 'permission';
      const rank = EXPOSURE.indexOf(exposure) * 2 + (valuable ? 1 : 0);
      if (!worst || rank > worst.rank) worst = { rank, sink, exposure, valuable };
    }
    if (!worst) continue;
    hits.push({
      at: worst.sink.at,
      facts: { exposure: worst.exposure, valuable: worst.valuable, gated: Boolean(gated), branches: info.branches, inferred: Boolean(handler.inferred) },
      vars: { event: handler.event, call: worst.sink.call },
    });
  }
  return hits;
};

// --- SQL glued together from pieces --------------------------------------------------------

const STATEMENT = /^\s*(?:SELECT\b[\s\S]*\bFROM\b|INSERT\s+(?:IGNORE\s+)?INTO\b|UPDATE\s+[`\w.]+\s+SET\b|DELETE\s+FROM\b|REPLACE\s+INTO\b)/i;
const CLAUSE = /\b(?:WHERE|AND|OR|SET|VALUES|LIKE|IN)\b[^;]*$/i;
const TABLE_SLOT = /\b(?:FROM|INTO|UPDATE|JOIN|TABLE)\s+[`"]?\s*$/i;
const VALUE_SLOT = /(?:=|<|>|\bLIKE|\(|,|')\s*['"%]*\s*$/i;
const CONSTANT = /^(?:Config|Cfg|Settings|Shared|Const\w*|Tables?|[A-Z][A-Z0-9_]*)\b/;
const NUMERIC = /^(?:tonumber|math\.\w+|Number|parseInt|parseFloat|os\.time|#)/;

D.sql = (file) => {
  const lua = file.lang === 'lua';
  const hits = [];
  const add = (s, expr) => {
    const handler = handlerAt(file, s.start);
    const fromPlayer = Boolean(handler && [...inspect(file, handler).origin.keys()].some((name) => uses(expr, name)));
    hits.push({ at: s.start, facts: { fromPlayer, valueSlot: VALUE_SLOT.test(s.raw) || expr === '%s' } });
  };
  for (const s of file.strings) {
    const statement = STATEMENT.test(s.raw);
    if (!statement && !(CLAUSE.test(s.raw) && VALUE_SLOT.test(s.raw))) continue;
    // a piece of markup such as '<div class="where">' is not a piece of a query
    if (!statement && /<\/?[a-z][\w-]*[\s>/]/i.test(s.raw)) continue;

    if (s.quote === '`' && !lua) {
      const slot = /\$\{([^}]+)\}/g;
      let m;
      while ((m = slot.exec(s.raw))) {
        const before = s.raw.slice(0, m.index);
        if (TABLE_SLOT.test(before) || CONSTANT.test(m[1].trim()) || NUMERIC.test(m[1].trim())) continue;
        add({ start: s.start, raw: before }, m[1]);
        break;
      }
      continue;
    }
    const after = file.bare.slice(s.end + 1, s.end + 200);
    const joined = (lua ? /^\s*\.\.\s*([^\n,;)]+)/ : /^\s*\+\s*([^\n,;)]+)/).exec(after);
    if (joined) {
      const expr = joined[1].trim();
      if (!TABLE_SLOT.test(s.raw) && !CONSTANT.test(expr) && !NUMERIC.test(expr) && !/^['"`]/.test(expr)) add(s, expr);
      continue;
    }
    const formatted = /%s/.test(s.raw) && (/^\s*\)?\s*:\s*format\s*\(/.test(after) || /\b(?:string\s*\.\s*)?format\s*\(\s*$/.test(file.bare.slice(Math.max(0, s.start - 40), s.start - 1)));
    if (statement && formatted && !/\b(?:FROM|INTO|UPDATE|JOIN|TABLE)\s+[`"]?%s/i.test(s.raw)) add(s, '%s');
  }
  return hits;
};

// --- private data ---------------------------------------------------------------------------

D.secrets = (file) => {
  const hits = [];
  const taken = [];
  for (const shape of secrets.SHAPES) {
    for (const m of matches(shape.re, file.code)) {
      taken.push([m.index, m.index + m[0].length]);
      hits.push({ at: m.index, facts: { kind: shape.kind } });
    }
  }
  for (const m of matches(secrets.KEYED, file.code)) {
    const at = m.index + m[0].length - m[4].length - 1;
    if (!secrets.looksSecret(m[4]) || taken.some(([from, to]) => at >= from && at < to)) continue;
    hits.push({ at, facts: { kind: 'keyed' } });
  }
  return hits;
};

// --- loops ----------------------------------------------------------------------------------

const PAUSES = /\b\w*(?:wait|sleep|yield|await|delay|pause)\w*\s*[(]|\bawait\b|\byield\b/i;
const LEAVES = /\b(?:break|return|error|goto|throw)\b|os\s*\.\s*exit|process\s*\.\s*exit/;
// states that only change as the game runs: asking again in a tight loop never gets a new answer
const WAITS_ON_GAME = /\b(?:Has\w+Loaded|Is\w+(?:Loaded|Ready|Active)|Does\w+Exist|NetworkIs\w+|IsScreenFad\w+|HasCollisionLoadedAroundEntity|GetIsLoadingScreenActive)\s*\(/;
const WAIT = /\b(?:Citizen\s*\.\s*)?Wait\s*\(([^)]*)\)/g;
const EVERY_FRAME_MS = 5;
const NEEDS_FRAME = new RegExp(
  '\\b(?:\\w*draw\\w*|\\w*ThisFrame\\w*|Is(?:Disabled)?Control\\w*|(?:Get|Set)(?:Disabled)?ControlNormal|DisableControlAction|DisableAllControlActions|EnableControlAction' +
    '|SetTextEntry|BeginTextCommand\\w*|EndTextCommand\\w*|DisplayHelpText\\w*|\\w*HelpNotification\\w*|\\w*HelpText\\w*|HideHud\\w*|ShowHud\\w*|DisablePlayerFiring' +
    '|SetMouseCursor\\w*|\\w*Scaleform\\w*|\\w*Marker\\w*|\\w*3[dD]\\w*|SetCam\\w+|GetGameplayCam\\w+|SetGameplayCam\\w+|SetEntityCoordsNoOffset|SetEntityVelocity' +
    '|SetEntityRotation|SetEntityHeading|\\w*DensityMultiplier\\w*|NetworkOverrideClockTime|SetWeather\\w+|InvalidateIdleCam\\w*|BlockWeaponWheel\\w*' +
    '|ResetPlayerStamina|RestorePlayerStamina|SetPedCanRagdoll|SetPlayerInvincible|SetEntityInvincible|SetFollow\\w+|\\w*TextUI\\w*)\\s*\\(',
  'i'
);

D.loops = (file) => {
  return loops(file).map((loop) => {
    const body = file.bare.slice(loop.start, loop.end);
    let everyFrame;
    if (file.lang === 'lua') {
      const waits = matches(WAIT, body).map((m) => m[1].trim());
      everyFrame = waits.length > 0 && waits.every((w) => w === '' || (/^\d+$/.test(w) && Number(w) <= EVERY_FRAME_MS));
    } else {
      everyFrame = Boolean(loop.tick) && !/\bawait\b/.test(body);
    }
    return {
      at: loop.at,
      facts: {
        forever: loop.forever,
        tick: Boolean(loop.tick),
        pauses: PAUSES.test(body),
        leaves: LEAVES.test(body),
        waitsOnGame: WAITS_ON_GAME.test(loop.condition),
        // a loop that polls a game state with Wait(0) is waiting for something, not spinning
        polls: /\(/.test(loop.condition),
        everyFrame,
        needsFrame: NEEDS_FRAME.test(body),
      },
    };
  });
};

// --- commands anyone can run -----------------------------------------------------------------

const COMMAND = /\bRegisterCommand\s*\(/g;
const POWERFUL = /\bExecuteCommand\s*\(|\b(?:Start|Stop)Resource\s*\(|(?<![.:\w])(?:load|loadstring)\s*\(|\b(?:add|give|set)\w{0,14}(?:money|cash|bank|item|weapon|group|permission|job)\w*\s*\(/i;
const CHECKS_CALLER = /IsPlayerAceAllowed|IsPrincipalAceAllowed|\.group\b|\.job\b|perm|owner|admin|staff|moderator|whitelist|\b(?:lvl|level|rank|role|group)\w*\s*\(|\b(?:source|src)\s*(?:==|~=|===|!==)\s*0\b/i;

D.commands = (file) => {
  const hits = [];
  for (const m of matches(COMMAND, file.bare)) {
    const open = m.index + m[0].length - 1;
    const close = closing(file.bare, open);
    if (close < 0) continue;
    const args = splitArgs(file.bare, open, close);
    if (args.length < 2) continue;
    const restricted = args[2] ? file.bare.slice(args[2][0], args[2][1]).trim() : 'false';
    if (restricted !== 'false') continue;
    const body = file.code.slice(args[1][0], args[1][1]);
    const first = file.code.slice(args[0][0], args[0][1]).trim();
    const name = /^(['"`])([^'"`]*)\1/.exec(first);
    hits.push({
      at: m.index,
      facts: { powerful: POWERFUL.test(body), checksCaller: CHECKS_CALLER.test(body) },
      vars: { name: name ? name[2] : first.slice(0, 40) },
    });
  }
  return hits;
};

// --- data sent out of the server -------------------------------------------------------------

D.httpPost = (file, ctx) => {
  const hits = [];
  const literalOf = (expr) => {
    const direct = /^\s*(['"`])(https?:\/\/[^'"`]*)\1/.exec(expr);
    if (direct) return direct[2];
    const name = /^\s*([A-Za-z_$][\w$.]*)\s*$/.exec(expr);
    if (!name) return null;
    const assigned = new RegExp('(?<![\\w$.])' + esc(name[1]) + '\\s*=\\s*([\'"`])(https?://[^\'"`]*)\\1').exec(file.code);
    return assigned ? assigned[2] : null;
  };
  for (const m of matches(HTTP_CALL[file.lang] || /$^/g, file.bare)) {
    const open = file.bare.indexOf('(', m.index);
    const close = closing(file.bare, open);
    if (close < 0) continue;
    const args = splitArgs(file.bare, open, close).map(([from, to]) => file.code.slice(from, to));
    const call = file.code.slice(open, close);
    const post = file.lang === 'lua'
      ? /^\s*(['"])(?:POST|PUT|PATCH)\1\s*$/i.test(args[2] || '')
      : /\bmethod\s*:\s*(['"`])(?:POST|PUT|PATCH)\1/i.test(call);
    if (!post) continue;
    const url = literalOf(args[0] || '');
    const host = url ? hosts.hostOf(url) : null;
    // an address put together at runtime (the NUI callback of the resource itself, for one) says nothing here
    if (!host || /[${}]/.test(host)) continue;
    hits.push({
      at: m.index,
      facts: { unknownHost: !hosts.isKnown(host, ctx.options.knownHosts), address: hosts.isAddress(host) },
      vars: { host },
    });
  }
  return hits;
};

// --- whole-server checks ---------------------------------------------------------------------

// Resources that ship inside FXServer itself and are never in the resources folder.
const BUILT_IN = ['chat', 'monitor', 'webpack', 'yarn', 'sessionmanager', 'sessionmanager-rdr3'];

function knownNames(server) {
  const known = new Set(BUILT_IN);
  for (const resource of server.resources) {
    known.add(resource.name.toLowerCase());
    for (const alias of resource.provides) known.add(alias.toLowerCase());
  }
  return known;
}

D.dependencies = (server) => {
  if (server.single) return [];
  const known = knownNames(server);
  const hits = [];
  for (const resource of server.resources) {
    const seen = new Set();
    for (const dep of resource.dependencies) {
      // '/server:4500', '/onesync' and the like are requirements on the server, not resources
      if (dep.name.startsWith('/') || known.has(dep.name.toLowerCase()) || seen.has(dep.name)) continue;
      seen.add(dep.name);
      hits.push({ resource: resource.name, file: resource.manifestFile, line: dep.line, snippet: dep.snippet, facts: {}, vars: { name: dep.name } });
    }
  }
  return hits;
};

D.duplicates = (server) => {
  const byName = new Map();
  for (const resource of server.resources) {
    const key = resource.name.toLowerCase();
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(resource);
  }
  const hits = [];
  for (const copies of byName.values()) {
    if (copies.length < 2) continue;
    const paths = copies.map((r) => r.path).join(', ');
    // one warning per name; every copy shares it
    hits.push({ resource: copies[0].name, file: copies[0].manifestFile || '', line: 0, snippet: paths, facts: {}, vars: { name: copies[0].name, paths } });
  }
  return hits;
};

const ENSURE = /^[ \t]*(?:ensure|start)[ \t]+"?([^\s"#]+)"?/gm;

D.ensures = (server) => {
  if (server.single) return [];
  const known = knownNames(server);
  const hits = [];
  for (const cfg of server.configs) {
    for (const m of matches(ENSURE, cfg.code)) {
      const name = m[1];
      // "ensure [category]" starts every resource in that folder
      if (/^\[.*\]$/.test(name) ? server.categories.includes(name.toLowerCase()) : known.has(name.toLowerCase())) continue;
      hits.push({ resource: server.configName, file: cfg, at: m.index, facts: {}, vars: { name } });
    }
  }
  return hits;
};

module.exports = D;
