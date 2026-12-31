// Sends the summary to Discord from the console. One attempt, one retry, and a failure is
// only ever reported: it never stops or changes a scan. The address is never printed.
const https = require('https');
const webhook = require('../lib/webhook');

const TIMEOUT_MS = 8000;
const RETRY_AFTER_MS = 1500;

// Resolves to the HTTP status, or 0 when the request never got an answer.
function once(url, body, request) {
  return new Promise((resolve) => {
    const data = Buffer.from(JSON.stringify(body), 'utf8');
    const call = (request || https.request)(url, { method: 'POST', timeout: TIMEOUT_MS, headers: { 'Content-Type': 'application/json', 'Content-Length': data.length } }, (response) => {
      response.resume();
      response.on('end', () => resolve(response.statusCode || 0));
    });
    call.on('timeout', () => call.destroy(new Error('timeout')));
    call.on('error', () => resolve(0));
    call.end(data);
  });
}

// options.request and options.wait exist so the tests can stand in for the network.
async function deliver(url, body, options) {
  const given = options || {};
  if (!given.request && !webhook.target(url)) return { ok: false, reason: 'address' };
  let status = await once(url, body, given.request);
  if (webhook.retryable(status) && !(status >= 200 && status < 300)) {
    await new Promise((resolve) => setTimeout(resolve, given.wait === undefined ? RETRY_AFTER_MS : given.wait));
    status = await once(url, body, given.request);
  }
  return status >= 200 && status < 300 ? { ok: true } : { ok: false, reason: status ? 'HTTP ' + status : 'network' };
}

module.exports = { deliver };
