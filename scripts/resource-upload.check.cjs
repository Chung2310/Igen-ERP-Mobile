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
    exports, Error, URLSearchParams, ...globals,
    require: (name) => {
      if (!(name in dependencies)) throw new Error(`Unexpected import: ${name}`);
      return dependencies[name];
    },
  });
  return exports;
}

const policy = loadModule('src/features/resourceUploadLimits.ts');
const limits = policy.DEFAULT_RESOURCE_UPLOAD_LIMITS;
class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

function resourceApi(apiRequest, globals) {
  return loadModule('src/features/resourcesApi.ts', {
    '@/core/network/apiClient': { apiRequest, ApiError },
    './resourceUploadLimits': policy,
  }, globals);
}

test('allows the exact limit and rejects one byte over it by file type', () => {
  for (const name of ['photo.PNG', 'document.pdf', 'archive.zip', 'clip.MP4']) {
    const max = name.endsWith('MP4') ? limits.video : limits.raw;
    assert.doesNotThrow(() => policy.checkResourceUploadSize({ name, size: max }, limits));
    assert.throws(() => policy.checkResourceUploadSize({ name, size: max + 1 }, limits), policy.ResourceUploadSizeError);
  }
});

test('uses server allowances and shows the filename, actual size and maximum', () => {
  assert.throws(() => policy.checkResourceUploadSize({ name: 'Bao cao.pdf', size: 15 * 1024 ** 2 }, limits), (error) => {
    assert.match(error.message, /Bao cao.pdf/);
    assert.match(error.message, /15 MB/);
    assert.match(error.message, /10 MB/);
    return true;
  });
  assert.doesNotThrow(() => policy.checkResourceUploadSize({ name: 'Bao cao.pdf', size: 15 * 1024 ** 2 }, { ...limits, image: 20 * 1024 ** 2 }));
});

test('uses backend metadata, with fallback only for older ERP endpoints', async () => {
  const api = resourceApi(async () => ({ limits: { image: 12, video: 34, raw: 56 } }));
  assert.equal((await api.getResourceUploadLimits()).raw, 56);
  const oldApi = resourceApi(async () => { throw new ApiError('Not found', 404); });
  assert.equal((await oldApi.getResourceUploadLimits()).raw, limits.raw);
  const brokenApi = resourceApi(async () => { throw new ApiError('Unavailable', 503); });
  await assert.rejects(brokenApi.getResourceUploadLimits(), /Unavailable/);
  const malformedApi = resourceApi(async () => ({ limits: { image: -1, video: 10, raw: 20 } }));
  await assert.rejects(malformedApi.getResourceUploadLimits(), /giới hạn/);
});

test('rejects known oversized files before reading the device or uploading', async () => {
  const api = resourceApi(async () => { throw new Error('Must not upload'); }, {
    fetch: async () => { throw new Error('Must not read'); },
  });
  await assert.rejects(api.uploadResourceFile({ name: 'large.pdf', size: limits.raw + 1 }, null, null, undefined, limits), policy.ResourceUploadSizeError);
});

test('checks actual blob size when picker metadata is missing', async () => {
  const api = resourceApi(async () => { throw new Error('Must not upload'); }, {
    fetch: async () => ({ ok: true, blob: async () => ({ size: limits.raw + 1 }) }),
    FileReader: class { constructor() { throw new Error('Must not encode oversized blob'); } },
  });
  await assert.rejects(api.uploadResourceFile({ name: 'large.pdf' }, null, null, undefined, limits), policy.ResourceUploadSizeError);
});

test('uploads valid files with metadata and preserves provider size messages', async () => {
  class Reader {
    readAsDataURL() { queueMicrotask(() => { this.result = 'data:application/pdf;base64,QQ=='; this.onload(); this.onloadend(); }); }
  }
  const calls = [];
  let rejectUpload = false;
  const api = resourceApi(async (url, options) => {
    calls.push({ url, options });
    if (url === '/media/upload') {
      if (rejectUpload) throw new ApiError('Dung lượng tối đa là 5 MB.', 413);
      return { url: 'https://example.test/file' };
    }
    return { item: { _id: 'saved' } };
  }, { fetch: async () => ({ ok: true, blob: async () => ({ size: 1 }) }), FileReader: Reader });
  const asset = { name: 'report.pdf', size: 1, mimeType: 'application/pdf' };
  assert.equal((await api.uploadResourceFile(asset, null, null, undefined, limits))._id, 'saved');
  assert.equal(calls[0].options.body.fileName, asset.name);
  assert.equal(calls[0].options.body.size, 1);
  rejectUpload = true;
  await assert.rejects(api.uploadResourceFile(asset, null, null, undefined, limits), (error) => {
    assert.ok(error instanceof policy.ResourceUploadSizeError);
    assert.match(error.message, /report.pdf/);
    assert.match(error.message, /5 MB/);
    return true;
  });
});

test('keeps real cancellation working during file conversion', async () => {
  const controller = new AbortController();
  class Reader {
    readAsDataURL() { queueMicrotask(() => controller.abort()); }
    abort() { this.onabort(); this.onloadend(); }
  }
  const api = resourceApi(async () => { throw new Error('Must not upload'); }, {
    fetch: async () => ({ ok: true, blob: async () => ({ size: 1 }) }), FileReader: Reader,
  });
  await assert.rejects(api.uploadResourceFile({ name: 'report.pdf', size: 1 }, null, null, controller.signal, limits), { name: 'AbortError' });
});
