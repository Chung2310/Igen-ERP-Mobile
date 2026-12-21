const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/features/quotation/fileExport.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function load({ platform = 'android', pickError, writeError } = {}) {
  const calls = { writes: [], shares: 0, deleted: 0, downloads: [] };
  const destination = {
    createFile(name, mime) {
      calls.file = { name, mime };
      return {
        write(data) { if (writeError) throw writeError; calls.writes.push(data); },
        delete() { calls.deleted++; },
      };
    },
  };
  const context = {
    exports: {}, Blob, Uint8Array, setTimeout: (fn) => fn(),
    URL: { createObjectURL: () => 'blob:export', revokeObjectURL() {} },
    document: { createElement: () => ({ click() { calls.downloads.push(this.download); } }) },
    require(name) {
      if (name === 'expo-file-system') return {
        Directory: { async pickDirectoryAsync() { if (pickError) throw pickError; return destination; } },
        File: class { constructor() { throw new Error('Saving must not create a share-cache file'); } },
        Paths: {},
      };
      if (name === 'expo-sharing') return { isAvailableAsync: async () => true, shareAsync: async () => { calls.shares++; } };
      if (name === 'react-native') return { Platform: { OS: platform } };
      if (name.endsWith('appLockSuspension')) return { withAppLockSuspended: (fn) => fn() };
      throw new Error(name);
    },
  };
  vm.runInNewContext(compiled, context);
  return { ...context.exports, calls };
}

test('Excel saves original bytes to the chosen folder without sharing', async () => {
  const api = load();
  const bytes = new Uint8Array([80, 75, 3, 4, 0, 255]);
  assert.equal(await api.saveExport(bytes, 'report.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), true);
  assert.deepEqual(api.calls.writes[0], bytes);
  assert.match(api.calls.file.name, /report\.xlsx$/);
  assert.equal(api.calls.shares, 0);
});

test('CSV preserves Vietnamese, BOM, quotes and line breaks without sharing', async () => {
  const api = load();
  assert.equal(await api.saveCsv(['Họ tên', 'Ghi chú'], [['Bình', 'a,"b"\nc']], 'students.csv'), true);
  const data = api.calls.writes[0];
  assert.deepEqual(Array.from(data.slice(0, 3)), [239, 187, 191]);
  assert.equal(new TextDecoder().decode(data), '"Họ tên","Ghi chú"\r\n"Bình","a,""b""\nc"');
  assert.equal(api.calls.file.mime, 'text/csv');
  assert.equal(api.calls.shares, 0);
});

test('canceling folder selection creates no file and opens no sharing', async () => {
  const api = load({ pickError: { code: 'ERR_DIRECTORY_PICKER_CANCELED' } });
  assert.equal(await api.saveExport(new Uint8Array([1]), 'report.xlsx'), false);
  assert.equal(api.calls.file, undefined);
  assert.equal(api.calls.shares, 0);
});

test('write failure deletes the incomplete file and propagates the error', async () => {
  const error = new Error('Storage full');
  const api = load({ writeError: error });
  await assert.rejects(api.saveExport(new Uint8Array([1]), 'report.xlsx'), error);
  assert.equal(api.calls.deleted, 1);
  assert.equal(api.calls.shares, 0);
});

test('web export triggers a browser download', async () => {
  const api = load({ platform: 'web' });
  assert.equal(await api.saveExport(new Uint8Array([1]), 'report.xlsx'), true);
  assert.deepEqual(api.calls.downloads, ['report.xlsx']);
  assert.equal(api.calls.shares, 0);
});

test('business export screens do not call sharing helpers', () => {
  for (const name of ['WorkerManagementScreen.tsx', 'StudentManagementScreen.tsx', 'StudentDataTransfer.tsx', 'StudentPartnerDataTransfer.tsx', 'LaborPartnerActivities.tsx', 'quotation/QuotationModuleScreen.tsx', 'quotation/QuotationExtraPanels.tsx']) {
    const content = fs.readFileSync(path.join(__dirname, '../src/features', name), 'utf8');
    assert.doesNotMatch(content, /saveAndShare(?:Export|Csv)/, name);
  }
});
