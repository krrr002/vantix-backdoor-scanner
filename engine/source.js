// Splits a script into views the rules can search without tripping over comments or strings.
//   code: comments blanked, strings kept
//   bare: comments and string contents blanked (quotes stay)
// Every view keeps the same length as the original, so an offset means the same place in all of them.

const REGEX_AFTER = new Set(['return', 'typeof', 'case', 'in', 'of', 'do', 'else', 'void', 'throw', 'new', 'delete', 'await', 'yield']);

function blank(text) {
  return text.replace(/[^\n]/g, ' ');
}

function longBracket(text, i) {
  if (text[i] !== '[') return -1;
  let j = i + 1;
  while (text[j] === '=') j++;
  return text[j] === '[' ? j - i - 1 : -1;
}

function quoteEnd(text, i, multiline) {
  const quote = text[i];
  let j = i + 1;
  while (j < text.length) {
    const c = text[j];
    if (c === '\\') j += 2;
    else if (c === quote || (c === '\n' && !multiline)) return j;
    else j++;
  }
  return text.length;
}

function regexAllowed(text, i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(text[j])) j--;
  if (j < 0) return true;
  if (/[\w$]/.test(text[j])) {
    let k = j;
    while (k >= 0 && /[\w$]/.test(text[k])) k--;
    return REGEX_AFTER.has(text.slice(k + 1, j + 1));
  }
  return text[j] !== ')' && text[j] !== ']';
}

function regexEnd(text, i) {
  let inClass = false;
  for (let j = i + 1; j < text.length; j++) {
    const c = text[j];
    if (c === '\\') j++;
    else if (c === '\n') return -1;
    else if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && !inClass) return j;
  }
  return -1;
}

function lineIndex(text) {
  const starts = [0];
  for (let k = text.indexOf('\n'); k !== -1; k = text.indexOf('\n', k + 1)) starts.push(k + 1);
  return starts;
}

function prepare(text, lang) {
  const starts = lineIndex(text);
  const view = {
    text,
    code: text,
    bare: text,
    strings: [],
    lines: starts.length,
    lineAt(offset) {
      let lo = 0;
      let hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= offset) lo = mid;
        else hi = mid - 1;
      }
      return lo + 1;
    },
    lineStart(line) {
      return starts[line - 1];
    },
    lineText(line) {
      const end = line < starts.length ? starts[line] - 1 : text.length;
      return text.slice(starts[line - 1], end).replace(/\r$/, '');
    },
  };
  if (lang === 'cfg') {
    // server.cfg: a line that starts with # or // is a comment
    view.code = view.bare = text.replace(/^[ \t]*(?:#|\/\/)[^\n]*/gm, blank);
    return view;
  }
  if (lang !== 'lua' && lang !== 'js') return view;

  const lua = lang === 'lua';
  const code = [];
  const bare = [];
  const n = text.length;
  let seg = 0;
  let i = 0;

  const flush = (to) => {
    if (to <= seg) return;
    const part = text.slice(seg, to);
    code.push(part);
    bare.push(part);
  };
  const comment = (from, to) => {
    flush(from);
    const part = blank(text.slice(from, to));
    code.push(part);
    bare.push(part);
    i = seg = to;
  };
  const string = (from, open, close, to, keep) => {
    flush(from);
    code.push(text.slice(from, to));
    bare.push(text.slice(from, open) + blank(text.slice(open, close)) + text.slice(close, to));
    if (keep) view.strings.push({ start: open, end: close, raw: text.slice(open, close), quote: text[from] });
    i = seg = to;
  };
  const closeBracket = (from, level) => {
    const close = ']' + '='.repeat(level) + ']';
    const at = text.indexOf(close, from);
    return at < 0 ? [n, n] : [at, at + close.length];
  };

  while (i < n) {
    const c = text[i];
    if (lua && c === '-' && text[i + 1] === '-') {
      const level = longBracket(text, i + 2);
      if (level >= 0) comment(i, closeBracket(i + 4 + level, level)[1]);
      else {
        const end = text.indexOf('\n', i);
        comment(i, end < 0 ? n : end);
      }
    } else if (lua && c === '[' && longBracket(text, i) >= 0) {
      const level = longBracket(text, i);
      const [close, to] = closeBracket(i + 2 + level, level);
      string(i, i + 2 + level, close, to, true);
    } else if (!lua && c === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i);
      comment(i, end < 0 ? n : end);
    } else if (!lua && c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      comment(i, end < 0 ? n : end + 2);
    } else if (!lua && c === '/' && regexAllowed(text, i) && regexEnd(text, i) > 0) {
      const close = regexEnd(text, i);
      let to = close + 1;
      while (/[a-z]/.test(text[to] || '')) to++;
      string(i, i + 1, close, to, false);
    } else if (c === '"' || c === "'" || c === '`') {
      const close = quoteEnd(text, i, c === '`' && !lua);
      string(i, i + 1, close, text[close] === c ? close + 1 : close, true);
    } else {
      i++;
    }
  }
  flush(n);
  view.code = code.join('');
  view.bare = bare.join('');
  return view;
}

module.exports = { prepare };
