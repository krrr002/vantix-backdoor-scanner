// Opens the in-game panel in an ordinary browser, talking to the real service over a folder
// of resources. For working on the panel without starting the game:
//   node tests/panel/serve.js [resources folder] [port]
// Add ?deny=1 to the address to see what a player without permission gets, and ?view=1 for
// one who may look but not ignore warnings. What it remembers goes to a temporary folder.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const disk = require('../../io/disk');
const { createService } = require('../../resource/service');

const root = path.resolve(__dirname, '..', '..');
const folder = path.resolve(process.argv[2] || path.join(root, '..', '..'));
const port = Number(process.argv[3]) || 5187;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const UI = ['index.html', 'style.css', 'app.js'];

const streams = new Set();
const service = createService({
  own: 'vantix-backdoor-scanner',
  root,
  resources: () => disk.locate(folder).resources.map((r) => ({ name: r.name, dir: r.dir })),
  config: { dataDir: path.join(os.tmpdir(), 'vantix-backdoor-scanner-panel-data') },
  defaultLang: process.env.VSCAN_LANG || 'en',
  later: (fn, ms) => setTimeout(fn, ms),
  log: (text) => console.log(text),
  push(kind, data) {
    for (const stream of streams) stream.write('data: ' + JSON.stringify({ type: 'push', kind, data }) + '\n\n');
  },
});

const HARNESS = `<!doctype html>
<meta charset="utf-8">
<title>Vantix Backdoor Scanner panel</title>
<style>
  html, body { margin: 0; height: 100%; }
  body { background: linear-gradient(135deg, #ff3d8b, #ffb300 55%, #23d18b); font: 14px system-ui; }
  iframe { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; }
  button { position: fixed; left: 12px; top: 12px; }
</style>
<button id="open">/vscan</button>
<iframe id="nui"></iframe>
<script>
  const frame = document.getElementById('nui');
  const send = (message) => frame.contentWindow.postMessage(message, '*');
  frame.addEventListener('load', () => send({ type: 'show' }));
  frame.src = '/ui/index.html' + location.search;
  document.getElementById('open').addEventListener('click', () => send({ type: 'show' }));
  new EventSource('/events').onmessage = (event) => send(JSON.parse(event.data));
</script>`;

function body(request) {
  return new Promise((resolve) => {
    let text = '';
    request.on('data', (chunk) => {
      text += chunk;
    });
    request.on('end', () => {
      try {
        resolve(JSON.parse(text || '{}'));
      } catch (err) {
        resolve({});
      }
    });
  });
}

http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const json = (value) => {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(value));
  };
  if (request.method === 'POST' && url.pathname === '/call') {
    const sent = await body(request);
    const denied = /[?&]deny=1/.test(request.headers.referer || '');
    const viewer = /[?&]view=1/.test(request.headers.referer || '');
    return json(service.call({ id: 'browser', allowed: !denied, manage: !denied && !viewer, name: 'Admin' }, sent.action, sent.args));
  }
  if (request.method === 'POST' && url.pathname === '/close') return json({});
  if (url.pathname === '/events') {
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    streams.add(response);
    request.on('close', () => streams.delete(response));
    return undefined;
  }
  if (url.pathname === '/') {
    response.writeHead(200, { 'Content-Type': TYPES['.html'] });
    return response.end(HARNESS);
  }
  const name = url.pathname.replace(/^\/ui\//, '');
  if (url.pathname.startsWith('/ui/') && UI.includes(name)) {
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(name)], 'Cache-Control': 'no-store' });
    return response.end(fs.readFileSync(path.join(root, 'resource', 'ui', name)));
  }
  response.writeHead(404);
  return response.end();
}).listen(port, '127.0.0.1', () => console.log('Panel on http://localhost:' + port + ' over ' + folder));
