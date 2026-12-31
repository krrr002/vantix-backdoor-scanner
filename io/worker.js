// One analysis thread. It gets the files of a resource, runs the engine and sends back the result.
const { parentPort, workerData } = require('worker_threads');
const engine = require('../engine');

parentPort.on('message', (given) => {
  const options = engine.options(Object.assign({}, workerData, {
    onFile: (file) => parentPort.postMessage({ file }),
  }));
  const job = engine.createJob(given, options);
  job.step();
  parentPort.postMessage({ result: job.result });
});
