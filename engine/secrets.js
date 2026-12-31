// One list for both jobs: the rule that reports private data and the mask applied to everything shown.

// First and last four characters; a short secret shows only its length.
function mask(value) {
  return value.length >= 20 ? value.slice(0, 4) + '…' + value.slice(-4) : '•••(' + value.length + ')';
}

const KEYED = /((?:pass(?:word|wd)?|secret|api[_-]?key|token|license[_-]?key|private[_-]?key|rcon)\w*)(["']?\]?\s*[=:]\s*)(["'])([^"'\n]{6,})\3/gi;

const SHAPES = [
  {
    kind: 'webhook',
    re: /(https?:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/)(\d{5,})\/([\w-]{10,})/gi,
    mask: (all, prefix, id, token) => prefix + id.slice(0, 4) + '…/' + mask(token),
  },
  {
    kind: 'bot-token',
    re: /\b[MNO][\w-]{23,25}\.[\w-]{6}\.[\w-]{27,38}\b/g,
    mask,
  },
  {
    kind: 'connection',
    re: /\b((?:mysql|mariadb|postgres(?:ql)?|mongodb(?:\+srv)?|redis):\/\/[^:\s'"@/]+:)([^@\s'"]+)(@[^\s'"]+)/gi,
    mask: (all, prefix, password, rest) => prefix + mask(password) + rest,
  },
  {
    kind: 'connection',
    re: /\b((?:password|pwd)=)([^;'"\s]{3,})(?=;|['"])/gi,
    mask: (all, prefix, password) => prefix + mask(password),
  },
  {
    kind: 'private-key',
    re: /(-----BEGIN [A-Z ]*PRIVATE KEY-----)[^\n]*/g,
    mask: (all, header) => header + ' •••',
  },
  {
    kind: 'service-token',
    re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|xox[abprs]-[\w-]{10,}|sk_live_\w{16,})\b/g,
    mask,
  },
];

const CONVARS = /\b((?:set[sr]?\s+)?(?:rcon_password|sv_licenseKey|steam_webApiKey|mysql_connection_string|sv_tebexSecret)\s+"?)([^"\s]+)/gi;

function redact(text) {
  let out = String(text);
  for (const shape of SHAPES) out = out.replace(shape.re, shape.mask);
  out = out.replace(KEYED, (all, key, sep, quote, value) => key + sep + quote + mask(value) + quote);
  return out.replace(CONVARS, (all, prefix, value) => prefix + mask(value));
}

const PLACEHOLDER = /^(?:your|change|replace|insert|put|example|sample|test|todo|none|null|nil|false|true|default|placeholder|x+$|\*+$|-+$|\.+$|0+$)|your|change[_-]?me|here|example|xxxx|<.+>|\{.+\}|%s/i;

function looksSecret(value) {
  if (/\s/.test(value) || PLACEHOLDER.test(value)) return false;
  if (/^https?:\/\//i.test(value)) return false;
  if (/^[a-z]+(?:[:_.\-/][a-z]+)*$/i.test(value)) return false;
  return value.length >= 8 && (/\d/.test(value) || value.length >= 20);
}

module.exports = { SHAPES, KEYED, mask, redact, looksSecret };
