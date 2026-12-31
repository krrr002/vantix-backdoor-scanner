// Finds where a block ends. All of these expect the "bare" view of a file.

// from: offset right after the keyword that opened the block (function, do, then...).
function luaEnd(bare, from) {
  const re = /\b(function|if|do|repeat|end|until)\b/g;
  re.lastIndex = from;
  let depth = 1;
  let m;
  while ((m = re.exec(bare))) {
    if (m[1] === 'end' || m[1] === 'until') {
      if (--depth === 0) return m.index;
    } else {
      depth++;
    }
  }
  return -1;
}

const PAIRS = { '(': ')', '[': ']', '{': '}' };

// open: offset of the opening bracket. Returns the offset of its partner.
function closing(bare, open) {
  const stack = [];
  for (let i = open; i < bare.length; i++) {
    const c = bare[i];
    if (PAIRS[c]) stack.push(PAIRS[c]);
    else if (c === ')' || c === ']' || c === '}') {
      if (stack.pop() !== c) return -1;
      if (!stack.length) return i;
    }
  }
  return -1;
}

function splitArgs(bare, open, close) {
  const args = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open + 1; i < close; i++) {
    const c = bare[i];
    if (PAIRS[c]) depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      args.push([start, i]);
      start = i + 1;
    }
  }
  if (bare.slice(start, close).trim()) args.push([start, close]);
  return args;
}

module.exports = { luaEnd, closing, splitArgs };
