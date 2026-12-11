import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {prepareFiles} = require('../lib/utils/tools.js');
const {UserError} = require('../lib/utils/errors.js');
const {CamelCaseToSnakeCase} = require('detritus-client-rest/lib/utils');
const MiB = 1024 * 1024;

function destination(limit, modifySlots = () => {}) {
  const requests = [], uploads = [];
  const context = {
    userId: 'user', channelId: 'destination', inDm: true, interaction: {isBotPresent: true}, maxAttachmentSize: limit,
    rest: {async createChannelAttachments(id, {files}) {
      requests.push({id, files});
      const attachments = new Map(files.toReversed().map(({id, filename}) => [filename, {
        id: String(id), uploadFilename: 'uploaded/' + filename,
        async upload(value) { uploads.push({id, value}); },
      }]));
      modifySlots(attachments);
      return {attachments};
    }},
  };
  return {context, requests, uploads};
}

test('small uploads stay inline; oversized UTF-8 text, blobs, and streams fail before any upload', async () => {
  const {context, requests} = destination(10);
  const options = {file: {filename: 'note', value: 'éé'}};
  await prepareFiles(context, options);
  assert.equal(options.files[0].value, 'éé');
  assert.equal(options.file, undefined);
  for (const value of ['é'.repeat(6), new Blob(['x'.repeat(11)]), Readable.from(['123456', '78901'])]) {
    await assert.rejects(prepareFiles(context, {file: {value}}), UserError);
  }
  assert.deepEqual(requests, []);
});

test('combined request size and destination limit independently trigger separate uploads with exact sizes and filenames', async () => {
  for (const [limit, buffer] of [[10 * MiB, Buffer.alloc(6 * MiB)], [100 * MiB, Buffer.alloc(12 * MiB)]]) {
    const {context, requests, uploads} = destination(limit);
    const options = {
      attachments: [{id: '123456789', filename: 'keep.jpg'}, {id: 7, description: 'explicit alt'}],
      files: [{key: 'files[7]', filename: 'one.bin', value: buffer, hasSpoiler: true}, {filename: 'two.bin', value: buffer}],
    };
    await prepareFiles(context, options);
    assert.deepEqual(requests, [{id: 'destination', files: [
      {id: 7, filename: 'SPOILER_one.bin', fileSize: buffer.length}, {id: 1, filename: 'two.bin', fileSize: buffer.length},
    ]}]);
    assert.deepEqual(uploads.map(x => x.id), [7, 1]);
    assert.deepEqual(options.attachments.map(x => [x.id, x.uploadedFilename]), [
      ['123456789', undefined], [7, 'uploaded/SPOILER_one.bin'], [1, 'uploaded/two.bin'],
    ]);
    assert.equal(options.attachments[1].description, 'explicit alt');
    const [body, multipart] = CamelCaseToSnakeCase.MessageEdit(options);
    assert.deepEqual(multipart, []);
    assert.equal(body.attachments[1].uploaded_filename, 'uploaded/SPOILER_one.bin');
    await prepareFiles(context, options);
    assert.equal(requests.length, 1);
  }
});

test('missing upload slots and a failed PUT leave a retryable message with all of its files', async () => {
  for (const modify of [
    slots => slots.delete('b'),
    slots => {slots.get('b').upload = async () => {throw new Error('PUT failed');};},
  ]) {
    const options = {attachments: [{id: 'old'}], files: [
      {filename: 'a', value: 'ééé'}, {filename: 'b', value: new Uint8Array(4)},
    ]};
    const {context} = destination(10, modify);
    await assert.rejects(prepareFiles(context, options));
    assert.equal(options.files.length, 2);
    assert.deepEqual(options.attachments, [{id: 'old'}]);
    const retry = destination(10);
    await prepareFiles(retry.context, options);
    assert.deepEqual(retry.requests[0].files.map(f => f.fileSize), [6, 4]);
  }
});
