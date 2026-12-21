const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { test } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const RNWeb = require('react-native-web');
const ts = require('typescript');

// Render the actual Markdown parser and native renderer through RN Web on Node.
// SVG is not needed by these text, list, table and link cases.
const capturedLinks = [];
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'react-native') return {
    ...RNWeb,
    Text: (props) => {
      if (props.accessibilityRole === 'link') capturedLinks.push(props);
      return React.createElement(RNWeb.Text, props);
    },
  };
  if (request === 'react-native-svg') return new Proxy({ __esModule: true, default: 'svg' }, {
    get: (value, key) => value[key] || String(key).toLowerCase(),
  });
  if (request === '@/theme/colors') return { colors: { ink: '#0F172A', primary: '#2563EB', border: '#E2E8F0' } };
  return originalLoad.call(this, request, parent, isMain);
};
let AssistantMessageContent;
try {
  const filename = path.resolve(__dirname, '../src/features/assistant/components/AssistantMessageContent.tsx');
  const componentModule = new Module(filename, module);
  componentModule.filename = filename;
  componentModule.paths = module.paths;
  componentModule._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  AssistantMessageContent = componentModule.exports.AssistantMessageContent;
} finally {
  Module._load = originalLoad;
}
const render = (content) => renderToStaticMarkup(React.createElement(AssistantMessageContent, { content }));

test('renders headings, emphasis and inline code without raw Markdown delimiters', () => {
  const html = render('# Tiêu đề\n\n**In đậm** và *in nghiêng*, dùng `code`.');
  assert.ok(html.includes('Tiêu đề'));
  assert.match(html, /font-weight:600/);
  assert.match(html, /font-style:italic/);
  assert.ok(!html.includes('**In đậm**'));
  assert.ok(!html.includes('# Tiêu đề'));
  assert.ok(!html.includes('`code`'));
});

test('renders list items and tables without literal table separators', () => {
  const html = render('- Mục một\n- Mục hai\n\n| Tên | Số lượng |\n| --- | --- |\n| Sản phẩm A | 12 |');
  for (const text of ['Mục một', 'Mục hai', 'Tên', 'Số lượng', 'Sản phẩm A', '12']) assert.ok(html.includes(text));
  assert.ok(!html.includes('| --- |'));
  assert.ok(!html.includes('| Tên |'));
});

test('renders research citations as links with readable labels', () => {
  capturedLinks.length = 0;
  const html = render('Theo [Nguồn chính thức](https://example.com/report).');
  assert.ok(html.includes('Nguồn chính thức'));
  assert.ok(!html.includes('[Nguồn chính thức]('));
  assert.equal(capturedLinks.length, 1);
  assert.equal(typeof capturedLinks[0].onPress, 'function');
});

test('keeps fenced code content intact and does not activate unsafe links', () => {
  capturedLinks.length = 0;
  const html = render('```text\nconst pattern = "**literal**";\n```\n\n[Không mở](javascript:alert)');
  assert.ok(html.includes('**literal**'));
  assert.ok(!html.includes('```text'));
  assert.equal(capturedLinks.length, 0);
});

test('renders ordinary Vietnamese answers and escaped markup without losing text', () => {
  const html = render('Đã lưu hồ sơ. Tổng tiền: 410.000 đ.\n\nKý hiệu: \\*giữ nguyên\\*.');
  assert.ok(html.includes('Đã lưu hồ sơ. Tổng tiền: 410.000 đ.'));
  assert.ok(html.replace(/<[^>]*>/g, '').includes('*giữ nguyên*'));
});
