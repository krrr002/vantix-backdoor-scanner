// Turns the bytes of a file into text the rules can read, and says which files are worth reading.
// Nothing here opens a file: whoever calls the engine does the reading.
const crypto = require('crypto');

const SCRIPT = /\.(?:lua|js|cjs|mjs)$/i;
const TEXT = /\.(?:json|html?|cfg|txt|xml|ts|vue|ya?ml|ini|env)$/i;
const MEDIA = /\.(?:png|jpe?g|gif|webp|ico|bmp|ttf|otf|woff2?|ogg|mp3|wav|webm|mp4)$/i;
const MANIFESTS = ['fxmanifest.lua', '__resource.lua'];
const HEAD_BYTES = 256;

// 'full': the whole file, 'head': the first bytes, 'name': only that it exists.
function wants(path) {
  if (SCRIPT.test(path) || TEXT.test(path)) return 'full';
  if (MEDIA.test(path)) return 'head';
  return 'name';
}

function langOf(path) {
  if (/\.lua$/i.test(path)) return 'lua';
  if (SCRIPT.test(path)) return 'js';
  if (/\.cfg$/i.test(path)) return 'cfg';
  return 'text';
}

// Asset Escrow and compiled Lua announce themselves in the first bytes.
function sealed(data) {
  if (data.length >= 4 && data[0] === 0x46 && data[1] === 0x58 && data[2] === 0x41 && data[3] === 0x50) return 'escrow';
  if (data.length >= 4 && data[0] === 0x1b && data[1] === 0x4c && data[2] === 0x75 && data[3] === 0x61) return 'compiled';
  return null;
}

function decode(data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.toString('utf8', 3);
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le', 2);
  if (buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2, 2 + ((buf.length - 2) & ~1)));
    return swapped.swap16().toString('utf16le');
  }
  if (buf.subarray(0, 8000).includes(0)) return null;
  return buf.toString('utf8');
}

function hash(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function shortHash(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
}

module.exports = { SCRIPT, TEXT, MEDIA, MANIFESTS, HEAD_BYTES, wants, langOf, sealed, decode, hash, shortHash };
