// Inside FXServer the resources folder cannot be listed, so the list of resources comes from
// the server itself. This turns that list into the same plan the console version works from.
const path = require('path');
const { matcher } = require('../io/scan');

const CATEGORY = /^\[.*\]$/;
const SHIPPED = /[\\/]citizen[\\/]system_resources[\\/]/i;

// listed: [{ name, dir }] as the server reports them. own: the scanner's resource name.
function plan(listed, own, config, only) {
  const ignored = matcher(config.ignore || []);
  const roots = new Map();
  const categories = new Set();
  const resources = [];
  const skipped = [];
  for (const item of listed) {
    const dir = path.normalize(String(item.dir));
    if (SHIPPED.test(dir + path.sep) && !config.scanSystem) {
      skipped.push({ name: item.name, reason: 'system' });
      continue;
    }
    const parts = dir.split(path.sep).filter((part, i) => part !== '' || i === 0);
    let first = parts.length - 1;
    while (first > 0 && CATEGORY.test(parts[first - 1])) categories.add(parts[--first]);
    const root = parts.slice(0, first).join(path.sep);
    roots.set(root, (roots.get(root) || 0) + 1);
    resources.push({ name: item.name, dir, rel: parts.slice(first).join('/'), loadable: true });
  }
  // the folder most resources hang from is the server's resources folder
  const root = [...roots].sort((a, b) => b[1] - a[1]).map((entry) => entry[0])[0] || null;
  const candidates = resources.filter((r) => {
    if (r.name === own && !config.scanSelf) skipped.push({ name: r.name, reason: 'self' });
    else if (ignored(r.name)) skipped.push({ name: r.name, reason: 'ignored' });
    else return true;
    return false;
  });
  const wanted = only ? candidates.filter((r) => r.name.toLowerCase() === String(only).toLowerCase()) : candidates;
  return { found: { root, single: false, resources, categories: [...categories], links: 0 }, wanted, skipped };
}

module.exports = { plan };
