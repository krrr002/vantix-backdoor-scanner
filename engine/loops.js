// Loops that never end on their own, with their bodies. Expects the "bare" view.
const { luaEnd, closing } = require('./blocks');
const { matches } = require('./analysis');

const LUA_WHILE = /\bwhile\b([^\n]*?)\bdo\b/g;
const JS_FOREVER = /\bwhile\s*\(\s*(?:true|1|!0)\s*\)\s*\{|\bfor\s*\(\s*;\s*;\s*\)\s*\{/g;
const JS_TICK = /\bsetTick\s*\(\s*(?:async\s*)?(?:function\s*\w*\s*\([^)]*\)|\([^)]*\)\s*=>|\w+\s*=>)\s*\{/g;

function loops(file) {
  const out = [];
  if (file.lang === 'lua') {
    for (const m of matches(LUA_WHILE, file.bare)) {
      const start = m.index + m[0].length;
      const end = luaEnd(file.bare, start);
      if (end < 0) continue;
      const condition = m[1].trim().replace(/^\((.*)\)$/, '$1').trim();
      out.push({ at: m.index, condition, forever: /^(?:true|1|not\s+false)$/.test(condition), start, end });
    }
  } else if (file.lang === 'js') {
    for (const m of matches(JS_FOREVER, file.bare).concat(matches(JS_TICK, file.bare))) {
      const start = m.index + m[0].length;
      const end = closing(file.bare, start - 1);
      if (end < 0) continue;
      out.push({ at: m.index, condition: '', forever: true, tick: /^setTick/.test(m[0]), start, end });
    }
  }
  return out;
}

module.exports = { loops };
