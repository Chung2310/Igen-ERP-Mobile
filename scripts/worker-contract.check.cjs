const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/features/workerManagementApi.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const scope = { companyCode: 'TEST', branchId: 'branch-a' };
const input = { workerId: '123456789012345678901234', code: 'HD-TEST', clientName: 'Đơn vị mẫu', startDate: '2026-12-21', endDate: '2027-12-21', status: 'active', note: 'Ghi chú' };

function load(response = { data: { _id: 'contract-a' } }) {
  const calls = [];
  const context = {
    exports: {}, Headers, URLSearchParams,
    require(name) {
      assert.equal(name, '@/core/network/apiClient');
      return { apiRequest: async (url, options) => { calls.push({ url, ...options }); return response; } };
    },
  };
  vm.runInNewContext(compiled, context);
  return { ...context.exports, calls };
}

test('create sends worker identity and editable fields using POST', async () => {
  const api = load();
  await api.saveLaborContract(scope, input);
  assert.equal(api.calls[0].method, 'POST');
  assert.deepEqual(JSON.parse(JSON.stringify(api.calls[0].body)), input);
});

test('edit never sends workerId and preserves editable values', async () => {
  const api = load();
  await api.saveLaborContract(scope, input, 'contract-a');
  const call = api.calls[0];
  assert.equal(call.method, 'PATCH');
  assert.match(call.url, /labor-contracts\/contract-a\?/);
  assert.equal(call.headers.get('x-branch-id'), scope.branchId);
  assert.equal(Object.hasOwn(call.body, 'workerId'), false);
  const { workerId, ...expected } = input;
  assert.deepEqual(JSON.parse(JSON.stringify(call.body)), expected);
  assert.equal(input.workerId, workerId, 'Saving must not mutate form state');
});

for (const status of ['expired', 'renewed']) {
  test(`edit omits server-derived ${status} status`, async () => {
    const api = load();
    await api.saveLaborContract(scope, { ...input, status }, 'contract-a');
    assert.equal(Object.hasOwn(api.calls[0].body, 'status'), false);
    assert.equal(Object.hasOwn(api.calls[0].body, 'workerId'), false);
  });
}

test('renew sends only renewal fields without identity or status', async () => {
  const api = load({ data: { previous: {}, current: {} } });
  await api.renewLaborContract(scope, 'contract-a', input);
  const call = api.calls[0];
  assert.equal(call.method, 'POST');
  assert.match(call.url, /contract-a\/renew\?/);
  assert.deepEqual(Object.keys(call.body).sort(), ['clientName', 'code', 'endDate', 'note', 'startDate']);
});

test('missing saved contract is reported instead of treated as success', async () => {
  const api = load({});
  await assert.rejects(api.saveLaborContract(scope, input, 'contract-a'), /không trả về hợp đồng/);
});
