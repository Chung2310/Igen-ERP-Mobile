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
const emojiData = {};
vm.runInNewContext(transpile(read('src/features/chat/chatEmojiData.ts')), { exports: emojiData });

function loadPreferences() {
  const storage = new Map();
  const platform = { OS: 'android' };
  const exports = {};
  vm.runInNewContext(transpile(read('src/features/chat/chatQuickEmoji.ts')), {
    exports,
    localStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    require: (name) => {
      if (name === 'expo-secure-store') return { getItemAsync: async (key) => storage.get(key), setItemAsync: async (key, value) => storage.set(key, value) };
      if (name === 'react-native') return { Platform: platform };
      if (name === './chatEmojiData') return emojiData;
      throw new Error(name);
    },
  });
  return { ...exports, storage, platform };
}

test('quick emoji defaults to Like and is remembered on native and web', async () => {
  const prefs = loadPreferences();
  const key = prefs.chatQuickEmojiKey('ACME', 'user-1', 'room-1');
  assert.match(key, /^[a-zA-Z0-9_.-]+$/);
  for (const os of ['android', 'web']) {
    prefs.platform.OS = os;
    prefs.storage.clear();
    assert.equal(await prefs.loadChatQuickEmoji(key), '👍');
    await prefs.saveChatQuickEmoji(key, '❤️');
    assert.equal(await prefs.loadChatQuickEmoji(key), '❤️');
  }
});

test('preferences are isolated by company, account and conversation', async () => {
  const prefs = loadPreferences();
  const selected = prefs.chatQuickEmojiKey('ACME', 'user-1', 'room-1');
  await prefs.saveChatQuickEmoji(selected, '😂');
  for (const scope of [['OTHER', 'user-1', 'room-1'], ['ACME', 'user-2', 'room-1'], ['ACME', 'user-1', 'room-2']]) {
    const key = prefs.chatQuickEmojiKey(...scope);
    assert.notEqual(key, selected);
    assert.equal(await prefs.loadChatQuickEmoji(key), '👍');
  }
});

test('invalid stored data falls back safely and invalid new values are rejected', async () => {
  const prefs = loadPreferences();
  prefs.storage.set('key', 'not an emoji');
  assert.equal(await prefs.loadChatQuickEmoji('key'), '👍');
  await assert.rejects(prefs.saveChatQuickEmoji('key', 'not an emoji'));
});

const screen = ts.createSourceFile('screen.tsx', read('src/features/chat/InternalChatScreen.tsx'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let pickCallback;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(screen) === 'onPickComposerEmoji') pickCallback = node.initializer.arguments[0].getText(screen);
  ts.forEachChild(node, visit);
}
visit(screen);
assert.ok(pickCallback);

function picker(mode) {
  const calls = [];
  const context = {
    exports: {}, emojiPickerMode: mode, quickEmojiStorageKey: 'room-key',
    setDraft: (update) => calls.push(['draft', update('Nội dung ')]),
    setQuickEmoji: (emoji) => calls.push(['emoji', emoji]),
    setEmojiPickerMode: (value) => calls.push(['mode', value]),
    setComposerDrawer: (value) => calls.push(['drawer', value]),
    saveChatQuickEmoji: async (key, emoji) => calls.push(['save', key, emoji]),
    onSend: () => { throw new Error('Selecting a quick emoji must not send a message'); },
    Alert: { alert: () => { throw new Error('Unexpected error'); } },
  };
  vm.runInNewContext(transpile(`export const pick = ${pickCallback};`), context);
  return { pick: context.exports.pick, calls };
}

test('choosing a quick emoji updates and saves the button without drafting or sending', async () => {
  const actions = picker('quick');
  await actions.pick('❤️');
  assert.deepEqual(actions.calls, [['emoji', '❤️'], ['mode', 'message'], ['drawer', 'none'], ['save', 'room-key', '❤️']]);
});

test('ordinary emoji selection still inserts text without changing the quick emoji', async () => {
  const actions = picker('message');
  await actions.pick('😂');
  assert.deepEqual(actions.calls, [['draft', 'Nội dung 😂']]);
});

test('all selectable emoji can render as standalone emoji messages', () => {
  const prefs = loadPreferences();
  for (const emoji of ['👍', '❤️', '😂', '🔥', '🙏']) assert.ok(prefs.CHAT_EMOJIS.has(emoji));
  assert.ok(!prefs.CHAT_EMOJIS.has('Nội dung bình thường'));
});
