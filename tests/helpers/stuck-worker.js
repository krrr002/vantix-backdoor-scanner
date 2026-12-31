// Stands in for the real analysis thread: it never finishes a file called stuck.lua.
const { parentPort } = require('worker_threads');

parentPort.on('message', (given) => {
  for (const file of given.files) {
    parentPort.postMessage({ file: file.path });
    if (file.path === 'stuck.lua' && file.data) for (;;);
  }
  parentPort.postMessage({ result: { name: given.name, skipped: given.files.filter((f) => f.skipped).map((f) => f.path + ':' + f.skipped) } });
});
