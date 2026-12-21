const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = ts.createSourceFile('screen.tsx', fs.readFileSync(path.join(__dirname, '../src/features/assistant/ErpAssistantScreen.tsx'), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const callbacks = {};
function visit(node) {
  if (ts.isVariableDeclaration(node) && ['openHistory', 'onSelectHistoryCategory'].includes(node.name.getText(source))) {
    callbacks[node.name.getText(source)] = node.initializer.arguments[0].getText(source);
  }
  ts.forEachChild(node, visit);
}
visit(source);

function historyActions({ activeTab = 'chat', chatOnly = false } = {}) {
  const calls = [];
  const globals = {
    exports: {}, activeTab, chatOnly, historySearch: 'từ khóa',
    setHistoryActionItem: (value) => calls.push(['action', value]),
    setHistorySearchOpen: (value) => calls.push(['search', value]),
    setHistoryOpen: (value) => calls.push(['modal', value]),
    setHistoryMode: (value) => calls.push(['mode', value]),
    loadHistory: (query, mode) => calls.push(['load', query, mode]),
    openStudioTool: (tool) => calls.push(['studio', tool]),
  };
  vm.runInNewContext(ts.transpileModule(
    Object.entries(callbacks).map(([name, callback]) => `export const ${name} = ${callback};`).join('\n'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText, globals);
  return { ...globals.exports, calls };
}

test('chat and ERP filters load the correct history without opening another screen', () => {
  for (const mode of ['qa', 'work']) {
    const actions = historyActions();
    actions.onSelectHistoryCategory(mode);
    assert.deepEqual(actions.calls, [['action', null], ['mode', mode], ['load', 'từ khóa', mode]]);
  }
});

test('opening history from Studio opens Studio history directly', () => {
  const actions = historyActions({ activeTab: 'studio' });
  actions.openHistory();
  assert.deepEqual(actions.calls, [['studio', 'history']]);
});

test('opening conversation history retains chat and ERP defaults', () => {
  for (const [activeTab, mode] of [['chat', 'qa'], ['erp', 'work']]) {
    const actions = historyActions({ activeTab });
    actions.openHistory();
    assert.deepEqual(actions.calls, [['mode', mode], ['modal', true], ['load', 'từ khóa', mode]]);
  }
});

test('embedded chat does not navigate into Studio', () => {
  const actions = historyActions({ activeTab: 'studio', chatOnly: true });
  actions.openHistory();
  assert.deepEqual(actions.calls, [['mode', 'qa'], ['modal', true], ['load', 'từ khóa', 'qa']]);
});

test('history shows chat and ERP actions in the visible media filter row without a Studio category', () => {
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const RNWeb = require('react-native-web');
  const bars = [];
  const selected = [];
  let currentFilter = 'Tất cả';
  const exports = {};
  const filename = path.join(__dirname, '../src/features/assistant/sections/StudioHistoryPanel.tsx');
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, {
    exports,
    require: (name) => {
      if (name === 'react') return {
        ...React,
        useState: (initial) => initial === 'Tất cả'
          ? [currentFilter, (value) => { currentFilter = value; }]
          : [initial, () => {}],
      };
      if (name === 'react-native') return RNWeb;
      if (name === './ConversationHistoryList') {
        const listExports = {};
        const listSource = fs.readFileSync(path.join(__dirname, '../src/features/assistant/sections/ConversationHistoryList.tsx'), 'utf8');
        vm.runInNewContext(ts.transpileModule(listSource, {
          compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
        }).outputText, {
          exports: listExports,
          require: (dependency) => dependency === 'react-native' ? RNWeb
            : dependency === '@/theme/colors' ? { colors: { ink: '#0F172A', border: '#E2E8F0', muted: '#64748B' } }
              : require(dependency),
        });
        return listExports;
      }
      if (name === 'lucide-react-native') return { ArrowLeft: () => null, ChevronRight: () => null, Download: () => null, Search: () => null };
      if (name === '../components/StudioHistoryIllustration') return { StudioHistoryIllustration: () => null };
      if (name === '@/theme/colors') return { colors: { white: '#FFFFFF', ink: '#0F172A', border: '#E2E8F0', muted: '#64748B' } };
      if (name === '@/components/CenteringChipBar') return { CenteringChipBar: (props) => {
        bars.push(props);
        return React.createElement('nav', null, props.items.map((item) => React.createElement('span', { key: item.key }, item.label)));
      } };
      return require(name);
    },
  });
  const props = {
    images: [], slides: [], charts: [], transcripts: [], speeches: [], loading: false,
    onBack() {}, onSaveImage() {}, onEdit() {}, avatar: null,
    onConversationHistory: (mode, query) => selected.push([mode, query]),
    conversationHistory: { items: [{ conversationId: 'conversation-1', title: 'Hội thoại đã lưu' }] },
  };
  const render = () => renderToStaticMarkup(exports.StudioHistoryPanel(props));
  const html = render();
  for (const label of ['Trò chuyện', 'Thao tác', 'Ảnh', 'Giọng đọc', 'Chép lời']) assert.ok(html.includes(label));
  assert.equal(bars.length, 1);
  assert.equal(bars[0].activeKey, 'Tất cả');
  assert.ok(!bars[0].items.some((item) => item.label === 'Studio'));
  bars[0].onSelect('qa');
  assert.equal(currentFilter, 'qa');
  const chatHtml = render();
  assert.ok(chatHtml.includes('Hội thoại đã lưu'));
  assert.ok(!chatHtml.includes('Chưa có nội dung'));
  assert.equal(bars.at(-1).activeKey, 'qa');
  bars.at(-1).onSelect('work');
  assert.equal(currentFilter, 'work');
  assert.ok(render().includes('Hội thoại đã lưu'));
  assert.equal(bars.at(-1).activeKey, 'work');
  bars.at(-1).onSelect('Ảnh');
  assert.ok(!render().includes('Hội thoại đã lưu'));
  assert.deepEqual(selected, [['qa', ''], ['work', '']]);
});
