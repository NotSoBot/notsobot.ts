import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const api = require('../lib/api');
const i18n = require('../lib/utils/i18n');
const { jobWaitForResult, MAX_JOB_WAIT_TIME } = require('../lib/utils/tools');

test('a stalled status request times out even if it eventually returns a successful job', async (t) => {
  const job = {id: 'test', result: {}, status: 'started'};
  let started, finish;
  const fetching = new Promise((resolve) => { started = resolve; });
  t.mock.method(api, 'fetchJob', async (_context, _id, signal) => {
    started(signal);
    return new Promise((resolve) => { finish = resolve; });
  });
  const cancel = t.mock.method(api, 'deleteJob', async () => {});
  t.mock.method(i18n, 'getTranslator', async () => ({translate: (_key, values) => values.error}));
  // The first poll uses the library's real timer. Advance the deadline while that poll is outstanding.
  t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.now()});
  const waiting = jobWaitForResult({}, job, 1);
  t.mock.timers.tick(1);
  const signal = await fetching;
  const rejected = assert.rejects(waiting, /Timed out waiting for the job/);
  t.mock.timers.tick(MAX_JOB_WAIT_TIME);
  await rejected;
  assert.equal(signal.aborted, true);
  finish({...job, result: {response: {}}});
  assert.equal(cancel.mock.callCount(), 1);
});
