import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { setImmediate as flush } from 'node:timers/promises';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { Interaction } = require('detritus-client');
const api = require('../lib/api');
const i18n = require('../lib/utils/i18n');
const { Client: RestClient } = require('detritus-client-rest');
const { bindDownloadDelivery, withDownloadDeadline } = require('../lib/utils/downloaddeadline');
const { MAX_JOB_WAIT_TIME } = require('../lib/utils/tools');
const premium = require('../lib/utils/premium');
const users = require('../lib/stores/usersettings').default;
const Download = require('../lib/commands/interactions/slash/download').default;
const args = {url: 'https://example.com/media', mediaPosition: 0};
const queued = {id: 'test-job', status: 'started', result: {}};
const done = {...queued, status: 'finished', result: {response: {items: [{file: {
  value: 'YQ==', filename_safe_base: 'sound', filename: 'sound.wav',
  metadata: {mimetype: 'audio/wav', extension: 'wav', size: 1},
}}]}}};

function setup(t, fakeClock = true) {
  t.mock.method(premium, 'recordUserDownloadCount', () => 1);
  if (fakeClock) t.mock.timers.enable({apis: ['Date', 'setTimeout'], now: Date.now()});
  const translator = {language: 'en', translate: (key) => key};
  t.mock.method(i18n, 'getTranslator', async () => translator);
  t.mock.method(i18n, 'getCachedTranslator', () => translator);
  t.mock.method(users, 'getOrFetchByDiscordId', async () => null);
  const command = new Download();
  const interaction = {client: {}, userId: '123', responded: true, responseComponentsV2: true};
  const context = new Interaction.InteractionContext({}, interaction, command, command);
  context.metadata = {started: Date.now()};
  const cancel = t.mock.method(api, 'deleteJob', async () => {});
  context.editResponse = t.mock.fn(async () => {});
  context.editOrRespond = t.mock.fn(async () => {});
  return {context, cancel, run: () => command.run(context, args)};
}

test('slash download cancels a job created after timeout, without starting a poll', async (t) => {
  const {context, cancel, run} = setup(t);
  context.metadata.started -= MAX_JOB_WAIT_TIME - 10;
  let signal;
  const create = Promise.withResolvers();
  t.mock.method(api, 'utilitiesFetchMedia', (_ctx, options) => { signal = options.signal; return create.promise; });
  const poll = t.mock.method(api, 'fetchJob', async () => done);
  const result = run();
  t.mock.timers.tick(10);
  await result;
  assert.equal(signal.aborted, true);
  assert.equal(context.metadata.reason, 'job_timed_out');
  assert.equal(context.editResponse.mock.callCount(), 1);
  create.resolve(queued);
  await flush();
  assert.equal(cancel.mock.callCount(), 1);
  assert.equal(cancel.mock.calls[0].arguments[1], queued.id);
  assert.equal(poll.mock.callCount(), 0);
  assert.equal(context.editOrRespond.mock.callCount(), 0);
});

test('a stalled poll cannot deliver a result after the command times out', async (t) => {
  const {context, cancel, run} = setup(t);
  t.mock.method(api, 'utilitiesFetchMedia', async () => queued);
  const poll = Promise.withResolvers();
  const fetch = t.mock.method(api, 'fetchJob', () => poll.promise);
  const result = run();
  await flush();
  t.mock.timers.tick(500);
  await flush();
  assert.equal(fetch.mock.callCount(), 1);
  t.mock.timers.tick(MAX_JOB_WAIT_TIME - 500);
  await result;
  assert.equal(fetch.mock.calls[0].arguments[2].aborted, true);
  poll.resolve(done);
  await flush();
  assert.equal(context.metadata.jobState, 'timed_out');
  assert.equal(context.metadata.result, 'run_error');
  assert.equal(cancel.mock.callCount(), 1);
  assert.equal(context.editOrRespond.mock.callCount(), 1); // initial progress message
  assert.equal(context.editResponse.mock.callCount(), 1);
});

test('an in-flight media follow-up is aborted and late completion cannot delete the original or send an error', async (t) => {
  const {context, cancel, run} = setup(t, false);
  context.metadata.started -= MAX_JOB_WAIT_TIME - 1500;
  t.mock.method(api, 'utilitiesFetchMedia', async () => queued);
  t.mock.method(api, 'fetchJob', async () => done);
  const sending = Promise.withResolvers();
  const upload = Promise.withResolvers();
  const request = {method: 'POST', route: {path: '/webhooks/:id/:token'}, options: {}, send: () => upload.promise};
  context.createMessage = async () => {
    bindDownloadDelivery(request, {});
    sending.resolve();
    return request.send();
  };
  const deletions = t.mock.fn();
  context.deleteResponse = async () => {
    const request = {method: 'DELETE', route: {path: '/webhooks/:id/:token/messages/:id'}, options: {}, send: deletions};
    bindDownloadDelivery(request, {});
    return request.send();
  };
  const result = run();
  await sending.promise;
  assert.equal(request.options.signal?.aborted, false);
  await result;
  assert.equal(request.options.signal.aborted, true);
  upload.resolve({id: 'late'});
  await flush();
  assert.equal(context.metadata.replacedResponseId, undefined);
  assert.equal(deletions.mock.callCount(), 0);
  assert.equal(context.editOrRespond.mock.callCount(), 1);
  assert.equal(context.editResponse.mock.callCount(), 1);
  assert.equal(cancel.mock.callCount(), 1);
  assert.equal(context.metadata.jobState, 'timed_out');
});

test('a completed download stays successful after the deadline passes', async (t) => {
  const {context, cancel, run} = setup(t);
  t.mock.method(api, 'utilitiesFetchMedia', async () => done);
  context.createMessage = t.mock.fn(async () => ({id: 'result'}));
  context.deleteResponse = t.mock.fn(async () => {});
  await run();
  t.mock.timers.tick(MAX_JOB_WAIT_TIME);
  assert.equal(context.createMessage.mock.callCount(), 1);
  assert.equal(context.deleteResponse.mock.callCount(), 1);
  assert.equal(context.metadata.replacedResponseId, 'result');
  assert.equal(context.metadata.reason, undefined);
  assert.equal(context.editResponse.mock.callCount(), 0);
  assert.equal(cancel.mock.callCount(), 0);
});

test('a timeout notice stuck in a Discord bucket expires before it can send', async (t) => {
  const {context, run} = setup(t);
  context.metadata.started -= MAX_JOB_WAIT_TIME;
  const create = t.mock.method(api, 'utilitiesFetchMedia', async () => queued);
  const write = t.mock.fn();
  const request = {method: 'PATCH', route: {path: '/webhooks/:id/:token/messages/:id'}, options: {}, send: write};
  context.editResponse = t.mock.fn(async () => {
    bindDownloadDelivery(request, {});
    return new Promise(() => {});
  });
  const result = run();
  await flush();
  assert.equal(request.options.signal.aborted, false);
  t.mock.timers.tick(3000);
  await result;
  await assert.rejects(request.send(), /Download timed out/);
  assert.equal(write.mock.callCount(), 0);
  assert.equal(create.mock.callCount(), 0);
  assert.equal(context.editResponse.mock.callCount(), 1);
});

test('deadline closes an outstanding Discord attachment PUT at the transport', {timeout: 5000}, async (t) => {
  const received = Promise.withResolvers();
  const closed = Promise.withResolvers();
  const server = createServer((req, res) => {
    assert.equal(req.method, 'PUT');
    res.once('close', closed.resolve);
    received.resolve();
    // Keep the request outstanding as a stalled attachment server would.
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  const client = new RestClient();
  client.on('request', ({request, restRequest}) => bindDownloadDelivery(request, restRequest));
  const result = withDownloadDeadline(Date.now() + 1000, () => client.put({
    body: Buffer.from('media'), jsonify: false, url: `http://127.0.0.1:${server.address().port}/attachment`,
  }));
  const timeout = assert.rejects(result, /Download timed out/);
  await received.promise;
  await timeout;
  await closed.promise;
});

test('the normal error handler gets only the time left from command start', async (t) => {
  const {context} = setup(t);
  context.metadata.started -= MAX_JOB_WAIT_TIME - 20;
  const blocked = Promise.withResolvers();
  const lateReply = t.mock.fn();
  t.mock.method(Object.getPrototypeOf(Download.prototype), 'onRunError', async () => {
    await blocked.promise;
    const request = {method: 'PATCH', options: {}, route: {path: '/webhooks/:id/:token/messages/:id'}, send: lateReply};
    bindDownloadDelivery(request, {});
    return request.send();
  });
  const handling = context.command.onRunError(context, args, new Error('job failed'));
  t.mock.timers.tick(20);
  await handling;
  blocked.resolve();
  await flush();
  assert.equal(lateReply.mock.callCount(), 0);
  assert.equal(context.editResponse.mock.callCount(), 1);
  assert.equal(context.metadata.reason, 'job_timed_out');
});
