// The panel. It shows what the server sends and asks for pages of a scan by its id; it never
// names a file or a folder. Whatever comes from the scanned scripts reaches the page through
// textContent only, so a script cannot smuggle markup into it.
(function () {
  'use strict';

  const inGame = typeof window.GetParentResourceName === 'function';
  const base = inGame ? 'https://' + window.GetParentResourceName() : '';
  const RING = 2 * Math.PI * 30;
  const SEVERITIES = ['critical', 'high', 'medium', 'low'];
  const LANG_KEY = 'vantix-backdoor-scanner-lang';

  const $ = (id) => document.getElementById(id);
  const state = { text: null, lang: '', scan: null, running: null, rows: [], page: 0, pages: 1, detail: null, bodies: new Map(), shown: false, heard: 0, manage: false };

  try {
    state.lang = window.localStorage.getItem(LANG_KEY) || '';
  } catch (err) {
    // no storage here: the server's language is used
  }

  function make(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function empty(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function fill(template, vars) {
    return String(template).replace(/\{(\w+)\}/g, (all, key) => (vars && vars[key] !== undefined ? vars[key] : all));
  }

  function say(section, key, vars) {
    const table = state.text && state.text[section];
    return fill(table && typeof table[key] === 'string' ? table[key] : key, vars);
  }

  function tone(score) {
    if (score === null || score === undefined) return 'c-none';
    return score >= 80 ? 'c-ok' : score >= 50 ? 'c-mid' : 'c-bad';
  }

  async function post(route, body) {
    try {
      const response = await fetch(base + '/' + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify(body),
      });
      const reply = await response.json();
      return reply && typeof reply === 'object' ? reply : { ok: false, error: 'offline' };
    } catch (err) {
      return { ok: false, error: 'offline' };
    }
  }

  function call(action, args) {
    return post('call', { action, args: Object.assign({ lang: state.lang }, args) });
  }

  let noticeTimer = 0;
  function tell(message, bad) {
    const box = $('notice');
    box.textContent = message;
    box.classList.toggle('bad', Boolean(bad));
    box.hidden = false;
    clearTimeout(noticeTimer);
    // a refusal stays on screen; anything else goes away by itself
    if ($('panel').classList.contains('locked')) return;
    noticeTimer = setTimeout(() => {
      box.hidden = true;
    }, 8000);
  }

  function problem(reply) {
    tell(reply.message || say('panel', reply.error || 'offline'), true);
  }

  function labels() {
    $('title').textContent = say('ui', 'reportTitle');
    $('overall').textContent = say('ui', 'overall');
    $('scan-all').textContent = say('panel', 'scanAll');
    $('one-label').textContent = say('panel', 'scanOne');
    $('one-name').placeholder = say('panel', 'pick');
    $('one-go').textContent = say('panel', 'scan');
    $('progress-title').textContent = say('panel', 'scanning');
    $('cancel').textContent = say('panel', 'cancel');
    $('save-html').textContent = say('panel', 'saveHtml');
    $('save-json').textContent = say('panel', 'saveJson');
    $('lang-label').textContent = say('panel', 'language');
    $('close').textContent = say('panel', 'close');
    $('x').setAttribute('aria-label', say('panel', 'close'));
    $('never').textContent = say('panel', 'never');
    $('list-title').textContent = say('ui', 'resources');
    $('find').placeholder = say('panel', 'find');
    $('more-rows').textContent = say('panel', 'more');
    $('more-groups').textContent = say('panel', 'more');
    $('back').textContent = say('panel', 'back');
  }

  function gauge(scan) {
    const score = scan ? scan.score : null;
    $('gauge').className = 'gauge ' + tone(score);
    $('ring').setAttribute('stroke-dasharray', (((score || 0) / 100) * RING).toFixed(1) + ' ' + RING.toFixed(1));
    $('score').textContent = score === null || score === undefined ? '–' : score;
    $('worst').textContent = scan ? scan.worst : '';
  }

  function home() {
    const scan = state.scan;
    $('never').hidden = Boolean(scan);
    $('results').hidden = !scan;
    $('save-html').disabled = !scan;
    $('save-json').disabled = !scan;
    $('generated').textContent = scan ? scan.generated : '';
    gauge(scan);
    if (!scan) return;

    const tiles = $('tiles');
    empty(tiles);
    SEVERITIES.forEach((sev, i) => {
      const tile = make('div', 'card tile');
      tile.appendChild(make('span', 'count ' + (scan.counts[i] ? 'c-' + sev : 'c-none'), scan.counts[i]));
      tile.appendChild(make('span', 'name', say('severity', sev)));
      tiles.appendChild(tile);
    });

    const facts = $('facts');
    empty(facts);
    for (const line of scan.lines) facts.appendChild(make('p', line.tone === 'warn' ? 'warn' : line.tone === 'muted' ? 'muted' : '', line.text));

    const changes = $('changes');
    empty(changes);
    changes.hidden = !scan.changes.length;
    if (scan.changes.length > 1) changes.appendChild(make('h2', '', say('changes', 'title')));
    for (const line of scan.changes) changes.appendChild(make('p', line.tone === 'warn' ? 'warn' : line.tone === 'muted' ? 'muted' : '', line.text)).dir = 'auto';
  }

  function rows() {
    const box = $('rows');
    const wanted = $('find').value.trim().toLowerCase();
    empty(box);
    for (const row of state.rows) {
      if (wanted && row.name.toLowerCase().indexOf(wanted) < 0) continue;
      const line = make('button', 'rowline');
      line.type = 'button';
      line.appendChild(make('span', 'num ' + tone(row.score), row.score === null ? '–' : row.score));
      const who = make('span', 'who');
      who.appendChild(make('b', '', row.name)).dir = 'auto';
      if (row.path !== row.name) who.appendChild(make('span', 'muted small mono', row.path)).dir = 'auto';
      line.appendChild(who);
      const marks = make('span', 'marks');
      SEVERITIES.forEach((sev, i) => {
        if (row.counts[i]) marks.appendChild(make('span', 'tag c-' + sev, row.counts[i] + ' · ' + say('severity', sev)));
      });
      if (row.fresh) marks.appendChild(make('span', 'tag c-new', row.fresh + ' · ' + say('changes', 'isNew')));
      if (row.note) marks.appendChild(make('span', 'tag ' + (row.noteTone === 'warn' ? 'c-high' : 'c-ok'), row.note));
      if (row.ignored) marks.appendChild(make('span', 'tag', say('ui', 'ignoredCount', { n: row.ignored })));
      line.appendChild(marks);
      line.addEventListener('click', () => openDetail(row.index, 0));
      box.appendChild(line);
    }
    $('more-rows').hidden = state.page + 1 >= state.pages;
  }

  async function loadRows(page) {
    if (!state.scan) return;
    const reply = await call('list', { id: state.scan.id, page });
    if (!reply.ok) return problem(reply);
    state.rows = page === 0 ? reply.rows : state.rows.concat(reply.rows);
    state.page = reply.page;
    state.pages = reply.pages;
    rows();
  }

  function explain(what, fix) {
    const box = make('div', 'explain');
    const left = make('div');
    left.appendChild(make('h3', '', say('ui', 'why')));
    left.appendChild(make('p', '', what));
    const right = make('div');
    right.appendChild(make('h3', '', say('ui', 'fix')));
    right.appendChild(make('p', '', fix));
    box.appendChild(left);
    box.appendChild(right);
    return box;
  }

  function extra(label, value) {
    const line = make('p', 'extra');
    line.appendChild(make('b', '', label));
    line.appendChild(make('bdi', 'mono', value));
    return line;
  }

  function entry(item) {
    const box = make('div', 'entry');
    const where = make('div', 'where');
    where.appendChild(make('bdi', 'mono file', item.where));
    for (const tag of item.tags || []) where.appendChild(make('span', 'tag' + (tag.tone ? ' c-' + tag.tone : ''), tag.text));
    if (item.fresh) where.appendChild(make('span', 'tag c-new', say('changes', 'isNew')));
    if (item.times) where.appendChild(make('span', 'muted small', item.times));
    if (state.manage) {
      const ignore = make('button', 'link ignore', say('panel', 'ignore'));
      ignore.type = 'button';
      ignore.addEventListener('click', () => askReason(box, item.id, ignore));
      where.appendChild(ignore);
    }
    box.appendChild(where);
    if (item.stale) box.appendChild(make('p', 'extra c-high', item.stale)).dir = 'auto';
    if (item.what) box.appendChild(explain(item.what, item.fix));
    if (item.snippet) {
      const pre = make('pre');
      pre.dir = 'ltr';
      pre.appendChild(make('code', '', item.snippet));
      box.appendChild(pre);
    }
    if (item.also) box.appendChild(make('p', 'extra', item.also));
    if (item.decoded) box.appendChild(extra(say('ui', 'decoded'), item.decoded));
    if (item.call) box.appendChild(extra(say('ui', 'call'), item.call));
    return box;
  }

  // Ignoring a warning needs a reason, typed here. The server decides whether this player may.
  function askReason(box, id, opener) {
    if (box.querySelector('.reason')) return;
    const form = make('div', 'reason');
    const field = make('input', 'field');
    field.type = 'text';
    field.maxLength = 300;
    field.placeholder = say('panel', 'reasonPrompt');
    const confirm = make('button', 'btn primary', say('panel', 'confirmIgnore'));
    confirm.type = 'button';
    const cancel = make('button', 'btn quiet', say('panel', 'cancel'));
    cancel.type = 'button';
    const send = () => ignore(id, { reason: field.value });
    confirm.addEventListener('click', send);
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') send();
      event.stopPropagation();
    });
    cancel.addEventListener('click', () => form.remove());
    form.appendChild(field);
    form.appendChild(confirm);
    form.appendChild(cancel);
    opener.closest('.where').after(form);
    field.focus();
  }

  async function ignore(id, how) {
    if (!state.scan || !state.detail) return;
    const index = state.detail.index;
    const reply = await call('ignore', Object.assign({ id: state.scan.id, finding: id }, how));
    if (!reply.ok) return problem(reply);
    $('notice').hidden = true;
    state.scan = reply.state.last;
    home();
    loadRows(0);
    openDetail(index, 0);
  }

  function ignored(list) {
    const box = $('ignored');
    empty(box);
    box.hidden = !list.length;
    if (!list.length) return;
    box.appendChild(make('summary', '', say('ignore', 'title') + ' (' + list.length + ')'));
    for (const item of list) {
      const one = make('div', 'ignored-item');
      const where = make('div', 'where');
      for (const tag of item.tags) where.appendChild(make('span', 'tag' + (tag.tone ? ' c-' + tag.tone : ''), tag.text));
      where.appendChild(make('span', 'title', item.title));
      where.appendChild(make('bdi', 'mono file', item.where));
      one.appendChild(where);
      one.appendChild(extra(say('ignore', 'reason'), item.reason));
      one.appendChild(make('p', 'muted small', item.by)).dir = 'auto';
      if (state.manage) {
        const undo = make('button', 'link', say('panel', 'unignore'));
        undo.type = 'button';
        undo.addEventListener('click', () => ignore(item.id, { undo: true }));
        one.appendChild(undo);
      }
      box.appendChild(one);
    }
  }

  // A rule whose warnings continue on the next page keeps filling the same block.
  function group(item) {
    let body = state.bodies.get(item.rule);
    if (!body) {
      const box = make('details', 'group');
      box.open = item.severity === 'critical' || item.severity === 'high';
      const head = make('summary');
      for (const tag of item.tags) head.appendChild(make('span', 'tag' + (tag.tone ? ' c-' + tag.tone : ''), tag.text));
      head.appendChild(make('span', 'title', item.title));
      head.appendChild(make('span', 'rule mono', item.rule)).dir = 'ltr';
      head.appendChild(make('span', 'cat', item.category));
      box.appendChild(head);
      body = make('div', 'group-body');
      if (item.what) body.appendChild(explain(item.what, item.fix));
      box.appendChild(body);
      state.bodies.set(item.rule, body);
      $('groups').appendChild(box);
    }
    for (const one of item.entries) body.appendChild(entry(one));
  }

  async function openDetail(index, page) {
    if (!state.scan) return;
    const reply = await call('detail', { id: state.scan.id, index, page });
    if (!reply.ok) return problem(reply);
    state.detail = reply;
    state.manage = reply.manage === true;
    if (page === 0) {
      ignored(reply.ignored);
      state.bodies = new Map();
      empty($('groups'));
      $('detail-name').textContent = reply.name;
      $('detail-path').textContent = reply.path;
      $('detail-partial').textContent = reply.partial;
      $('detail-partial').hidden = !reply.partial;
      $('detail-grade').textContent = reply.grade;
      $('detail-grade').className = 'score ' + tone(reply.score);
      const notes = $('detail-notes');
      empty(notes);
      for (const note of reply.notes) notes.appendChild(make('li', '', note));
      notes.hidden = !reply.notes.length;
      $('detail-clean').textContent = reply.clean;
      $('detail-clean').hidden = !reply.clean;
      $('detail-dropped').textContent = reply.dropped;
      $('home').hidden = true;
      $('detail').hidden = false;
      $('main').scrollTop = 0;
    }
    for (const item of reply.groups) group(item);
    const last = reply.page + 1 >= reply.pages;
    $('more-groups').hidden = last;
    $('detail-dropped').hidden = !reply.dropped || !last;
  }

  function showHome() {
    state.detail = null;
    $('detail').hidden = true;
    $('home').hidden = false;
  }

  function progress(run) {
    state.running = run;
    $('progress').hidden = !run;
    $('scan-all').disabled = Boolean(run);
    $('one-go').disabled = Boolean(run);
    if (!run) return;
    const done = Number(run.done) || 0;
    const total = Number(run.total) || 0;
    $('bar').value = total ? Math.round((done / total) * 100) : 0;
    $('progress-text').textContent = say('ui', 'progress', { done, total });
    $('progress-name').textContent = run.name ? String(run.name) : '';
  }

  // Takes what the server says is going on and redraws from it.
  function apply(now) {
    const changed = !state.scan !== !now.last || (state.scan && now.last && state.scan.id !== now.last.id);
    state.scan = now.last;
    progress(now.running);
    home();
    if (changed || !state.rows.length) {
      showHome();
      state.rows = [];
      loadRows(0);
    }
  }

  async function refresh() {
    const reply = await call('state', {});
    if (reply.ok) apply(reply.state);
  }

  function pushed(kind, data) {
    state.heard = Date.now();
    if (kind === 'progress') return progress(data);
    if (kind === 'changed') return changedElsewhere();
    progress(null);
    if (kind === 'finished') return refresh();
    if (kind === 'cancelled') return tell(say('panel', 'cancelled'));
    if (kind === 'failed') return tell(say('panel', 'failed'), true);
  }

  // Somebody ignored a warning, or brought one back: what is on screen is redrawn.
  async function changedElsewhere() {
    const reply = await call('state', {});
    if (!reply.ok) return;
    state.scan = reply.state.last;
    home();
    loadRows(0);
    if (state.detail && !document.querySelector('.reason')) openDetail(state.detail.index, 0);
  }

  async function start(only) {
    const reply = await call('start', only ? { only } : {});
    if (!reply.ok) return problem(reply);
    state.heard = Date.now();
    progress({ id: reply.id, done: 0, total: 0, name: '' });
  }

  async function save(format) {
    if (!state.scan) return;
    const reply = await call('save', { id: state.scan.id, format });
    if (!reply.ok) return problem(reply);
    tell(reply.message);
  }

  async function open() {
    $('shell').hidden = false;
    state.shown = true;
    const reply = await call('open', {});
    $('panel').classList.toggle('locked', !reply.ok);
    if (!reply.ok) return problem(reply);
    state.text = reply.text;
    state.manage = reply.manage === true;
    state.lang = reply.lang;
    document.documentElement.lang = reply.lang;
    document.documentElement.dir = reply.rtl ? 'rtl' : 'ltr';
    $('versions').textContent = reply.versions;
    const picker = $('lang');
    empty(picker);
    for (const language of reply.languages) {
      const option = make('option', '', language.name);
      option.value = language.code;
      option.selected = language.code === reply.lang;
      picker.appendChild(option);
    }
    labels();
    state.rows = [];
    const shownBefore = state.detail;
    apply(reply.state);
    if (shownBefore && state.scan) openDetail(shownBefore.index, 0);

    const names = await call('names', {});
    if (names.ok) {
      const list = $('names');
      empty(list);
      for (const name of names.names) list.appendChild(make('option')).value = name;
    }
  }

  function close() {
    $('shell').hidden = true;
    state.shown = false;
    post('close', {});
  }

  $('scan-all').addEventListener('click', () => start(''));
  $('one-go').addEventListener('click', () => {
    const name = $('one-name').value.trim();
    if (name) start(name);
  });
  $('one-name').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') $('one-go').click();
  });
  $('cancel').addEventListener('click', () => call('cancel', {}));
  $('save-html').addEventListener('click', () => save('html'));
  $('save-json').addEventListener('click', () => save('json'));
  $('close').addEventListener('click', close);
  $('x').addEventListener('click', close);
  $('back').addEventListener('click', showHome);
  $('find').addEventListener('input', rows);
  $('more-rows').addEventListener('click', () => loadRows(state.page + 1));
  $('more-groups').addEventListener('click', () => state.detail && openDetail(state.detail.index, state.detail.page + 1));
  $('lang').addEventListener('change', () => {
    state.lang = $('lang').value;
    try {
      window.localStorage.setItem(LANG_KEY, state.lang);
    } catch (err) {
      // the choice lasts until the panel is closed
    }
    open();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.shown) close();
  });

  window.addEventListener('message', (event) => {
    const message = event.data;
    if (!message || typeof message !== 'object') return;
    if (message.type === 'show') open();
    else if (message.type === 'hide') {
      $('shell').hidden = true;
      state.shown = false;
    } else if (message.type === 'push') pushed(String(message.kind), message.data && typeof message.data === 'object' ? message.data : {});
  });

  // If the server's updates stop arriving while a scan runs, ask instead of waiting forever.
  setInterval(() => {
    if (state.shown && state.running && Date.now() - state.heard > 2500) {
      state.heard = Date.now();
      refresh();
    }
  }, 1000);
})();
