// What the scanner does inside a running server, kept free of FiveM calls so that it can be
// tested with plain Node. server.js hands it a `host` and passes every request through call().
//
// host: {
//   own          the scanner's resource name
//   root         the scanner's own folder, the only place it ever writes to
//   resources()  [{ name, dir }] for every resource the server knows
//   config       what config.json holds, or {}
//   defaultLang  the language used when a request does not ask for one
//   later(fn, ms)
//   push(kind, data)   tells the open panels that something changed
//   post(url, body, done)   sends the Discord summary; done(status). Left out, nothing is ever sent
// }
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const engine = require('../engine');
const i18n = require('../lib/i18n');
const disk = require('../io/disk');
const store = require('../io/store');
const webhook = require('../lib/webhook');
const { steps } = require('../io/scan');
const discover = require('./discover');
const view = require('./view');
const html = require('../report/html');
const json = require('../report/json');

// How long the scan may hold the server's thread at a time, and how long it lets go in between.
// FXServer runs a resource's timers once per server tick (50 ms), so each tick gets one slice:
// what is left of the tick stays free for the server itself.
const SLICE_MS = 20;
const PAUSE_MS = 5;
// The size of each piece of work inside a slice: small, so a slice ends close to its time.
const STEP_MS = 5;
const KEPT_SCANS = 3;
// [requests, within this many milliseconds] for each kind of request and each player.
const RATE = { any: [40, 5000], start: [3, 10000], save: [3, 15000], manage: [10, 10000] };
const REASON = { min: 3, max: 300 };
const RETRY_AFTER_MS = 1500;
const FORMATS = { html: (result, t) => html.render(result, t, disk.reportAssets()), json: (result, t) => json.render(result, t) };

function createService(host) {
  const config = host.config || {};
  const dataDir = config.dataDir ? path.resolve(config.dataDir) : path.join(host.root, 'data');
  const history = config.history !== false;
  const kept = new Map();
  const watchers = new Set();
  const recent = new Map();
  let active = null;
  let latest = null;

  function within(caller, kind) {
    const [max, span] = RATE[kind];
    const key = caller + ' ' + kind;
    const now = Date.now();
    const times = (recent.get(key) || []).filter((at) => now - at < span);
    const ok = times.length < max;
    if (ok) times.push(now);
    recent.set(key, times);
    return ok;
  }

  function translator(lang) {
    return i18n.translator(typeof lang === 'string' && lang ? lang : host.defaultLang, engine.catalog.listed);
  }

  function refuse(t, error, vars) {
    return { ok: false, error, message: t('panel.' + error, vars) };
  }

  function running() {
    return active ? { id: active.id, done: active.done, total: active.total, name: active.name, only: active.only } : null;
  }

  function state(t) {
    return { running: running(), last: latest && kept.has(latest) ? view.summary(kept.get(latest), t) : null };
  }

  // onDone(result) is called with null when the scan is cancelled or fails.
  function start(only, onDone) {
    if (active) return { ok: false, error: 'busy' };
    const planned = discover.plan(host.resources(), host.own, config, only || null);
    if (!planned.wanted.length) return only ? { ok: false, error: 'noResource', vars: { name: only } } : { ok: false, error: 'noResources' };
    const scan = {
      id: crypto.randomBytes(6).toString('hex'),
      only: only ? planned.wanted[0].name : null,
      done: 0,
      total: planned.wanted.length,
      name: '',
      longest: 0,
      told: 0,
      onDone,
      root: planned.found.root,
      before: history ? store.loadBaseline(dataDir, 'server', planned.found.root) : null,
    };
    scan.run = steps(planned, {
      config,
      only: scan.only,
      mode: 'server',
      sliceMs: STEP_MS,
      suppressions: store.loadSuppressions(dataDir).items,
      baseline: scan.before,
      onProgress: (done, total, name) => Object.assign(scan, { done, total, name }),
    });
    active = scan;
    host.push('progress', running());
    host.later(pump, 0);
    return { ok: true, id: scan.id };
  }

  function settle(scan, result, kind) {
    active = null;
    if (result) {
      result.scanId = scan.id;
      result.longestStepMs = scan.longest;
      result.history = history;
      // neither of these may take a finished scan down with it
      try {
        if (history && !scan.only) store.saveBaseline(dataDir, 'server', scan.root, engine.changes.baseline(result, scan.before));
      } catch (err) {
        if (host.log) host.log(String(err && err.message ? err.message : err));
      }
      notify(result);
      kept.set(scan.id, result);
      for (const id of [...kept.keys()].slice(0, -KEPT_SCANS)) kept.delete(id);
      latest = scan.id;
    }
    host.push(kind, { id: scan.id });
    if (scan.onDone) scan.onDone(result);
  }

  // The optional summary for Discord: one message per scan, one retry, and never a reason
  // for the scan to fail.
  function notify(result) {
    const hook = config.webhook || {};
    if (hook.enabled !== true || !host.post) return;
    const t = translator(host.defaultLang);
    const log = (text) => host.log && host.log(text);
    if (!webhook.target(hook.url)) return log(t('hook.badUrl'));
    let body;
    try {
      body = webhook.payload(result, t);
    } catch (err) {
      return log(t('hook.failed', { reason: 'payload' }));
    }
    const attempt = (again) => {
      try {
        host.post(hook.url, body, (status) => {
          const code = Number(status) || 0;
          if (code >= 200 && code < 300) return log(t('hook.sent'));
          if (again && webhook.retryable(code)) return host.later(() => attempt(false), RETRY_AFTER_MS);
          return log(t('hook.failed', { reason: code ? 'HTTP ' + code : 'network' }));
        });
      } catch (err) {
        log(t('hook.failed', { reason: 'network' }));
      }
    };
    return attempt(true);
  }

  // Ignores one warning, or shows it again. The list on disk is read each time, so a change
  // made from the console in the meantime is not lost.
  function manage(caller, args, t) {
    if (caller.manage !== true) return refuse(t, 'noManage');
    if (!within(caller.id, 'manage')) return refuse(t, 'slow');
    const result = kept.get(String(args.id));
    if (!result) return refuse(t, 'expired');
    const finding = typeof args.finding === 'string' ? engine.suppress.find(result.resources, args.finding) : null;
    if (!finding) return refuse(t, 'gone');
    const others = store.loadSuppressions(dataDir).items.filter((item) => item.id !== finding.id);
    if (args.undo === true) store.saveSuppressions(dataDir, others);
    else {
      const reason = typeof args.reason === 'string' ? args.reason.replace(/\s+/g, ' ').trim().slice(0, REASON.max) : '';
      if (reason.length < REASON.min) return refuse(t, 'needReason', { min: REASON.min });
      const by = String(caller.name || caller.id).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 64);
      others.push(engine.suppress.entry(finding, reason, by, new Date().toISOString()));
      store.saveSuppressions(dataDir, others);
    }
    for (const one of kept.values()) engine.regrade(one, others);
    host.push('changed', { id: result.scanId });
    return { ok: true, state: state(t) };
  }

  function pump() {
    const scan = active;
    if (!scan) return;
    const began = Date.now();
    try {
      for (;;) {
        const step = scan.run.next();
        const held = Date.now() - began;
        if (held > scan.longest) scan.longest = held;
        if (step.done) return settle(scan, step.value, 'finished');
        if (held >= SLICE_MS) break;
      }
    } catch (err) {
      // the reason stays in the server console: it may name a folder on this machine
      if (host.log) host.log(String(err && err.stack ? err.stack : err));
      return settle(scan, null, 'failed');
    }
    if (began - scan.told > 250) {
      scan.told = began;
      host.push('progress', running());
    }
    host.later(pump, PAUSE_MS);
  }

  function cancel() {
    const scan = active;
    if (!scan) return false;
    scan.run.return();
    settle(scan, null, 'cancelled');
    return true;
  }

  function save(id, format, t) {
    const result = kept.get(id);
    if (!result) return refuse(t, 'expired');
    const stamp = result.startedAt.replace(/\D/g, '').slice(0, 14);
    const name = 'vantix-scan-' + stamp + '-' + result.scanId + '.' + format;
    const folder = path.join(host.root, 'reports');
    fs.mkdirSync(folder, { recursive: true });
    disk.writeAtomic(path.join(folder, name), FORMATS[format](result, t));
    const shown = host.own + '/reports/' + name;
    return { ok: true, file: shown, message: t('panel.saved', { path: shown }) };
  }

  const ACTIONS = {
    open(caller, args, t) {
      watchers.add(caller.id);
      return {
        ok: true,
        lang: t.lang,
        rtl: t.rtl,
        versions: t('ui.versions', { version: engine.VERSION, catalog: engine.catalog.version }),
        languages: i18n.LANGUAGES.map((code) => ({ code, name: i18n.load(code).name })),
        text: view.text(t),
        manage: caller.manage === true,
        state: state(t),
      };
    },
    close(caller) {
      watchers.delete(caller.id);
      return { ok: true };
    },
    state(caller, args, t) {
      return { ok: true, state: state(t) };
    },
    names() {
      const planned = discover.plan(host.resources(), host.own, config, null);
      return { ok: true, names: planned.wanted.map((r) => r.name).sort().slice(0, 3000) };
    },
    start(caller, args, t) {
      if (!within(caller.id, 'start')) return refuse(t, 'slow');
      const only = typeof args.only === 'string' && args.only.trim() ? args.only.trim().slice(0, 64) : null;
      const reply = start(only, null);
      return reply.ok ? reply : refuse(t, reply.error, reply.vars);
    },
    cancel(caller, args, t) {
      if (cancel()) return { ok: true };
      return { ok: true, state: state(t) };
    },
    list(caller, args, t) {
      const result = kept.get(String(args.id));
      return result ? Object.assign({ ok: true }, view.list(result, args.page, t)) : refuse(t, 'expired');
    },
    detail(caller, args, t) {
      const result = kept.get(String(args.id));
      const shown = result ? view.detail(result, args.index, args.page, t) : null;
      return shown ? Object.assign({ ok: true, manage: caller.manage === true }, shown) : refuse(t, 'expired');
    },
    ignore: manage,
    save(caller, args, t) {
      if (!Object.prototype.hasOwnProperty.call(FORMATS, args.format)) return refuse(t, 'unknown');
      if (!within(caller.id, 'save')) return refuse(t, 'slow');
      return save(String(args.id), args.format, t);
    },
  };

  // caller: { id, allowed, manage, name }. `allowed` (may look) and `manage` (may ignore
  // warnings) are worked out by the server for this very request; nothing the panel sends can
  // stand in for them.
  function call(caller, action, args) {
    const given = args !== null && typeof args === 'object' && !Array.isArray(args) ? args : {};
    const t = translator(given.lang);
    if (!caller || caller.allowed !== true) return refuse(t, 'denied');
    if (!within(caller.id, 'any')) return refuse(t, 'slow');
    if (typeof action !== 'string' || !Object.prototype.hasOwnProperty.call(ACTIONS, action)) return refuse(t, 'unknown');
    try {
      return ACTIONS[action](caller, given, t);
    } catch (err) {
      if (host.log) host.log(String(err && err.stack ? err.stack : err));
      return refuse(t, 'failed');
    }
  }

  function forget(id) {
    watchers.delete(id);
    for (const key of [...recent.keys()]) if (key.startsWith(id + ' ')) recent.delete(key);
  }

  return { call, start, cancel, save, forget, translator, watching: () => [...watchers], result: (id) => kept.get(id) || null };
}

module.exports = { createService, RATE, REASON, SLICE_MS };
