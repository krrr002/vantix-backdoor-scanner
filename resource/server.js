// The FiveM side of Vantix Backdoor Scanner: the vscan command and what the panel asks for.
// Permission is checked here, on the server, for every single request. The panel is only a
// window: it never sends a path, only the id of a scan and which page of it to show.
const fs = require('fs');
const path = require('path');

const own = GetCurrentResourceName();
const root = path.normalize(GetResourcePath(own));
const load = (file) => require(path.join(root, file));

const engine = load('engine/index.js');
const i18n = load('lib/i18n.js');
const view = load('resource/view.js');
const { createService } = load('resource/service.js');

const ACE = 'vantix.scanner';
const ACE_MANAGE = 'vantix.scanner.manage';
const TAG = '[Vantix Backdoor Scanner] ';

function readConfig() {
  const file = path.join(root, 'config.json');
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    console.log(TAG + 'config.json could not be read and is being ignored: ' + err.message);
    return {};
  }
}

function resources() {
  const out = [];
  const total = GetNumResources();
  for (let i = 0; i < total; i++) {
    const name = GetResourceByFindIndex(i);
    if (name) out.push({ name, dir: GetResourcePath(name) });
  }
  return out;
}

const config = readConfig();
const defaultLang = i18n.pick(GetConvar('vantix_scanner_lang', '') || config.lang || GetConvar('locale', 'en'));

const service = createService({
  own,
  root,
  resources,
  config,
  defaultLang,
  later: (fn, ms) => setTimeout(fn, ms),
  log: (text) => console.log(TAG + text),
  post(url, body, done) {
    PerformHttpRequest(url, (status) => done(status), 'POST', JSON.stringify(body), { 'Content-Type': 'application/json' });
  },
  push(kind, data) {
    for (const id of service.watching()) {
      if (IsPlayerAceAllowed(id, ACE)) emitNet('vantix-backdoor-scanner:push', id, kind, data);
      else service.forget(id);
    }
  },
});

// Asked of the server on every request: what this player may do right now.
function who(player) {
  const allowed = Boolean(IsPlayerAceAllowed(player, ACE));
  return { id: player, allowed, manage: allowed && Boolean(IsPlayerAceAllowed(player, ACE_MANAGE)), name: GetPlayerName(player) || player };
}

function fromConsole(only) {
  const t = service.translator(defaultLang);
  const reply = service.start(only, (result) => {
    if (!result) return console.log(TAG + t('panel.failed'));
    for (const line of view.lines(result, t)) console.log(TAG + line);
    console.log(TAG + service.save(result.scanId, 'html', t).message);
  });
  console.log(TAG + (reply.ok ? t('panel.scanning') + '…' : t('panel.' + reply.error, reply.vars)));
}

RegisterCommand('vscan', (source, args) => {
  const only = args[0] ? String(args[0]) : null;
  if (source === 0) return fromConsole(only);
  const player = String(source);
  const caller = who(player);
  const reply = only ? service.call(caller, 'start', { only }) : service.call(caller, 'state', {});
  if (!reply.ok) return emitNet('chat:addMessage', source, { args: ['Vantix Backdoor Scanner', reply.message] });
  emitNet('vantix-backdoor-scanner:open', source);
}, false);

onNet('vantix-backdoor-scanner:call', (id, action, args) => {
  const source = global.source;
  if (typeof id !== 'number') return;
  const player = String(source);
  const reply = service.call(who(player), action, args);
  emitNet('vantix-backdoor-scanner:reply', source, id, reply);
});

on('playerDropped', () => service.forget(String(global.source)));
on('onResourceStop', (name) => {
  if (name === own) service.cancel();
});

console.log(TAG + engine.VERSION + ' · ' + service.translator(defaultLang)('panel.ready', { ace: ACE }));
