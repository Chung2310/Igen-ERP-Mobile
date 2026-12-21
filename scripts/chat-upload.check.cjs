const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function loadModule(filename, dependencies = {}, globals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', filename), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exports = {};
  vm.runInNewContext(output.outputText, {
    exports, Error, ...globals,
    require: (name) => {
      if (!(name in dependencies)) throw new Error(`Unexpected import: ${name}`);
      return dependencies[name];
    },
  });
  return exports;
}

const policy = loadModule('src/features/resourceUploadLimits.ts');
class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
function loadChat({ allowances = policy.DEFAULT_RESOURCE_UPLOAD_LIMITS, statSize = 0, base64 = 'QQ==', fetch, apiRequest } = {}) {
  const calls = [];
  const api = loadModule('src/features/chat/chatApi.ts', {
    'expo-file-system': { File: class { exists = true; size = statSize; async base64() { return base64; } } },
    '@/core/network/apiClient': { ApiError, apiRequest: apiRequest || (async (url, options) => {
      calls.push({ url, options });
      return { url: 'https://example.test/file', uploadToken: 'token' };
    }) },
    '@/features/resourcesApi': { getResourceUploadLimits: async () => allowances },
    '@/features/resourceUploadLimits': policy,
  }, { fetch: fetch || (async () => { throw new Error('URI unsupported'); }) });
  return { api, calls };
}

test('chat uses the backend allowances without imposing a separate 25 MB limit', async () => {
  const { api } = loadChat();
  const limits = await api.getChatUploadLimits();
  assert.equal(limits.image, 10 * 1024 ** 2);
  assert.equal(limits.raw, 10 * 1024 ** 2);
  assert.equal(limits.video, 100 * 1024 ** 2);
});

test('oversized images, documents and videos are rejected before reading/uploading', async () => {
  let reads = 0;
  const { api, calls } = loadChat({ fetch: async () => { reads++; throw new Error('Must not read'); } });
  for (const [name, size] of [['photo.jpg', 11], ['report.pdf', 11], ['archive.zip', 11], ['clip.mp4', 101]]) {
    await assert.rejects(api.uploadChatAttachment({ uri: 'file:///test', name, size: size * 1024 ** 2 }), (error) => {
      assert.ok(error instanceof api.ChatUploadSizeError);
      assert.ok(error.message.includes(name));
      assert.doesNotMatch(error.message, /cloudinary|relay|tài khoản|lưu trữ/i);
      return true;
    });
  }
  assert.equal(reads, 0);
  assert.equal(calls.length, 0);
});

test('checks file stat when picker omits the size', async () => {
  const { api, calls } = loadChat({ statSize: 11 * 1024 ** 2 });
  await assert.rejects(api.uploadChatAttachment({ uri: 'file:///test', name: 'report.pdf' }), api.ChatUploadSizeError);
  assert.equal(calls.length, 0);
});

test('oversized blobs are not swallowed by the native-read fallback', async () => {
  const { api, calls } = loadChat({ fetch: async () => ({ ok: true, blob: async () => ({ size: 11 * 1024 ** 2 }) }) });
  await assert.rejects(api.uploadChatAttachment({ uri: 'file:///test', name: 'photo.png' }), api.ChatUploadSizeError);
  assert.equal(calls.length, 0);
});

test('checks decoded size of inline and fallback base64 data including padding', async () => {
  const allowances = { image: 2, video: 2, raw: 2 };
  const { api, calls } = loadChat({ allowances, base64: 'QUJD' });
  await assert.rejects(api.uploadChatAttachment({ uri: 'data:application/pdf;base64,QUJD', name: 'report.pdf' }), api.ChatUploadSizeError);
  await assert.rejects(api.uploadChatAttachment({ uri: 'file:///test', name: 'report.pdf', size: 1 }), api.ChatUploadSizeError);
  const result = await api.uploadChatAttachment({ uri: 'data:application/pdf;base64,QUI=', name: 'report.pdf' });
  assert.equal(result.size, 2);
  assert.equal(calls.length, 1);
});

test('sends valid attachments with actual size, normalized MIME and upload token', async () => {
  const { api, calls } = loadChat({ base64: 'QUI=' });
  const result = await api.uploadChatAttachment({ uri: 'file:///voice', name: 'voice.m4a', mimeType: 'audio/m4a', size: 1 });
  assert.equal(result.type, 'audio/mp4');
  assert.equal(result.size, 2);
  assert.equal(result.uploadToken, 'token');
  assert.equal(calls[0].options.body.sourceType, 'chat.attachment');
  assert.equal(calls[0].options.body.size, 2);
});

test('backend size errors retain the filename and readable maximum', async () => {
  const { api } = loadChat({ apiRequest: async () => { throw new ApiError('Dung lượng tối đa là 5 MB.', 413); } });
  await assert.rejects(api.uploadChatAttachment({ uri: 'file:///test', name: 'report.pdf' }), (error) => {
    assert.ok(error instanceof api.ChatUploadSizeError);
    assert.match(error.message, /report.pdf/);
    assert.match(error.message, /5 MB/);
    return true;
  });
});
