import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { Structures } = require('detritus-client');
const { INTERACTION_TIMEOUT, MessageFlags } = require('detritus-client/lib/constants');
const { guardInteractionResponses } = require('../lib/utils/interactiondeadline.js');
const { InteractionExpiredError } = require('../lib/utils/errors.js');

guardInteractionResponses();
guardInteractionResponses(); // hot reload

function interaction(age) {
  const calls = [];
  const message = {channelId: 'channel', id: 'reply', canEdit: true, fromMe: true, hasFlagEphemeral: false,
    edit: async (options) => { calls.push(['channel', options]); return message; }};
  const ctx = {
    id: ((BigInt(Date.now() - age) - 1420070400000n) << 22n).toString(), channelId: 'channel',
    responseId: message.id, responseMessageId: message.id, isBotPresent: true,
    client: {messages: new Map([[message.id, message]]), rest: {editWebhookTokenMessage: async () => { calls.push(['webhook']); return message; }}},
    trackResponseMessage: (value) => assert.equal(value, message),
  };
  const edit = (id = '@original', options = {}) => Structures.Interaction.prototype.editMessage.call(ctx, id, options);
  return {calls, ctx, message, edit};
}

test('a live interaction edits through its webhook and an expired public reply through its channel', async () => {
  const fresh = interaction(10000);
  assert.equal(await fresh.edit(), fresh.message);
  assert.deepEqual(fresh.calls, [['webhook']]);
  const late = interaction(INTERACTION_TIMEOUT + 1000);
  const options = {content: 'finished', allowedMentions: {parse: []}};
  assert.equal(await late.edit('@original', options), late.message);
  assert.deepEqual(late.calls, [['channel', options]]);
});

test('expired private, deleted, inaccessible and unrelated replies never send an edit', async () => {
  for (const change of [
    ({message}) => { message.hasFlagEphemeral = true; },
    ({ctx}) => { ctx.responseDeleted = true; },
    ({ctx}) => { ctx.isBotPresent = false; },
    ({ctx}) => ctx.client.messages.clear(),
    ({message}) => { message.fromMe = false; },
  ]) {
    const late = interaction(INTERACTION_TIMEOUT);
    change(late);
    await assert.rejects(late.edit(), InteractionExpiredError);
    assert.deepEqual(late.calls, []);
  }
  const late = interaction(INTERACTION_TIMEOUT);
  await assert.rejects(late.edit('other'), InteractionExpiredError);
  await assert.rejects(late.edit('@original', {flags: MessageFlags.EPHEMERAL}), InteractionExpiredError);
  assert.deepEqual(late.calls, []);
});

const { Components } = require('detritus-client/lib/utils');
const { CamelCaseToSnakeCase } = require('detritus-client-rest/lib/utils');

function captureWebhook(ctx, message) {
  let edit;
  ctx.client.rest.editWebhookTokenMessage = async (_app, _token, _id, options) => {
    edit = options;
    return message;
  };
  return () => ({options: edit, body: JSON.parse(JSON.stringify(CamelCaseToSnakeCase.MessageEdit(edit)[0]))});
}

test('an @original edit uses the V2 status of the completed acknowledgement and keeps its controls and files', async () => {
  const {ctx, message, edit} = interaction(5000);
  const sent = captureWebhook(ctx, message);
  let finish;
  ctx._responding = new Promise(resolve => { finish = resolve; });
  const run = () => {};
  const layout = new Components({timeout: 12345, run});
  const row = layout.createActionRow();
  row.createButton({customId: 'again', label: 'Again', run});
  const options = {
    content: 'Finished', embed: {title: 'Result', description: 'Two matches'}, components: layout,
    files: [{filename: 'results.txt', value: 'one, two'}], allowedMentions: {parse: []},
  };
  const pending = edit('@original', options);
  ctx.responseComponentsV2 = true;
  ctx._responding = undefined;
  finish();
  await pending;
  const {options: normalized, body} = sent();
  assert.equal('content' in body, false);
  assert.equal('embeds' in body, false);
  assert.equal(body.flags & MessageFlags.IS_COMPONENTS_V2, MessageFlags.IS_COMPONENTS_V2);
  assert.deepEqual(body.components.map(x => x.type), [10, 17, 13, 1]);
  assert.equal(body.components[0].content, 'Finished');
  assert.match(JSON.stringify(body.components[1]), /Two matches/);
  assert.equal(body.components[2].file.url, 'attachment://results.txt');
  assert.deepEqual(body.allowed_mentions, {parse: []});
  assert.equal(normalized.components.components.at(-1), row);
  assert.equal(normalized.components.run, run);
  assert.equal(normalized.components.timeout, layout.timeout);
  assert.deepEqual(layout.components, [row]);
});

test('switching to V2 clears legacy fields on the wire, and the original flag is scoped to the edited message', async () => {
  const {ctx, message, edit} = interaction(1000);
  const sent = captureWebhook(ctx, message);
  const layout = new Components().addTextDisplay({content: 'Result'});
  await edit('@original', {components: layout, content: '', embeds: []});
  assert.equal(sent().body.content, null);
  assert.deepEqual(sent().body.embeds, []);
  ctx.responseComponentsV2 = true;
  await edit('followup', {content: 'Normal text'});
  assert.deepEqual(sent().body, {content: 'Normal text'});
  ctx.client.messages.set('followup', {hasFlagComponentsV2: true});
  await edit('followup', {content: 'Updated'});
  assert.equal(sent().body.components[0].content, 'Updated');
  assert.equal('content' in sent().body, false);
});

test('the V2 edit guard leaves native attachment layouts intact', async () => {
  const {ctx, message, edit} = interaction(1000);
  ctx.responseComponentsV2 = true;
  const sent = captureWebhook(ctx, message);
  const layout = new Components().addFile({file: {url: 'attachment://reply.txt'}});
  await edit('@original', {components: layout, file: {filename: 'reply.txt', value: 'a'}});
  assert.equal(sent().options.components, layout);
  assert.equal(sent().body.components.length, 1);
});

test('a component click on a V2 reply converts its initial update and a fresh response stays independent', async () => {
  const {InteractionCallbackTypes} = require('detritus-client/lib/constants');
  for (const type of [InteractionCallbackTypes.UPDATE_MESSAGE, InteractionCallbackTypes.CHANNEL_MESSAGE_WITH_SOURCE]) {
    const {ctx} = interaction(100);
    ctx.isFromMessageComponent = true;
    ctx.message = {id: 'clicked', hasFlagComponentsV2: true};
    let response;
    ctx.client.rest.createInteractionResponse = async (_id, _token, options, data) => {
      response = typeof options === 'number' ? data : options.data;
    };
    await Structures.Interaction.prototype.createResponse.call(ctx, type, {content: 'Done'});
    const body = JSON.parse(JSON.stringify(CamelCaseToSnakeCase.MessageEdit(response)[0]));
    if (type === InteractionCallbackTypes.UPDATE_MESSAGE) {
      assert.equal(body.components[0].content, 'Done');
      assert.equal('content' in body, false);
    } else {
      assert.deepEqual(body, {content: 'Done'});
    }
  }
});

test('a stale V2 flag recovers only from the matching Discord validation error', async () => {
  for (const [code, recover] of [['MESSAGE_CANNOT_USE_LEGACY_FIELDS_WITH_COMPONENTS_V2', true], ['OTHER_VALIDATION', false]]) {
    const {ctx, edit, message} = interaction(1000);
    const error = Object.assign(new Error('invalid form body'), {code: 50035, errors: {content: {_errors: [{code}]}}});
    const sent = [];
    ctx.client.rest.editWebhookTokenMessage = async (_app, _token, _id, options) => {
      sent.push(JSON.parse(JSON.stringify(CamelCaseToSnakeCase.MessageEdit(options)[0])));
      if (sent.length === 1) throw error;
      return message;
    };
    if (recover) {
      await edit('@original', {content: 'Finished'});
      assert.equal(sent.length, 2);
      assert.equal(sent[1].components[0].content, 'Finished');
      assert.equal('content' in sent[1], false);
    } else {
      await assert.rejects(edit('@original', {content: 'Finished'}), error);
      assert.equal(sent.length, 1);
    }
  }
});
