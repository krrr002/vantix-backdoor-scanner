// Shared reading of a script: which handlers a player can trigger and what those handlers
// do with the values the player sent.
const { luaEnd, closing } = require('./blocks');

function matches(re, text, from, to) {
  const out = [];
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  r.lastIndex = from || 0;
  const limit = to === undefined ? text.length : to;
  let m;
  while ((m = r.exec(text)) && m.index < limit) {
    out.push(m);
    if (m[0] === '') r.lastIndex++;
  }
  return out;
}

function esc(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const LUA_REGISTER = /\b(?:RegisterNetEvent|RegisterServerEvent)\s*\(\s*(['"])([^'"\n]+)\1/g;
const JS_REGISTER = /\b(?:RegisterNetEvent|onNet)\s*\(\s*(['"`])([^'"`\n]+)\1/g;

function netEvents(resource) {
  const names = new Set();
  for (const file of resource.scripts) {
    for (const m of matches(file.lang === 'lua' ? LUA_REGISTER : JS_REGISTER, file.code)) names.add(m[2]);
  }
  return names;
}

const LUA_HANDLER = /\b(RegisterNetEvent|RegisterServerEvent|AddEventHandler)\s*\(\s*(['"])([^'"\n]+)\2\s*,\s*(?:function\s*\(([^)]*)\)|([A-Za-z_][\w.]*)\s*\))/g;
const LUA_CALLBACK = /\b(?:[\w.]+\.RegisterServerCallback|[\w.]+\.Functions\.CreateCallback|[\w.]*callback\.register|[\w.]+\.addRpcCallback)\s*\(\s*(['"])([^'"\n]+)\1\s*,\s*function\s*\(([^)]*)\)/g;
const JS_HANDLER = /\b(onNet|RegisterNetEvent|on)\s*\(\s*(['"`])([^'"`\n]+)\2\s*,\s*(?:async\s*)?(?:function\s*\w*\s*\(([^)]*)\)|\(([^)]*)\)\s*=>|([A-Za-z_$][\w$]*)\s*=>)\s*\{/g;

// A resource's own helper for things players can call: Register('name', function(src, ...)).
// The first parameter being the player is the giveaway, whatever the framework is.
const LUA_WRAPPER = /(?<![.:\w])([A-Za-z_][\w.:]*)\s*\(\s*(['"])([^'"\n]+)\2\s*,\s*function\s*\(\s*((?:_?source|_?src|playerId|playerSrc)\b[^)]*)\)/g;
const WRAPPER_NAME = /register|callback|rpc|handle|listen|endpoint|action|^on[A-Z_]/i;
const NOT_NETWORK = /^(?:RegisterCommand|AddEventHandler|RegisterNetEvent|RegisterServerEvent|RegisterNUICallback|RegisterKeyMapping|AddStateBagChangeHandler)$/;

function names(list) {
  return (list || '').split(',').map((p) => p.replace(/=.*$/, '').replace(/^\s*\.\.\./, '').trim()).filter((p) => /^[A-Za-z_$][\w$]*$/.test(p));
}

// Handlers a client can reach: net events and framework callbacks.
function handlers(file, resource) {
  const out = [];
  const net = resource.netEvents;
  if (file.lang === 'lua') {
    for (const m of matches(LUA_HANDLER, file.code)) {
      if (m[1] === 'AddEventHandler' && !net.has(m[3])) continue;
      let params = m[4];
      let bodyStart = m.index + m[0].length;
      if (m[5]) {
        const def = new RegExp('\\bfunction\\s+' + esc(m[5]) + '\\s*\\(([^)]*)\\)').exec(file.bare);
        if (!def) continue;
        params = def[1];
        bodyStart = def.index + def[0].length;
      }
      const bodyEnd = luaEnd(file.bare, bodyStart);
      if (bodyEnd < 0) continue;
      const list = names(params);
      out.push({ event: m[3], kind: 'event', at: m.index, params: list, client: list, bodyStart, bodyEnd });
    }
    for (const m of matches(LUA_CALLBACK, file.code)) {
      const bodyStart = m.index + m[0].length;
      const bodyEnd = luaEnd(file.bare, bodyStart);
      if (bodyEnd < 0) continue;
      const list = names(m[3]);
      // ESX and QBCore pass (source, cb, ...); ox_lib passes (source, ...)
      const skip = /callback\.register/.test(m[0]) ? 1 : 2;
      out.push({ event: m[2], kind: 'callback', at: m.index, params: list, client: list.slice(skip), bodyStart, bodyEnd });
    }
    const known = new Set(out.map((h) => h.at));
    for (const m of file.side === 'client' ? [] : matches(LUA_WRAPPER, file.code)) {
      const helper = m[1].split(/[.:]/).pop();
      if (known.has(m.index) || NOT_NETWORK.test(helper) || !WRAPPER_NAME.test(helper)) continue;
      const bodyStart = m.index + m[0].length;
      const bodyEnd = luaEnd(file.bare, bodyStart);
      if (bodyEnd < 0) continue;
      const list = names(m[4]);
      const skip = /^(?:cb|callback|resolve|reply|respond)$/i.test(list[1] || '') ? 2 : 1;
      out.push({ event: m[3], kind: 'callback', inferred: true, at: m.index, params: list, client: list.slice(skip), bodyStart, bodyEnd });
    }
  } else if (file.lang === 'js') {
    for (const m of matches(JS_HANDLER, file.code)) {
      if (m[1] === 'on' && !net.has(m[3])) continue;
      const bodyStart = m.index + m[0].length;
      const bodyEnd = closing(file.bare, bodyStart - 1);
      if (bodyEnd < 0) continue;
      const list = names(m[4] || m[5] || m[6]);
      out.push({ event: m[3], kind: 'event', at: m.index, params: list, client: list, bodyStart, bodyEnd });
    }
  }
  return out;
}

// The calls that hand something valuable to a player, whatever the framework calls them.
const GRANTS = [
  { kind: 'permission', re: /\bExecuteCommand\s*\(/g, needs: /add_principal|add_ace/ },
  { kind: 'permission', re: /\b(?:set|add)\w{0,12}(?:group|permission|perms|principal|admin|rank)\w*\s*\(/gi },
  { kind: 'money', re: /\b(?:add|give|set)\w{0,14}(?:money|cash|bank|currency|balance|gold|coins?|credits?)\w*\s*\(/gi },
  { kind: 'weapon', re: /\b(?:add|give)\w{0,12}weapon\w*\s*\(/gi },
  { kind: 'item', re: /\b(?:add|give)\w{0,12}(?:item|inventory)\w*\s*\(/gi },
  { kind: 'job', re: /\bset\w{0,8}(?:job|gang|grade)\w*\s*\(/gi },
];

const GUARDS = {
  permission: /IsPlayerAceAllowed|IsPrincipalAceAllowed|getGroup\s*\(|\.job\b|\.gang\b|permission|isAdmin|isStaff|\.group\b|onduty|onDuty/i,
  distance: /#\s*\(|GetEntityCoords|GetDistanceBetweenCoords|Vdist|distance|\bdist\b/i,
  cost: /\b(?:remove|take|pay|charge|deduct)\w*\s*\(|canAfford|\bprice\b|\bcost\b/i,
  cooldown: /cooldown|os\.time\s*\(|GetGameTimer\s*\(|Date\.now\s*\(|\blast\w*\[/i,
};

function indexed(expr, at) {
  let depth = 0;
  for (let i = 0; i < at; i++) {
    if (expr[i] === '[') depth++;
    else if (expr[i] === ']') depth--;
  }
  return depth > 0;
}

// True when `name` is read as a value. A lookup like Prices[name] does not count:
// what comes out of a server table is the server's own data.
function uses(expr, name) {
  const re = new RegExp('(?<![.:\\w$])' + esc(name) + '(?![\\w$])', 'g');
  let m;
  while ((m = re.exec(expr))) if (!indexed(expr, m.index)) return true;
  return false;
}

// 'full': compared against a limit, matched against a list or passed to a validator.
// 'weak': only a lower bound (amount > 0), which stops nothing.
function checked(body, name) {
  const n = '(?<![.:\\w$])' + esc(name) + '(?![\\w$])(?:\\s*\\.\\s*\\w+)*';
  const full = [
    new RegExp(n + '\\s*(?:<=?|===?|~=|!==?)\\s*(?!nil\\b|null\\b|undefined\\b)'),
    new RegExp('(?:>=?|===?|~=|!==?)\\s*' + n),
    new RegExp('\\b[mM]ath\\s*\\.\\s*(?:min|max|clamp)\\s*\\([^\\n]*' + n),
    new RegExp('\\[\\s*(?:(?:tonumber|tostring|Number|String|parseInt)\\s*\\(\\s*)?' + n + '\\s*\\)?\\s*\\]'),
    new RegExp('\\b\\w*(?:valid|check|verify|allow|sanit|cancarry|canafford|hasitem|hasmoney|exists|whitelist|near|distance|inrange|within)\\w*\\s*\\([^)\\n]*' + n, 'i'),
    // the player pays for it first: what they get is what they gave up
    new RegExp('\\b\\w*(?:remove|take|pay|charge|deduct|subtract)\\w*\\s*\\([^)\\n]*' + n, 'i'),
  ];
  if (full.some((re) => re.test(body))) return 'full';
  const weak = [new RegExp(n + '\\s*>=?'), new RegExp('<=?\\s*' + n)];
  return weak.some((re) => re.test(body)) ? 'weak' : null;
}

function inspect(file, handler) {
  const lua = file.lang === 'lua';
  const bare = file.bare.slice(handler.bodyStart, handler.bodyEnd);
  const code = file.code.slice(handler.bodyStart, handler.bodyEnd);

  // which client parameters each variable was built from
  const origin = new Map();
  for (const p of handler.client) origin.set(p, new Set([p]));
  const assign = lua
    ? /(?:^|[\n;])[ \t]*(?:local[ \t]+)?([A-Za-z_]\w*(?:[ \t]*,[ \t]*[A-Za-z_]\w*)*)[ \t]*=(?!=)[ \t]*([^\n;]+)/g
    : /\b(?:const|let|var)\s+(\{[^}=]*\}|\[[^\]=]*\]|[A-Za-z_$][\w$]*)\s*=(?!=)\s*([^\n;]+)/g;
  for (let pass = 0; pass < 2; pass++) {
    for (const m of matches(assign, bare)) {
      const from = new Set();
      for (const [name, roots] of origin) if (uses(m[2], name)) roots.forEach((r) => from.add(r));
      if (!from.size) continue;
      for (const target of m[1].match(/[A-Za-z_$][\w$]*/g) || []) if (!origin.has(target)) origin.set(target, from);
    }
  }

  const strength = new Map();
  const check = (name) => {
    if (!strength.has(name)) strength.set(name, checked(bare, name));
    return strength.get(name);
  };
  const rank = { full: 2, weak: 1 };
  const safety = (name) => {
    const own = rank[check(name)] || 0;
    const roots = [...origin.get(name)].map((r) => rank[check(r)] || 0);
    return Math.max(own, Math.min(...roots));
  };

  const guards = {};
  for (const [name, re] of Object.entries(GUARDS)) guards[name] = re.test(code);

  const sinks = [];
  for (const grant of GRANTS) {
    for (const m of matches(grant.re, bare)) {
      if (/function\s+[\w.:]*$/.test(bare.slice(Math.max(0, m.index - 60), m.index))) continue;
      const open = m.index + m[0].length - 1;
      const close = closing(bare, open);
      if (close < 0) continue;
      if (grant.needs && !grant.needs.test(code.slice(open, close))) continue;
      const args = bare.slice(open + 1, close);
      const receiver = /([A-Za-z_$][\w$]*)[\w$.]*[.:]\s*$/.exec(bare.slice(Math.max(0, m.index - 80), m.index));
      const client = [];
      for (const name of origin.keys()) {
        if (uses(args, name) || (receiver && receiver[1] === name)) client.push({ name, safety: safety(name) });
      }
      sinks.push({
        kind: grant.kind,
        at: handler.bodyStart + m.index,
        call: m[0].replace(/\s*\($/, ''),
        client,
        unchecked: client.filter((c) => c.safety === 0).map((c) => c.name),
        weak: client.filter((c) => c.safety === 1).map((c) => c.name),
      });
    }
  }
  const branches = lua ? /\bif\b/.test(bare) : /\bif\s*\(|\?[^.]/.test(bare);
  return { sinks, guards, branches, origin };
}

function lazy(object, name, compute) {
  Object.defineProperty(object, name, {
    configurable: true,
    enumerable: false,
    get() {
      const value = compute();
      Object.defineProperty(object, name, { value, enumerable: false });
      return value;
    },
  });
}

module.exports = { matches, esc, netEvents, handlers, inspect, uses, lazy, GRANTS };
