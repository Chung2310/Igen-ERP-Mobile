const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, apiRequest) {
  const source = fs.readFileSync(path.join(__dirname, '../src/features', file + '.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function('exports', 'require', outputText)(exports, id => {
    if (id === 'lucide-react-native') return {};
    assert.equal(id, '@/core/network/apiClient');
    return { apiRequest };
  });
  return exports;
}
const api = request => load('marketing/campaignApi', request);
const { buildPlan, monthRange, vnDate } = api();
const signal = new AbortController().signal;

test('launcher requires social-marketing and web marketing permissions', () => {
  const { getModuleBySlug, canAccessModule } = load('modules/moduleCatalog');
  const slug = 'social-marketing';
  const user = { role: 'staff', enabledModules: [slug] };
  assert.equal(getModuleBySlug(slug).name, 'Phòng Marketing AI');
  assert.equal(canAccessModule(user, slug), false);
  for (const code of ['marketing:read', 'marketing:manage', '*']) {
    assert.ok(canAccessModule({ ...user, permissions: [code] }, slug));
    assert.equal(canAccessModule({ ...user, permissions: [code], enabledModules: ['marketing'] }, slug), false);
  }
  assert.ok(canAccessModule({ ...user, role: 'admin' }, slug));
});

test('Vietnam date, leap month and year changes', () => {
  assert.equal(vnDate(new Date('2027-12-31T17:00:00Z')), '2028-01-01');
  assert.deepEqual(monthRange('2028-02'), { startDate: '2028-02-01', endDate: '2028-02-29' });
  assert.equal(monthRange('2027-12', 1).startDate, '2028-01-01');
  assert.equal(monthRange('2028-01', -1).endDate, '2027-12-31');
});

const draft = {
  brief: '  Ra mắt sản phẩm  ', start: '2099-01-01', end: '2099-01-02', times: ['18:00','09:00'],
  accounts: ['Facebook','Facebook','Zalo','TikTok','Facebook'].map((platform,i) => ({
    platform, _id: String(i), isConnected: i !== 4,
  })),
};

test('draft uses selected connected accounts and manual review without immediate posting', () => {
  const p = buildPlan(draft);
  assert.deepEqual(p.integrationIds, { Facebook: ['0','1'], Zalo: ['2'] });
  assert.deepEqual(p.postingTimes, ['09:00','18:00']);
  assert.equal(p.postsPerDay, 2);
  assert.equal(p.publishMode, 'manual');
  assert.equal(p.publishNow, false);
  assert.equal(p.campaignType, 'campaign');
  assert.equal(p.sourceBrief, draft.brief.trim());
  for (const patch of [{ brief: ' ' }, { times: ['09:00','09:00'] }, { times: ['24:00'] },
    { accounts: [] }, { start: '2099-12-31' }, { start: '2000-01-01' }]) {
    assert.throws(() => buildPlan({ ...draft, ...patch }));
  }
});

test('campaign requests unwrap ERP data, encode IDs and use distinct mutation routes', async () => {
  const calls = [];
  const { campaigns } = api(async (url, options) => { calls.push({ url, ...options }); return { data: { ok: true } }; });
  assert.ok((await campaigns.list(2, signal)).ok);
  await campaigns.calendar('2028-02', signal);
  await campaigns.change('a/b','pause',signal);
  await campaigns.post('a/b','s?','content',signal,' abc ');
  await campaigns.post('a/b','s?','reject',signal,' reason ');
  assert.deepEqual(calls.map(c => c.url), [
    '/marketing-campaigns?page=2&limit=15',
    '/marketing-campaigns/calendar?startDate=2028-02-01&endDate=2028-02-29',
    '/marketing-campaigns/a%2Fb/pause',
    '/marketing-campaigns/a%2Fb/slots/s%3F/content',
    '/marketing-campaigns/a%2Fb/slots/s%3F/reject',
  ]);
  assert.equal(calls[2].method, 'POST');
  assert.equal(calls[3].method, 'PATCH');
  assert.deepEqual(calls[3].body, { bodyText: 'abc' });
  assert.deepEqual(calls[4].body, { reason: 'reason' });
});

test('creation checks the server job ID and reads progress without resubmitting', async () => {
  const calls = [];
  const { campaigns } = api(async (url, options) => {
    calls.push({ url, ...options });
    return { data: options.method ? { jobId: 'key' } : { state: 'running' } };
  });
  await campaigns.start(buildPlan(draft), 'key', signal);
  assert.equal(calls[0].headers['Idempotency-Key'], 'key');
  assert.equal((await campaigns.status('key', signal)).state, 'running');
  assert.equal(calls[1].url, '/marketing-campaigns/creation-jobs/key');
  assert.equal(calls[1].method, undefined);
  await assert.rejects(campaigns.start(buildPlan(draft), 'different', signal), /chưa xác nhận/);
});

test('cancel propagates to an in-flight request', async () => {
  const controller = new AbortController();
  const { campaigns } = api((_, options) => new Promise((_, reject) => {
    options.signal.addEventListener('abort', () => reject(new Error('aborted')));
  }));
  const pending = campaigns.detail('abc', controller.signal);
  controller.abort();
  await assert.rejects(pending);
});

test('rotation and per-week media assignments match the schedule and keep Zalo on images', () => {
  const { schedule, applyWeek } = api();
  const p = buildPlan({ ...draft, times: ['09:00'], end: '2099-01-17' });
  const slots = schedule(p);
  assert.equal(slots.length, 17);
  assert.equal(slots[0].platform, 'Facebook');
  assert.equal(slots[1].platform, 'Zalo');
  assert.equal(slots[16].date, '2099-01-17');
  p.aiMediaTypes[0] = 'video';
  const updated = applyWeek(p, 0);
  assert.equal(updated.aiMediaTypes[7], 'image');
  assert.equal(updated.aiMediaTypes[14], 'video');
  assert.equal(p.aiMediaTypes[14], 'image');
  assert.throws(() => buildPlan({ ...draft, end: '2099-05-01' }));
  assert.throws(() => buildPlan({ ...draft, end: '2099-04-02', times: ['08:00','09:00','10:00','11:00','12:00'] }));
});

test('estimate only requests a price for the selected plan', async () => {
  const plan = buildPlan(draft);
  const { campaigns } = api(async (url, options) => {
    assert.equal(url, '/marketing-campaigns/estimate-ai');
    assert.equal(options.body, plan);
    return { data: { estimatedCredits: 24 } };
  });
  assert.equal((await campaigns.estimate(plan, signal)).estimatedCredits, 24);
});
