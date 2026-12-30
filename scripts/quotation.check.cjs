const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(name, apiRequest) {
  const source = fs.readFileSync(path.join(__dirname, '../src/features/quotation', name + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, id => {
    if (id === './exportMonitor') return load('exportMonitor');
    assert.equal(id, '@/core/network/apiClient');
    return { apiRequest };
  });
  return exports;
}

const { copyChanges } = load('quoteProducts');
const scope = { companyCode: 'A&B', branchId: 'branch' };
const quote = { _id: 'a/b', updatedAt: 'version', lines: [{ name: 'A' }, { name: 'A' }] };

test('edits use original line numbers even after removing a duplicate', () => {
  const result = copyChanges(quote, {
    0: { remove: true, quantity: '3' }, 1: { quantity: '1.5', unitPrice: '0', note: ' new ' },
  });
  assert.deepEqual(result, {
    removeProducts: [{ product: '1' }],
    productEdits: [{ product: '2', quantity: 1.5, unitPrice: 0, note: 'new' }],
  });
});

test('customer copies omit quantities and support clearing a note', () => {
  assert.deepEqual(copyChanges({ ...quote, kind: 'customer' }, { 1: { note: '', quantity: '5' } }),
    { productEdits: [{ product: '2', note: '' }] });
  assert.deepEqual(copyChanges(quote, { 0: { quantity: '', unitPrice: '' } }), {});
});

test('invalid changes and removing every product are rejected', () => {
  for (const row of [{ quantity: '0' }, { quantity: '1000001' }, { unitPrice: '-1' }, { unitPrice: 'NaN' }]) {
    assert.throws(() => copyChanges(quote, { 0: row }));
  }
  const removeAll = { 0: { remove: true }, 1: { remove: true } };
  assert.throws(() => copyChanges(quote, removeAll));
  assert.equal(copyChanges({ ...quote, missingProducts: ['B'] }, removeAll).removeProducts.length, 2);
});

test('clone preview rejects stale and missing reviews', async () => {
  const review = { version: 'price-version' };
  for (const response of [{ quote }, { quote: { ...quote, updatedAt: 'new' }, cloneReview: review }]) {
    const api = load('quotationApi', async () => response);
    await assert.rejects(api.reviewClone(scope, quote), /thay đổi/);
  }
  const api = load('quotationApi', async (url, options) => {
    assert.equal(url, '/quotation/quotes/a%2Fb?clonePreview=1&companyCode=A%26B');
    assert.equal(options.headers['x-branch-id'], scope.branchId);
    return { quote, cloneReview: review };
  });
  assert.equal(await api.reviewClone(scope, quote), review);
});

test('clone, remove and return actions retain branch and document version', async () => {
  const requests = [];
  const api = load('quotationApi', async (url, options) => {
    requests.push([url, options]);
    return { quote };
  });
  const payload = { idempotencyKey: 'key', priceVersion: 'version', shippingFee: 0 };
  await api.cloneQuote(scope, quote, payload);
  await api.cloneQuote(scope, { ...quote, kind: 'customer' }, payload);
  await api.returnToDraft(scope, quote);
  const removal = { customerProduct: { remove: { index: 0, missingName: 'B' } } };
  await api.updateQuote(scope, quote, removal);
  assert.deepEqual(requests.map(([url]) => url), [
    '/quotation/quotes/a%2Fb/clone?companyCode=A%26B',
    '/quotation/customer-quotes/a%2Fb/clone?companyCode=A%26B',
    '/quotation/quotes/a%2Fb/return-to-draft?companyCode=A%26B',
    '/quotation/quotes/a%2Fb?companyCode=A%26B',
  ]);
  for (const [, opts] of requests) {
    assert.equal(opts.headers['If-Unmodified-Since'], quote.updatedAt);
    assert.equal(opts.headers['x-branch-id'], scope.branchId);
  }
  assert.equal(requests[0][1].body, payload);
  assert.equal(requests[3][1].body, removal);
});

test('direct estimates preserve selected catalog version, quantity and note', async () => {
  const body = { items: [{ catalogItemId: 'a', quantity: 2, note: 'Test', catalogUpdatedAt: 'v1' }] };
  const api = load('quotationApi', async (url, options) => {
    assert.equal(url, '/quotation/quotes/direct?companyCode=A%26B');
    assert.equal(options.method, 'POST');
    assert.equal(options.body, body);
    assert.equal(options.headers['x-branch-id'], scope.branchId);
    return { quote };
  });
  assert.equal(await api.createDirectEstimate(scope, body), quote);
});

test('all pages of active products are available for selection', async () => {
  const api = load('quotationApi', async url => {
    const page = Number(new URL(url, 'https://example.org').searchParams.get('page'));
    return { items: [page], nextPage: page === 1 ? 2 : null };
  });
  assert.deepEqual(await api.loadCatalog(scope), [1, 2]);
});

const { watchExport, EXPORT_WAIT_MS } = load('exportMonitor');
const settle = () => new Promise(resolve => setImmediate(resolve));
const pending = () => new Promise(() => {});
const empty = { job: null, file: null };
const completed = { job: { id: 'new', status: 'completed' }, file: { id: 'new-file', filename: 'test.xlsx' } };

function clock(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000000 });
  return async ms => {
    await settle();
    t.mock.timers.tick(ms);
    await settle();
  };
}

function observe(latest, options = {}) {
  const states = [];
  const controller = new AbortController();
  const done = watchExport({ signal: controller.signal, latest, publish: s => states.push(s), ...options });
  return { states, controller, done, last: () => states.at(-1) };
}

test('all export routes abort hung submissions at 30s without resubmitting', async t => {
  const tick = clock(t);
  const calls = [];
  const api = load('quotationApi', (url, options) => {
    calls.push({ url, options });
    return pending();
  });
  const promises = [
    api.queueDraftEstimateExport(scope, 'A'), api.queueEstimateExport(scope, 'A', false),
    api.retryCustomerQuoteExport(scope, 'A'), api.queueContractFile(scope, 'C'),
    api.queueAcceptanceFile(scope, 'R'), api.queueSettlementFile(scope, 'R'), api.queueBudgetExport(scope, 'B'),
  ].map(p => assert.rejects(p, /30 giây/));
  await tick(29999);
  assert.equal(calls.length, 7);
  assert.ok(calls.every(c => !c.options.signal.aborted));
  await tick(1);
  await Promise.all(promises);
  assert.ok(calls.every(c => c.options.signal.aborted && c.options.headers['x-branch-id'] === scope.branchId));
  assert.match(calls[0].url, /background=1&draft=1/);
  assert.equal(calls[2].options.method, 'POST');
  await tick(60000);
  assert.equal(calls.length, 7);
});

test('creating or cloning a customer quote stops waiting after 60s and keeps its retry token', async t => {
  const tick = clock(t);
  const calls = [];
  const api = load('quotationApi', (_, options) => { calls.push(options); return pending(); });
  const body = { idempotencyKey: 'same-request' };
  const result = Promise.all([api.createCustomerQuote(scope, body), api.cloneQuote(scope, quote, body)]
    .map(promise => assert.rejects(promise, /kiểm tra danh sách/)));
  await tick(60000);
  await result;
  assert.equal(calls.length, 2);
  assert.ok(calls.every(c => c.signal.aborted && c.body.idempotencyKey === 'same-request'));
});

test('a hung file download is aborted at 120s without creating a new job', async t => {
  const tick = clock(t);
  let calls = 0;
  const api = load('quotationApi', (url, options) => {
    calls++;
    assert.match(url, /files\/file1\/download/);
    assert.equal(options.responseType, 'blob');
    return pending();
  });
  const done = assert.rejects(api.downloadGeneratedFile(scope, 'file1'), /không cần tạo lại/);
  await tick(120000);
  await done;
  assert.equal(calls, 1);
});

test('polling recovers after timeout, network error and overload, with no stale response applied', async t => {
  const tick = clock(t);
  let calls = 0;
  let late;
  let first;
  const watch = observe(async signal => {
    calls++;
    if (calls === 1) { first = signal; return new Promise(resolve => { late = resolve; }); }
    if (calls === 2) throw new TypeError('Network request failed');
    if (calls === 3) throw Object.assign(new Error('Busy'), { status: 503 });
    return completed;
  });
  await tick(30000);
  assert.ok(first.aborted);
  for (const ms of [2000, 4000, 8000]) await tick(ms);
  await watch.done;
  late(empty);
  await tick(20000);
  assert.equal(calls, 4);
  assert.equal(watch.last().file.id, 'new-file');
});

test('jobs still running at 15 minutes pause, then a read-only recheck finds the file', async t => {
  const tick = clock(t);
  let calls = 0;
  const watch = observe(async () => {
    calls++;
    return { job: { id: 'new', status: 'running' }, file: completed.file };
  });
  assert.equal(EXPORT_WAIT_MS, 900000);
  for (let i = 0; i < 450; i++) await tick(2000);
  await watch.done;
  assert.equal(watch.last().status, 'paused');
  assert.match(watch.last().message, /15 phút/);
  assert.ok(watch.states.every(s => !s.file));
  await tick(60000);
  assert.equal(calls, 450);
  const check = observe(async () => completed);
  await check.done;
  assert.equal(check.last().file.id, 'new-file');
});

test('last status request cannot overshoot the overall deadline', async t => {
  const tick = clock(t);
  let calls = 0;
  let finalSignal;
  const watch = observe(async signal => {
    if (++calls === 450) { finalSignal = signal; return pending(); }
    return { job: { id: 'new', status: 'queued' }, file: null };
  });
  for (let i = 0; i < 450; i++) await tick(2000);
  await watch.done;
  assert.equal(finalSignal.aborted, true);
  assert.equal(watch.last().status, 'paused');
});

test('old job, delayed registration and missing file never expose the previous download', async t => {
  const tick = clock(t);
  const results = [{ ...completed, job: { id: 'old', status: 'completed' } }, empty,
    { job: { id: 'new', status: 'running' }, file: null }, { ...completed, file: null }, completed];
  const watch = observe(async () => results.shift(), { expectedId: 'new' });
  for (let i = 0; i < 4; i++) await tick(2000);
  await watch.done;
  assert.ok(watch.states.slice(0, -1).every(s => !s.file));
  assert.equal(watch.last().status, 'completed');
});

test('lost submission response waits for a new job instead of accepting the previous export', async t => {
  const tick = clock(t);
  const results = [empty, { ...completed, job: { id: 'old', status: 'completed' } }, completed];
  const watch = observe(async () => results.shift(), { uncertain: true, previousId: 'old' });
  await tick(2000);
  assert.equal(watch.last().status, 'checking');
  await tick(2000);
  await watch.done;
  assert.equal(watch.last().jobId, 'new');
});

test('failed jobs never offer a fallback file as a successful result', async () => {
  const watch = observe(async () => ({ job: { status: 'failed', error: 'Lỗi mẫu' }, file: completed.file }));
  await watch.done;
  assert.equal(watch.last().status, 'failed');
  assert.equal(watch.last().message, 'Lỗi mẫu');
  assert.equal(watch.last().file, undefined);
});

test('403 stops immediately, persistent 429 pauses after three retries', async t => {
  const tick = clock(t);
  for (const status of [403, 429]) {
    let calls = 0;
    const watch = observe(async () => { calls++; throw Object.assign(new Error('Request rejected'), { status }); });
    for (const ms of [2000, 4000, 8000]) await tick(ms);
    await watch.done;
    assert.equal(calls, status === 403 ? 1 : 4);
    assert.equal(watch.last().status, 'paused');
  }
});

test('closing the screen cancels network and pending timers without publishing late updates', async t => {
  const tick = clock(t);
  let network;
  const first = observe(signal => { network = signal; return pending(); });
  first.controller.abort();
  await first.done;
  assert.ok(network.aborted);
  assert.equal(first.states.length, 0);
  const second = observe(async () => ({ job: { id: 'new', status: 'queued' }, file: null }));
  await settle();
  second.controller.abort();
  await second.done;
  await tick(900000);
  assert.equal(second.states.length, 1);
});

// Exercise the same event handlers twice before React commits a render.
function fileActions(apiRequest) {
  const api = load('quotationApi', apiRequest);
  const source = fs.readFileSync(path.join(__dirname, '../src/features/quotation/QuotationExtraPanels.tsx'), 'utf8');
  const hook = source.slice(source.indexOf('export function useGeneratedFileActions'), source.indexOf('export function GeneratedFileActions'));
  const { outputText } = ts.transpileModule(hook, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const slots = [];
  let index, cleanup;
  function useState(init) {
    const key = index++;
    if (!(key in slots)) slots[key] = init;
    return [slots[key], value => { slots[key] = value; }];
  }
  function useRef(init) { return useState({ current: init })[0]; }
  function useEffect(fn) { if (!cleanup) cleanup = fn(); }
  const exports = {};
  const deps = { exports, ...api, useState, useRef, useEffect, ...load('exportMonitor'), messageOf: e => e.message };
  new Function(...Object.keys(deps), outputText)(...Object.values(deps));
  return {
    render() {
      index = 0;
      return exports.useGeneratedFileActions({
        scope, sourceId: 'quote', kind: 'customer_quote', canGenerate: true,
        onGenerate: signal => api.retryCustomerQuoteExport(scope, 'quote', signal),
      });
    },
    close: () => cleanup(),
  };
}

test('rapid double tap, lost queue response and delayed ERP status create one job only', async t => {
  const tick = clock(t);
  let submits = 0;
  const results = [empty, empty, { job: { id: 'new', status: 'running' }, file: null }, completed];
  const ui = fileActions(async (url, options) => {
    if (options.method === 'POST') { submits++; return pending(); }
    assert.match(url, /generated-export-files\/latest/);
    return results.shift();
  });
  assert.ok(ui.render().generateDisabled);
  await settle();
  const button = ui.render();
  const done = Promise.all([button.generate(), button.generate()]);
  await tick(30000);
  assert.equal(ui.render().status, 'checking');
  await tick(2000);
  assert.equal(ui.render().status, 'running');
  assert.ok(ui.render().generateDisabled);
  await tick(2000);
  await done;
  assert.equal(submits, 1);
  assert.equal(ui.render().file.id, 'new-file');
  assert.ok(ui.render().canDownload && !ui.render().busy);
  ui.close();
});

test('leaving a quotation during submission aborts it and cannot restart polling', async t => {
  const tick = clock(t);
  let reads = 0;
  let signal;
  const ui = fileActions(async (url, options) => {
    if (options.method === 'POST') { signal = options.signal; return pending(); }
    reads++;
    return empty;
  });
  ui.render();
  await settle();
  const done = ui.render().generate();
  ui.close();
  await done;
  await tick(120000);
  assert.ok(signal.aborted);
  assert.equal(reads, 1);
});

test('after a long job the recheck button only reads the status, even if tapped twice', async t => {
  const tick = clock(t);
  let reads = 0;
  const ui = fileActions(async (url, options) => {
    assert.notEqual(options.method, 'POST');
    return ++reads === 1 ? { job: { id: 'new', status: 'running' }, file: null } : completed;
  });
  ui.render();
  await tick(900000);
  const view = ui.render();
  assert.equal(view.status, 'paused');
  assert.equal(view.generateDisabled, true);
  view.refresh();
  view.refresh();
  await settle();
  assert.equal(reads, 2);
  assert.equal(ui.render().status, 'completed');
  ui.close();
});

test('estimate creation endpoints stop waiting without re-creating the document', async t => {
  const tick = clock(t);
  const calls = [];
  const api = load('quotationApi', (url, options) => { calls.push(options); return pending(); });
  const body = { idempotencyKey: 'retry-key' };
  const done = Promise.all([api.createEstimate(scope, body), api.createDirectEstimate(scope, body),
    api.createEstimateFromCustomerQuote(scope, body)].map(p => assert.rejects(p, /kiểm tra danh sách dự toán/)));
  await tick(120000);
  await done;
  assert.equal(calls.length, 3);
  assert.ok(calls.every(c => c.signal.aborted && c.body === body));
});

test('retrying a clone reuses its key only for the same edits within the form', () => {
  const { createCloneKeys } = load('quoteProducts');
  const key = createCloneKeys();
  const first = key('original');
  assert.notEqual(key('changed'), first);
  assert.equal(key('original'), first);
  assert.notEqual(createCloneKeys()('original'), first);
});
