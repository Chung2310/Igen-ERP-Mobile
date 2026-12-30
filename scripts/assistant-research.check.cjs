const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const read = (filename) => fs.readFileSync(path.join(__dirname, '..', filename), 'utf8');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

// Exercise the real screen callback and API serialization without mounting the
// native view or making a paid model request.
const screen = ts.createSourceFile('screen.tsx', read('src/features/assistant/ErpAssistantScreen.tsx'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let executeCallback;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(screen) === 'executeTurn') {
    executeCallback = node.initializer.arguments[0].getText(screen);
  }
  ts.forEachChild(node, visit);
}
visit(screen);
assert.ok(executeCallback, 'Screen executeTurn callback must exist');

class TestFormData {
  entries = [];
  append(key, value) { this.entries.push([key, value]); }
}

const monitor = {};
new Function('exports', transpile(read('src/features/quotation/exportMonitor.ts')))(monitor);

async function runTurn({ hang = false, endless = false, mode = 'qa', quotationOnly = false, deepResearch = false, payload = { text: 'Nghiên cứu thị trường' }, processing = false } = {}) {
  const requests = [];
  const errors = [];
  const apiExports = {};
  vm.runInNewContext(transpile(read('src/features/assistant/assistantApi.ts')), {
    exports: apiExports, FormData: TestFormData,
    require: (name) => {
      if (name === 'expo-file-system/legacy') return {};
      if (name === '@/core/network/apiClient') return {
        apiRequest: async (url, options) => {
          requests.push({ url, options });
          if (hang) return new Promise(() => {});
          if (endless) return { data: { status: 'processing' } };
          return { data: processing && requests.length === 1 ? { status: 'processing' } : { status: 'completed', reply: 'Kết quả' } };
        },
      };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  const noop = () => {};
  const callbackExports = {};
  let sending;
  vm.runInNewContext(transpile(`export const execute = ${executeCallback};`), {
    exports: callbackExports, ...monitor, Date, Error, mode, quotationOnly, deepResearch, sending: false,
    activeTurnAbortRef: { current: null }, AbortController,
    setSending: value => { sending = value; }, setErrorBanner: (value) => { if (value) errors.push(value); },
    setDraft: noop, Keyboard: { dismiss: noop }, setMessages: noop,
    scrollToBottom: noop, conversationId: 'conversation-1', generateUuidV4: () => 'request-1',
    assistantSettings: { chatModel: 'test-model' }, activeProject: { id: 'project-1' }, branchId: 'branch-1',
    sendAssistantTurn: apiExports.sendAssistantTurn,
    setTimeout: endless ? setTimeout : (fn) => fn(), setLastReply: noop, setSelectedRefs: noop, setConfirmPassword: noop,
    voiceModeRef: { current: false }, voiceMutedRef: { current: false },
  });
  await callbackExports.execute(payload, payload.text);
  assert.equal(sending, false);
  if (hang || endless) assert.match(errors[0], /kiểm tra lịch sử/);
  else assert.equal(errors.length, 0, errors.join('\n'));
  return requests;
}

test('enabling deep research sends both research flags expected by ERP', async () => {
  const [request] = await runTurn({ deepResearch: true });
  assert.equal(request.options.body.mode, 'qa');
  assert.equal(request.options.body.research, true);
  assert.equal(request.options.body.deepResearch, true);
  assert.equal(request.options.body.projectId, 'project-1');
  assert.equal(request.options.headers['x-branch-id'], 'branch-1');
});

test('normal chat does not enable deep research', async () => {
  const [request] = await runTurn();
  assert.equal(request.options.body.research, true);
  assert.equal(request.options.body.deepResearch, undefined);
});

test('ERP work and confirmation turns do not inherit the research toggle', async () => {
  for (const options of [{ mode: 'work' }, { payload: { decision: { id: 'action-1', confirmed: true } } }]) {
    const [request] = await runTurn({ ...options, deepResearch: true });
    assert.equal(request.options.body.research, undefined);
    assert.equal(request.options.body.deepResearch, undefined);
  }
});

test('multipart requests retain deep research flags for a document or multiple images', async () => {
  for (const count of [1, 2]) {
    const files = Array.from({ length: count }, (_, i) => ({ uri: `file:///image-${i}.png`, name: `image-${i}.png`, mimeType: 'image/png' }));
    const [request] = await runTurn({ deepResearch: true, payload: { text: 'Nghiên cứu tài liệu này', files } });
    assert.equal(request.url, count > 1 ? '/chatbot/assistant/turns/images' : '/chatbot/assistant/turns');
    const payload = JSON.parse(request.options.body.entries.find(([key]) => key === 'payload')[1]);
    assert.equal(payload.deepResearch, true);
    assert.equal(request.options.body.entries.length, count + 1);
  }
});

test('polling preserves the request identity and deep research flags', async () => {
  const requests = await runTurn({ deepResearch: true, processing: true });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].options.body.requestId, requests[1].options.body.requestId);
  assert.equal(requests[1].options.body.deepResearch, true);
});

test('quotation assistant retains module context across polling and confirmation', async () => {
  const turns = await runTurn({ mode: 'work', quotationOnly: true, processing: true });
  const [decision] = await runTurn({ mode: 'work', quotationOnly: true, payload: { decision: { id: '1', confirmed: true } } });
  for (const request of [...turns, decision]) {
    assert.equal(request.options.body.mode, 'work');
    assert.equal(request.options.body.moduleContext, 'quotation');
    assert.equal(request.options.headers['x-branch-id'], 'branch-1');
  }
  const [general] = await runTurn({ mode: 'work' });
  assert.equal(general.options.body.moduleContext, undefined);
});

test('quotation assistant releases the send button if file creation stops responding', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const pending = runTurn({ mode: 'work', quotationOnly: true, hang: true });
  t.mock.timers.tick(120000);
  const requests = await pending;
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.signal.aborted, true);
});

test('quotation assistant stops processing at the deadline without sending a new turn', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const pending = runTurn({ mode: 'work', quotationOnly: true, endless: true });
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(900000);
  const requests = await pending;
  assert.equal(requests.length, 1);
});
