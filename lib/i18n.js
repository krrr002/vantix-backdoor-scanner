const path = require('path');

// Ordered by players on the public server list when the project started.
const LANGUAGES = ['pt', 'en', 'ar', 'th', 'fr', 'de', 'tr', 'ro', 'es', 'pl'];
const cache = {};

function load(lang) {
  if (!cache[lang]) cache[lang] = require(path.join(__dirname, '..', 'locales', lang + '.js'));
  return cache[lang];
}

function pick(wanted) {
  const code = String(wanted || '').toLowerCase().split(/[-_.]/)[0];
  return LANGUAGES.includes(code) ? code : 'en';
}

function detect() {
  const env = process.env.VSCAN_LANG || process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG;
  if (env && pick(env) !== 'en') return pick(env);
  try {
    return pick(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch (err) {
    return 'en';
  }
}

// A date the way the language writes it, or the plain timestamp where that is not possible.
function when(lang, iso) {
  try {
    return new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso));
  } catch (err) {
    return String(iso);
  }
}

function lookup(table, key) {
  let node = table;
  for (const part of key.split('.')) {
    if (node == null) return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function fill(text, vars) {
  return vars ? text.replace(/\{(\w+)\}/g, (all, name) => (vars[name] !== undefined ? vars[name] : all)) : text;
}

function translator(wanted, rules) {
  const lang = pick(wanted);
  const main = load(lang);
  const english = load('en');
  const byId = new Map((rules || []).map((rule) => [rule.id, rule]));
  const t = (key, vars) => fill(lookup(main, key) || lookup(english, key) || key, vars);
  // English and Spanish live in the rule's own file; the other languages in locales/<lang>.js
  t.rule = (id, field, vars) => {
    const rule = byId.get(id);
    const own = rule && rule[field] ? rule[field][lang] : undefined;
    const text = own || lookup(main, 'rules.' + id + '.' + field) || (rule && rule[field] ? rule[field].en : undefined) || id;
    return fill(text, vars);
  };
  t.lang = lang;
  t.rtl = main.rtl === true;
  return t;
}

module.exports = { LANGUAGES, load, pick, detect, when, translator };
