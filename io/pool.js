// Runs the engine on worker threads so a slow file cannot hold up the rest, and so a file that
// never finishes (a pattern stuck on hostile input) can be abandoned instead of hanging the scan.
const path = require('path');
const { Worker } = require('worker_threads');

const SCRIPT = path.join(__dirname, 'worker.js');
// A file gets its normal budget inside the engine. This is the hard stop for one that ignores it.
const STUCK_FACTOR = 20;

// script: the file each thread runs. Only the tests pass a different one.
function createPool(size, options, script) {
  const stuckMs = options.limits.fileBudgetMs * STUCK_FACTOR;
  const idle = [];
  const waiting = [];
  const slots = new Set();
  let closed = false;
  let crashes = 0;

  function spawn() {
    const slot = { worker: new Worker(script || SCRIPT, { workerData: options }), task: null, file: null, beat: 0 };
    slot.worker.on('message', (message) => {
      slot.beat = Date.now();
      if (message.file) {
        slot.file = message.file;
        return;
      }
      const task = slot.task;
      slot.task = slot.file = null;
      release(slot);
      task.resolve(message.result);
    });
    slot.worker.on('error', (err) => {
      const task = slot.task;
      slots.delete(slot);
      if (idle.includes(slot)) idle.splice(idle.indexOf(slot), 1);
      if (task) task.reject(err);
      if (closed) return;
      // a thread that died is replaced, unless they keep dying: then the scan cannot go on
      if (++crashes <= size + 5) release(spawn());
      else if (!slots.size) for (const left of waiting.splice(0)) left.reject(err);
    });
    slots.add(slot);
    return slot;
  }

  function release(slot) {
    const next = waiting.shift();
    if (next) assign(slot, next);
    else idle.push(slot);
  }

  function assign(slot, task) {
    slot.task = task;
    slot.file = null;
    slot.beat = Date.now();
    slot.worker.postMessage(task.given);
  }

  // Drops the file a worker is stuck on and runs the resource again without it.
  const watchdog = setInterval(() => {
    for (const slot of slots) {
      if (!slot.task || Date.now() - slot.beat < stuckMs) continue;
      const task = slot.task;
      slots.delete(slot);
      slot.worker.terminate();
      const stuck = task.given.files.find((f) => f.path === slot.file);
      if (stuck) {
        stuck.data = null;
        stuck.skipped = 'slow';
        assign(spawn(), task);
      } else {
        task.reject(new Error('The analysis of ' + task.given.name + ' stopped responding'));
      }
    }
  }, Math.min(200, stuckMs));
  watchdog.unref();

  for (let i = 0; i < size; i++) idle.push(spawn());

  return {
    size,
    run(given) {
      return new Promise((resolve, reject) => {
        const task = { given, resolve, reject };
        const slot = idle.pop();
        if (slot) assign(slot, task);
        else waiting.push(task);
      });
    },
    close() {
      if (closed) return Promise.resolve();
      closed = true;
      clearInterval(watchdog);
      // whoever is still waiting gets an empty answer instead of waiting for ever
      for (const task of waiting.splice(0)) task.resolve(null);
      for (const slot of slots) if (slot.task) slot.task.resolve(null);
      return Promise.all([...slots].map((slot) => slot.worker.terminate()));
    },
  };
}

module.exports = { createPool };
