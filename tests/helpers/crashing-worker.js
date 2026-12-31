// Stands in for the real analysis thread: it dies on a resource called "bomb".
const { parentPort } = require('worker_threads');

parentPort.on('message', (given) => {
  if (given.name === 'bomb') throw new Error('boom');
  parentPort.postMessage({ result: { name: given.name } });
});
