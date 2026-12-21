const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.join(__dirname, '../src/features/WorkerManagementScreen.tsx');
const source = ts.createSourceFile(filename, fs.readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const helper = source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'manualAttendanceState');
assert.ok(helper, 'Attendance action state helper must exist');
const context = {};
vm.createContext(context);
vm.runInContext(ts.transpileModule(helper.getText(source), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
const state = context.manualAttendanceState;
const today = '2026-12-21';
const entered = { workerId: 'worker-a', date: today, checkIn: { time: '2026-12-21T08:19:01.894Z' } };

test('a worker with no attendance today must record an entry', () => {
  assert.equal(state([], 'worker-a', today), 'check-in');
});

test('an entry from an earlier day must not turn today into an exit', () => {
  assert.equal(state([{ ...entered, date: '2026-12-14' }], 'worker-a', today), 'check-in');
});

test('a completed previous day must not disable attendance today', () => {
  const old = { ...entered, date: '2026-12-20', checkOut: { time: '2026-12-20T10:00:00Z' } };
  assert.equal(state([old], 'worker-a', today), 'check-in');
});

test('today entry without an exit offers an exit', () => {
  assert.equal(state([entered], 'worker-a', today), 'check-out');
});

test('today completed record disables further attendance', () => {
  assert.equal(state([{ ...entered, checkOut: { time: '2026-12-21T10:00:00Z' } }], 'worker-a', today), 'completed');
});

test('another worker record cannot change this worker action', () => {
  assert.equal(state([entered], 'worker-b', today), 'check-in');
});

test('today action is independent of history ordering', () => {
  const old = { ...entered, date: '2026-12-14' };
  for (const rows of [[old, entered], [entered, old]]) {
    assert.equal(state(rows, 'worker-a', today), 'check-out');
  }
});

test('a new work date starts with an entry even when the previous day was open', () => {
  assert.equal(state([entered], 'worker-a', '2026-12-22'), 'check-in');
});
