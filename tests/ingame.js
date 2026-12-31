// Checks for the part that runs inside a FiveM server: reading in short steps, the service
// behind the panel, the panel's own files and the server script itself, which is run here
// against stand-ins for the handful of FiveM functions it uses.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const engine = require('../engine');
const disk = require('../io/disk');
const i18n = require('../lib/i18n');
const { plan, scan, steps } = require('../io/scan');
const discover = require('../resource/discover');
const view = require('../resource/view');
const { createService, RATE } = require('../resource/service');

const ROOT = path.resolve(__dirname, '..');
const FIXTURES = path.join(__dirname, 'fixtures');
const UI = path.join(ROOT, 'resource', 'ui');

function drain(run) {
  let step = run.next();
  while (!step.done) step = run.next();
  return step.value;
}

function listed(folder) {
  return disk.locate(folder).resources.map((r) => ({ name: r.name, dir: r.dir }));
}

// A service over a folder of fixtures, with a clock the test turns by hand.
function bench(folder, extra) {
  const queue = [];
  const pushed = [];
  const logged = [];
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vscan-test-'));
  const service = createService(Object.assign({
    own: 'vantix-backdoor-scanner',
    root,
    resources: () => listed(folder),
    config: {},
    defaultLang: 'en',
    later: (fn) => queue.push(fn),
    log: (text) => logged.push(text),
    push: (kind, data) => pushed.push({ kind, data }),
  }, extra));
  const turn = () => {
    while (queue.length) queue.shift()();
  };
  const cleanup = () => fs.rmSync(root, { recursive: true, force: true });
  return { service, queue, pushed, logged, root, turn, cleanup };
}

const admin = (id) => ({ id: id || '1', allowed: true });

module.exports = async function inGame(test) {
  const everything = path.join(FIXTURES, 'unsafe-event', 'hit', 'resources');
  const secretsCase = path.join(FIXTURES, '_cases', 'secrets', 'resources');

  await test('reading in steps gives exactly what reading in one go gives', () => {
    for (const resource of disk.locate(everything).resources) {
      const budget = () => ({ limits: engine.LIMITS, left: engine.LIMITS.maxFiles });
      const whole = disk.readResource(resource, resource.dir, budget());
      const stepped = drain(disk.readSteps(resource, resource.dir, budget()));
      assert.deepStrictEqual(stepped, whole);
      assert.ok(whole.files.length > 0);
    }
  });

  await test('a folder the server refuses to list is never taken for an empty one', () => {
    const resource = disk.locate(everything).resources[0];
    const real = fs.readdirSync;
    fs.readdirSync = (dir, options) => {
      if (path.resolve(String(dir)) === path.resolve(resource.dir)) throw Object.assign(new Error('Access to this API has been restricted'), { code: 'ERR_ACCESS_DENIED' });
      return real(dir, options);
    };
    let given;
    try {
      given = disk.readResource(resource, resource.dir, { limits: engine.LIMITS, left: 100 });
    } finally {
      fs.readdirSync = real;
    }
    const job = engine.createJob(given, engine.options());
    job.step();
    assert.strictEqual(job.result.status, 'unreadable');
    assert.ok(job.result.notes.some((n) => n.key === 'denied'), 'it should say that permission was refused');
    const result = engine.summarize([job.result], null, { skipped: [], mode: 'server' });
    assert.strictEqual(result.score, null, 'a resource nobody could read has no score');
    const t = i18n.translator('en', engine.catalog.listed);
    assert.ok(view.lines(Object.assign(result, { durationMs: 1 }), t).some((line) => line.includes('node scan.js')), 'the console version should be suggested');
  });

  await test('the scan in steps reaches the same result as the console scan', async () => {
    for (const folder of [everything, path.join(FIXTURES, 'sql-concat', 'hit', 'resources'), path.join(FIXTURES, '_cases', 'escrow', 'resources')]) {
      const direct = await scan(plan(folder, {}), { threads: 0 });
      const stepped = drain(steps(discover.plan(listed(folder), 'vantix-backdoor-scanner', {}, null), { mode: 'server' }));
      const shape = (result) => result.resources.map((r) => [r.name, r.status, r.score, r.findings.map((f) => f.id)]);
      assert.deepStrictEqual(shape(stepped), shape(direct));
      assert.strictEqual(stepped.mode, 'server');
    }
  });

  await test('the list of resources the server gives becomes a plan', () => {
    const sep = path.sep;
    const base = ['', 'srv', 'data', 'resources'].join(sep);
    const given = [
      { name: 'chat', dir: ['', 'srv', 'artifact', 'citizen', 'system_resources', 'chat'].join(sep) },
      { name: 'core', dir: [base, '[rp]', 'core'].join(sep) },
      { name: 'shop', dir: [base, '', '[rp]', '[shops]', 'shop'].join(sep) },
      { name: 'loose', dir: [base, 'loose'].join(sep) },
      { name: 'vantix-backdoor-scanner', dir: [base, '[local]', 'vantix-backdoor-scanner'].join(sep) },
      { name: 'legacy', dir: [base, 'legacy'].join(sep) },
    ];
    const planned = discover.plan(given, 'vantix-backdoor-scanner', { ignore: ['leg*'] }, null);
    assert.strictEqual(planned.found.root, base);
    assert.deepStrictEqual(planned.wanted.map((r) => r.rel), ['[rp]/core', '[rp]/[shops]/shop', 'loose']);
    assert.deepStrictEqual(planned.found.categories.sort(), ['[local]', '[rp]', '[shops]']);
    assert.deepStrictEqual(planned.skipped, [{ name: 'chat', reason: 'system' }, { name: 'vantix-backdoor-scanner', reason: 'self' }, { name: 'legacy', reason: 'ignored' }]);
    assert.deepStrictEqual(discover.plan(given, 'vantix-backdoor-scanner', {}, 'SHOP').wanted.map((r) => r.name), ['shop']);
    assert.strictEqual(discover.plan(given, 'vantix-backdoor-scanner', {}, 'chat').wanted.length, 0, 'a resource that ships with the server is not scanned by name either');
  });

  await test('without permission the service does nothing at all', () => {
    const b = bench(everything);
    try {
      for (const caller of [null, undefined, {}, { id: '5' }, { id: '5', allowed: false }, { id: '5', allowed: 'true' }, { id: '5', allowed: 1 }]) {
        for (const action of ['open', 'state', 'names', 'start', 'cancel', 'list', 'detail', 'save', 'close']) {
          const reply = b.service.call(caller, action, { id: 'x', format: 'html', only: 'shop' });
          assert.deepStrictEqual(reply, { ok: false, error: 'denied', message: 'You do not have permission to use the scanner.' });
        }
      }
      assert.strictEqual(b.queue.length, 0, 'nothing may have been started');
      assert.deepStrictEqual(b.service.watching(), []);
      assert.deepStrictEqual(fs.readdirSync(b.root), []);
    } finally {
      b.cleanup();
    }
  });

  await test('a scan started from the panel runs in turns and ends up paged', () => {
    const b = bench(path.join(FIXTURES, 'sql-concat', 'hit', 'resources'));
    try {
      const replies = [];
      const ask = (action, args) => {
        const reply = b.service.call(admin(), action, args);
        replies.push(reply);
        return reply;
      };
      const opened = ask('open', { lang: 'es' });
      assert.ok(opened.ok && opened.lang === 'es' && opened.state.last === null && opened.state.running === null);
      assert.strictEqual(opened.languages.length, i18n.LANGUAGES.length);
      assert.strictEqual(opened.text.panel.scanAll, 'Analizar todo');
      assert.deepStrictEqual(b.service.watching(), ['1']);

      const started = ask('start', {});
      assert.ok(started.ok && /^[0-9a-f]{12}$/.test(started.id));
      assert.strictEqual(ask('start', {}).error, 'busy');
      assert.strictEqual(ask('state', {}).state.running.id, started.id);
      b.turn();
      assert.strictEqual(b.pushed[0].kind, 'progress');
      assert.deepStrictEqual(b.pushed[b.pushed.length - 1], { kind: 'finished', data: { id: started.id } });

      const state = ask('state', { lang: 'es' }).state;
      assert.strictEqual(state.running, null);
      assert.strictEqual(state.last.id, started.id);
      assert.ok(state.last.counts[0] >= 1, 'the example has a critical warning');
      assert.ok(state.last.versions.includes(engine.VERSION) && state.last.versions.includes(engine.catalog.version));

      const list = ask('list', { id: started.id, page: 0, lang: 'es' });
      assert.ok(list.ok && list.rows.length === list.total && list.pages === 1);
      const flagged = list.rows.find((row) => row.counts[0]);
      const detail = ask('detail', { id: started.id, index: flagged.index, page: 0, lang: 'es' });
      assert.ok(detail.ok && detail.groups.length >= 1);
      assert.strictEqual(detail.groups[0].rule, 'sql-concat');
      assert.ok(detail.groups[0].what.length > 20 && detail.groups[0].entries[0].snippet.length > 0);
      assert.strictEqual(detail.groups[0].tags[0].text, 'Crítica');

      // wrong ids, indexes and pages are answered, never obeyed
      assert.strictEqual(ask('list', { id: 'nope' }).error, 'expired');
      assert.strictEqual(ask('list', { id: { toString: null } }).error, 'failed');
      for (const index of [-1, 9999, 1.5, '0', null, undefined, {}, '__proto__']) assert.strictEqual(ask('detail', { id: started.id, index }).error, 'expired', String(index));
      assert.strictEqual(ask('detail', { id: started.id, index: flagged.index, page: 500 }).page, 0);
      assert.strictEqual(ask('list', { id: started.id, page: -3 }).page, 0);
      for (const action of ['constructor', '__proto__', 'toString', 'hasOwnProperty', '', 7, null, ['open']]) assert.strictEqual(b.service.call(admin(), action, {}).error, 'unknown', String(action));
      for (const args of [null, 'x', 5, ['a']]) assert.ok(b.service.call(admin(), 'state', args).ok);

      // nothing the panel receives says where the server keeps its files
      const sent = JSON.stringify(replies.concat(b.pushed));
      for (const secret of [FIXTURES, FIXTURES.replace(/\\/g, '/'), FIXTURES.replace(/\\/g, '\\\\'), b.root, os.homedir()]) assert.ok(!sent.includes(secret), 'a path on disk reached the panel');
      assert.ok(!/"dir"|"root"|fingerprints|fileHash/.test(sent));
    } finally {
      b.cleanup();
    }
  });

  await test('one resource can be scanned by name, and only by a name the server knows', () => {
    const b = bench(path.join(ROOT, 'tests', 'fixtures', 'loop-no-wait', 'hit', 'resources'));
    try {
      const known = b.service.call(admin(), 'names', {}).names;
      assert.ok(known.length >= 1);
      for (const only of ['../../etc', 'C:\\Windows', known[0] + '/..', 'x'.repeat(500)]) {
        const reply = b.service.call(admin('n' + only.length), 'start', { only });
        assert.strictEqual(reply.error, 'noResource');
        assert.ok(reply.message.length < 200, 'a long name must not be echoed back whole');
      }
      const reply = b.service.call(admin(), 'start', { only: known[0].toUpperCase() });
      assert.ok(reply.ok);
      b.turn();
      const last = b.service.call(admin(), 'state', {}).state.last;
      assert.strictEqual(last.resources, 1);
      assert.ok(last.lines.some((line) => line.text.includes(known[0])));
    } finally {
      b.cleanup();
    }
  });

  await test('a scan can be cancelled and leaves nothing behind', () => {
    const b = bench(everything);
    try {
      const started = b.service.call(admin(), 'start', {});
      assert.ok(b.service.call(admin(), 'cancel', {}).ok);
      b.turn();
      assert.strictEqual(b.pushed[b.pushed.length - 1].kind, 'cancelled');
      const state = b.service.call(admin(), 'state', {}).state;
      assert.ok(state.running === null && state.last === null);
      assert.strictEqual(b.service.call(admin(), 'list', { id: started.id }).error, 'expired');
      assert.ok(b.service.call(admin(), 'start', {}).ok, 'a new scan can start afterwards');
    } finally {
      b.cleanup();
    }
  });

  await test('a scan that breaks tells the panel so and keeps the reason on the server', () => {
    const b = bench(everything, {
      resources: () => {
        throw new Error('C:\\secret\\place exploded');
      },
    });
    try {
      const reply = b.service.call(admin(), 'start', {});
      assert.deepStrictEqual([reply.ok, reply.error], [false, 'failed']);
      assert.ok(!JSON.stringify(reply).includes('secret'));
      assert.ok(b.logged.join('\n').includes('exploded'));
    } finally {
      b.cleanup();
    }
  });

  await test('requests are limited per player', () => {
    const b = bench(everything);
    try {
      const outcomes = [];
      for (let i = 0; i < RATE.start[0] + 2; i++) {
        outcomes.push(b.service.call(admin('7'), 'start', {}).error || 'ok');
        b.service.cancel();
      }
      assert.deepStrictEqual(outcomes.slice(0, RATE.start[0]), new Array(RATE.start[0]).fill('ok'));
      assert.strictEqual(outcomes[outcomes.length - 1], 'slow');
      assert.ok(b.service.call(admin('8'), 'start', {}).ok, 'another player is not held back');
      b.service.cancel();
      let slowed = 0;
      for (let i = 0; i < RATE.any[0] + 5; i++) if (b.service.call(admin('9'), 'state', {}).error === 'slow') slowed++;
      assert.strictEqual(slowed, 5);
      b.service.forget('9');
      assert.ok(b.service.call(admin('9'), 'state', {}).ok, 'a player who left starts afresh');
    } finally {
      b.cleanup();
    }
  });

  await test('reports are saved only inside the scanner own folder and hide secrets', () => {
    const b = bench(secretsCase);
    try {
      const started = b.service.call(admin(), 'start', {});
      b.turn();
      for (const format of ['exe', '../html', 'html/../../x', '', null, 'constructor', 'toString']) assert.strictEqual(b.service.call(admin(), 'save', { id: started.id, format }).error, 'unknown', String(format));
      assert.strictEqual(b.service.call(admin(), 'save', { id: '../../x', format: 'html' }).error, 'expired');
      const saved = ['html', 'json'].map((format) => b.service.call(admin('s' + format), 'save', { id: started.id, format }));
      for (const reply of saved) {
        assert.ok(reply.ok, reply.message);
        assert.ok(/^vantix-backdoor-scanner\/reports\/vantix-scan-\d{14}-[0-9a-f]{12}\.(html|json)$/.test(reply.file), reply.file);
      }
      const files = fs.readdirSync(path.join(b.root, 'reports'));
      assert.strictEqual(files.length, 2);
      assert.deepStrictEqual(fs.readdirSync(b.root).sort(), ['data', 'reports'], 'nothing is written anywhere else');
      const detail = JSON.stringify(b.service.call(admin(), 'detail', { id: started.id, index: 0, page: 0 }));
      for (const text of files.map((name) => fs.readFileSync(path.join(b.root, 'reports', name), 'utf8')).concat(detail)) {
        for (const secret of ['Fixture-Passw0rd-123', 'FAKE-fixture-token-not-a-real-webhook', 'cfxk_FIXTUREfixtureFIXTUREfixture_000000']) assert.ok(!text.includes(secret), 'a secret was written in full');
      }
      for (let i = 0; i < RATE.save[0]; i++) b.service.call(admin('z'), 'save', { id: started.id, format: 'json' });
      assert.strictEqual(b.service.call(admin('z'), 'save', { id: started.id, format: 'json' }).error, 'slow');
    } finally {
      b.cleanup();
    }
  });

  await test('only the last few scans are kept', () => {
    const b = bench(path.join(FIXTURES, 'loop-wait-zero', 'hit', 'resources'));
    try {
      const ids = [];
      for (let i = 0; i < 5; i++) {
        ids.push(b.service.call(admin('k' + i), 'start', {}).id);
        b.turn();
      }
      assert.strictEqual(b.service.call(admin(), 'list', { id: ids[0] }).error, 'expired');
      assert.ok(b.service.call(admin(), 'list', { id: ids[4] }).ok && b.service.call(admin(), 'list', { id: ids[2] }).ok);
      assert.strictEqual(b.service.call(admin(), 'state', {}).state.last.id, ids[4]);
    } finally {
      b.cleanup();
    }
  });

  await test('a long list of warnings is cut into pages without losing any', () => {
    const rules = ['unsafe-event', 'sql-concat', 'open-command'];
    const findings = [];
    for (let i = 0; i < 45; i++) {
      const rule = rules[i % 3];
      findings.push({
        id: 'f' + i, rule, category: 'events', severity: i % 3 === 0 ? 'critical' : 'medium', confidence: 'certain', resource: 'big', file: 'server/' + i + '.lua', line: i + 1,
        snippet: 'line ' + i, count: 1, occurrences: [{ line: i + 1, snippet: 'line ' + i }], vars: { event: 'ev' + i, name: 'cmd' + i },
      });
    }
    const result = { resources: [{ name: 'big', path: '[x]/big', kind: 'resource', status: 'ok', score: 0, notes: [], findings, dropped: { findings: 3, occurrences: 0 } }] };
    const t = i18n.translator('en', engine.catalog.listed);
    const seen = [];
    const first = view.detail(result, 0, 0, t);
    assert.strictEqual(first.pages, Math.ceil(45 / view.PAGE.findings));
    for (let page = 0; page < first.pages; page++) {
      const shown = view.detail(result, 0, page, t);
      for (const group of shown.groups) for (const entry of group.entries) seen.push(group.rule + ' ' + entry.where);
    }
    assert.strictEqual(new Set(seen).size, 45);
    // the event name differs in every warning, so each one carries its own explanation
    const events = first.groups.find((g) => g.rule === 'unsafe-event');
    assert.ok(events.what === '' && events.entries.every((e) => e.what.includes('ev')));
    assert.strictEqual(view.detail(result, 3, 0, t), null);
    const rows = view.list(Object.assign({}, result), 0, t).rows;
    assert.deepStrictEqual(rows[0].counts, [15, 0, 30, 0]);
  });

  await test('the panel loads nothing from outside and never writes markup', () => {
    const html = fs.readFileSync(path.join(UI, 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(UI, 'style.css'), 'utf8');
    const js = fs.readFileSync(path.join(UI, 'app.js'), 'utf8');
    const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html);
    assert.ok(policy, 'no Content-Security-Policy');
    for (const part of ["default-src 'none'", "script-src 'self'", "style-src 'self'", "base-uri 'none'", "form-action 'none'"]) assert.ok(policy[1].includes(part), part);
    assert.ok(!/unsafe-inline|unsafe-eval|\*/.test(policy[1]));
    assert.deepStrictEqual((html.match(/<script[^>]*>/g) || []), ['<script src="app.js">']);
    assert.ok(!/<style|\sstyle=|\son\w+=|https?:\/\/|<iframe|<object|<embed|<form\b/i.test(html.replace(policy[0], '')));
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|\.srcdoc|createContextualFragment|DOMParser/.test(js), 'the panel must only use textContent');
    assert.ok(!/https?:\/\/(?!' \+ window\.GetParentResourceName)/.test(js.replace("'https://' + window.GetParentResourceName()", '')), 'the panel talks to its own resource only');
    assert.ok(!/@import|url\(|@font-face|expression\(/i.test(css));
    // FiveM paints the whole screen grey when a panel declares a colour scheme for the page
    assert.ok(!/(?:^|\})\s*(?:html|:root|body)[^{}]*\{[^}]*color-scheme/m.test(css), 'color-scheme must stay off html, :root and body');
    for (const id of js.match(/\$\('([\w-]+)'\)/g).map((m) => m.slice(3, -2))) assert.ok(html.includes('id="' + id + '"'), 'the page has no element called ' + id);
  });

  await test('the manifest lists files that exist and both sides use the same events', () => {
    const manifest = fs.readFileSync(path.join(ROOT, 'fxmanifest.lua'), 'utf8');
    const named = manifest.match(/'resource\/[^']+'/g).map((m) => m.slice(1, -1));
    assert.ok(named.length >= 5);
    for (const file of named) assert.ok(fs.existsSync(path.join(ROOT, file)), file + ' is in the manifest but not on disk');
    assert.ok(!/author/i.test(manifest));
    const server = fs.readFileSync(path.join(ROOT, 'resource', 'server.js'), 'utf8');
    const client = fs.readFileSync(path.join(ROOT, 'resource', 'client.lua'), 'utf8');
    const toClient = [...new Set((server.match(/emitNet\('(vantix-backdoor-scanner:[\w-]+)'/g) || []).map((m) => m.slice(9, -1)))].sort();
    const heard = [...new Set((client.match(/RegisterNetEvent\('(vantix-backdoor-scanner:[\w-]+)'/g) || []).map((m) => m.slice(18, -1)))].sort();
    assert.deepStrictEqual(toClient, heard);
    const toServer = [...new Set((client.match(/TriggerServerEvent\('(vantix-backdoor-scanner:[\w-]+)'/g) || []).map((m) => m.slice(20, -1)))].sort();
    const served = [...new Set((server.match(/onNet\('(vantix-backdoor-scanner:[\w-]+)'/g) || []).map((m) => m.slice(7, -1)))].sort();
    assert.deepStrictEqual(toServer, served);
  });

  await test('the server script checks the permission on every request', () => {
    const folder = path.join(FIXTURES, 'sql-concat', 'hit', 'resources');
    const known = listed(folder).concat({ name: 'vantix-backdoor-scanner', dir: ROOT });
    const aces = new Set(['2']);
    const managers = new Set();
    const dataDir = path.join(ROOT, 'data');
    const dataBefore = fs.existsSync(dataDir) ? fs.readdirSync(dataDir) : [];
    const sent = [];
    const printed = [];
    const timers = [];
    const handlers = { net: {}, local: {}, commands: {} };
    const sandbox = {
      require,
      console: { log: (line) => printed.push(String(line)) },
      setTimeout: (fn) => timers.push(fn),
      GetCurrentResourceName: () => 'vantix-backdoor-scanner',
      GetResourcePath: (name) => (known.find((r) => r.name === name) || {}).dir,
      GetNumResources: () => known.length,
      GetResourceByFindIndex: (i) => known[i].name,
      GetConvar: (name, fallback) => (name === 'locale' ? 'es-ES' : fallback),
      // FXServer answers this one with 1 or 0, not with true or false
      IsPlayerAceAllowed: (player, ace) => Number((ace === 'vantix.scanner' && aces.has(String(player))) || (ace === 'vantix.scanner.manage' && managers.has(String(player)))),
      GetPlayerName: (player) => 'Player ' + player,
      PerformHttpRequest: () => {
        throw new Error('nothing may be sent unless the summary is switched on');
      },
      RegisterCommand: (name, handler, restricted) => {
        handlers.commands[name] = { handler, restricted };
      },
      onNet: (name, handler) => {
        handlers.net[name] = handler;
      },
      on: (name, handler) => {
        handlers.local[name] = handler;
      },
      emitNet: (name, target, ...rest) => sent.push({ name, target: String(target), rest }),
    };
    sandbox.global = sandbox;
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'resource', 'server.js'), 'utf8'), sandbox, { filename: 'server.js' });
    const turn = () => {
      while (timers.length) timers.shift()();
    };
    const from = (player, id, action, args) => {
      sandbox.source = player;
      handlers.net['vantix-backdoor-scanner:call'](id, action, args);
      return sent[sent.length - 1];
    };
    assert.ok(printed[0].includes('vantix.scanner') && printed[0].includes('Listo'), 'it should say how to use it, in the server language');

    // player 1 has no permission, player 2 has it
    for (const action of ['open', 'start', 'state', 'list', 'save', 'cancel', 'ignore']) {
      const reply = from(1, 5, action, { id: 'x', format: 'html' });
      assert.deepStrictEqual([reply.name, reply.target, reply.rest[0], reply.rest[1].error], ['vantix-backdoor-scanner:reply', '1', 5, 'denied']);
    }
    assert.strictEqual(timers.length, 0, 'a player without permission must not be able to start a scan');
    handlers.commands.vscan.handler(1, [], 'vscan');
    assert.strictEqual(sent[sent.length - 1].name, 'chat:addMessage', 'the command tells them they may not, and opens nothing');
    assert.ok(!sent.some((m) => m.name === 'vantix-backdoor-scanner:open'));

    const before = sent.length;
    from(2, 'not a number', 'state', {});
    assert.strictEqual(sent.length, before, 'a request without a proper id gets no answer');
    assert.ok(from(2, 1, 'open', {}).rest[1].ok);
    handlers.commands.vscan.handler(2, [], 'vscan');
    assert.deepStrictEqual([sent[sent.length - 1].name, sent[sent.length - 1].target], ['vantix-backdoor-scanner:open', '2']);
    const started = from(2, 2, 'start', {}).rest[1];
    assert.ok(started.ok);
    turn();
    const pushes = sent.filter((m) => m.name === 'vantix-backdoor-scanner:push');
    assert.ok(pushes.length >= 2 && pushes.every((m) => m.target === '2'), 'updates go only to players with the panel open');
    assert.strictEqual(pushes[pushes.length - 1].rest[0], 'finished');

    // losing the permission takes effect on the very next request
    aces.delete('2');
    assert.strictEqual(from(2, 3, 'list', { id: started.id }).rest[1].error, 'denied');
    aces.add('2');
    assert.ok(from(2, 4, 'list', { id: started.id }).rest[1].ok);

    // the console needs no permission and gets a summary and a saved report
    printed.length = 0;
    handlers.commands.vscan.handler(0, [], 'vscan');
    turn();
    const out = printed.join('\n');
    assert.ok(out.includes('Nota general') && out.includes('Crítica'), out);
    const saved = /vantix-backdoor-scanner\/reports\/(vantix-scan-[\w-]+\.html)/.exec(out);
    assert.ok(saved, 'the console scan should say where the report is');
    fs.unlinkSync(path.join(ROOT, 'reports', saved[1]));
    // the scans above ran in the scanner's real folder: what they remembered is put back as it was
    for (const name of fs.readdirSync(dataDir)) if (!dataBefore.includes(name)) fs.unlinkSync(path.join(dataDir, name));
    assert.strictEqual(handlers.commands.vscan.restricted, false);
    printed.length = 0;
    handlers.commands.vscan.handler(0, ['does-not-exist'], 'vscan does-not-exist');
    assert.ok(printed.join('\n').includes('does-not-exist'));
  });
};
