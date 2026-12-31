// Turns hidden text back into something readable. Decoded text is only ever shown, never run.

const ESCAPE = /\\x([0-9a-fA-F]{2})|\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})|\\(\d{1,3})/g;

function escapes(raw) {
  let count = 0;
  let covered = 0;
  const text = raw.replace(ESCAPE, (all, hex, wide, unicode, decimal) => {
    count++;
    covered += all.length;
    const value = decimal !== undefined ? Number(decimal) : parseInt(hex || wide || unicode, 16);
    return value <= 0x10ffff ? String.fromCodePoint(value) : all;
  });
  return { text, count, share: raw.length ? covered / raw.length : 0 };
}

function printable(text) {
  if (!text.length) return 0;
  let ok = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127)) ok++;
  }
  return ok / text.length;
}

function fromBytes(bytes) {
  const text = Buffer.from(bytes).toString('latin1');
  return printable(text) >= 0.9 ? text : null;
}

function base64(raw) {
  if (raw.length < 24 || raw.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return null;
  return fromBytes(Buffer.from(raw, 'base64'));
}

function hex(raw) {
  if (!/^(?:[0-9a-fA-F]{2}){8,}$/.test(raw)) return null;
  return fromBytes(Buffer.from(raw, 'hex'));
}

function numbers(list) {
  const bytes = list.map((n) => Number(n));
  if (bytes.some((b) => !Number.isInteger(b) || b < 9 || b > 126)) return null;
  return fromBytes(bytes);
}

const URL = /https?:\/\/[\w.-]+|\bwww\.[\w-]+\.[a-z]{2,}|\b\d{1,3}(?:\.\d{1,3}){3}:\d{2,5}\b|discord(?:app)?\.com\/api\/webhooks/i;
const CODE = /PerformHttpRequest|loadstring|\bload\s*\(|os\.execute|io\.popen|\beval\s*\(|child_process|SaveResourceFile|ExecuteCommand|TriggerServerEvent|rcon_password|\brequire\s*\(|\bfunction\s*\(/;

function classify(text) {
  if (URL.test(text)) return 'url';
  if (CODE.test(text)) return 'code';
  return 'text';
}

module.exports = { escapes, printable, base64, hex, numbers, classify };
