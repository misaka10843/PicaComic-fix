const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const script = readFileSync(path.join(__dirname, '../assets/comic_sources/jm.js'), 'utf8');

function source(settings = {}, data = {}) {
  const calls = [];
  const context = vm.createContext({
    console: { error() {} },
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref(),
    ComicSource: class {
      loadSetting(key) { return settings[key] ?? this.settings[key]?.default; }
      loadData(key) { return data[key]; }
      saveData(key, value) { data[key] = value; }
      get isLogged() { return false; }
    },
    Comic: class { constructor(value) { Object.assign(this, value); } },
    Network: {
      get: async url => { calls.push(url); throw new Error('offline'); },
      post: async () => { throw new Error('offline'); },
    },
    sendMessage: () => false,
    UI: { showMessage() {}, showDialog: async () => {} },
    Convert: {},
  });
  const jm = vm.runInContext(`${script}\nnew JM()`, context);
  jm.convertData = value => value;
  jm.getApiHeaders = () => ({});
  return { jm, context, calls, data, settings };
}

function response(value, status = 200) {
  return { status, body: JSON.stringify({ data: JSON.stringify(value) }) };
}

test('list tags preserve specific labels, deduplicate categories and tolerate missing fields', () => {
  const { jm } = source();
  const comic = jm.parseComic({ id: 1, name: 'fixture', tags: ['AI繪圖', { name: '全彩' }], category: { title: '全彩' } });
  assert.deepEqual(Array.from(comic.tags), ['AI繪圖', '全彩']);
  assert.equal(jm.parseComic({ id: 2, name: 'fixture' }).subTitle, '');
});

test('missing list tags use bounded concurrency, stable ordering, and detail cache', async () => {
  const { jm } = source();
  let active = 0, maximum = 0, requests = 0;
  jm.get = async () => {
    active++; requests++; maximum = Math.max(maximum, active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return JSON.stringify({ tags: ['AI繪圖'] });
  };
  const items = Array.from({ length: 12 }, (_, id) => ({ id, name: 'fixture' }));
  const comics = await jm.parseComics(items);
  assert.equal(maximum, 4);
  assert.deepEqual(Array.from(comics, c => c.id), items.map(c => String(c.id)));
  assert.ok(comics.every(c => c.tags.includes('AI繪圖')));
  await jm.parseComics(items);
  assert.equal(requests, 12);
});

test('provided tags and disabled enrichment do not fetch details', async () => {
  const { jm } = source({ completeListTags: false });
  jm.get = () => { throw new Error('unexpected request'); };
  const comics = await jm.parseComics([{ id: 1, tag_list: ['全彩'] }, { id: 2 }]);
  assert.equal(comics[0].tags[0], '全彩');
  assert.equal(comics[1].tags.length, 0);
});

test('failed detail enrichment preserves the comic and retries on next load', async () => {
  const { jm } = source();
  let calls = 0;
  jm.get = async () => { calls++; throw new Error('offline'); };
  const items = [{ id: 1, name: 'fixture' }];
  assert.equal((await jm.parseComics(items))[0].title, 'fixture');
  await jm.parseComics(items);
  assert.equal(calls, 2);
});

test('domain refresh tries secondary publisher and rejects malformed hosts', async () => {
  const { jm, context, calls } = source();
  context.Network.get = async url => {
    calls.push(url);
    if (calls.length === 1) throw new Error('offline');
    return { status: 200, body: JSON.stringify({ Server: ['new.example', 'https://bad.example/x', 'new.example'] }) };
  };
  await jm.refreshApiDomains(false);
  assert.equal(calls.length, 2);
  assert.equal(jm.baseUrl, 'https://new.example');
});

test('failed refresh keeps the last saved domains and image host', async () => {
  const { jm, data } = source({}, { apiDomains: ['saved.example'], imageHost: 'https://img.example' });
  await jm.init();
  assert.equal(jm.baseUrl, 'https://saved.example');
  assert.equal(jm.imageUrl, 'https://img.example');
  assert.equal(data.apiDomains[0], 'saved.example');
});

test('a list request waits for startup refresh and rewrites the old host', async () => {
  const { jm } = source();
  const old = jm.baseUrl;
  let release;
  jm.initializeNetwork = async () => {
    await new Promise(resolve => { release = resolve; });
    jm.overwriteApiDomains(['new.example']);
    jm.imageSetting = jm.loadSetting('imageStream');
  };
  let requested;
  jm.getOnce = async url => { requested = url; return '[]'; };
  const pending = jm.get(`${old}/promote?page=0`);
  assert.equal(requested, undefined);
  release();
  await pending;
  assert.equal(requested, 'https://new.example/promote?page=0');
});

test('automatic selection fails over on HTTP 500 without replaying POST', async () => {
  const { jm, context } = source({ autoSelectStreams: true });
  jm.ready = Promise.resolve();
  jm.imageSetting = '1';
  jm.overwriteApiDomains(['bad.example', 'good.example']);
  context.Network.get = async url => url.includes('bad.example') ? { status: 500 } : response([]);
  assert.equal(await jm.get('https://bad.example/promote'), '[]');
  assert.equal(jm.baseUrl, 'https://good.example');
  let posts = 0;
  context.Network.post = async () => { posts++; return { status: 500 }; };
  await assert.rejects(jm.post(`${jm.baseUrl}/daily_chk`, ''), /500/);
  assert.equal(posts, 1);
});

test('401 is surfaced without moving the request to another account domain', async () => {
  const { jm, context } = source({ autoSelectStreams: true });
  jm.ready = Promise.resolve(); jm.imageSetting = '1';
  let count = 0;
  context.Network.get = async () => { count++; return { status: 401, body: '{"errorMsg":"請先登入會員"}' }; };
  await assert.rejects(jm.get(`${jm.baseUrl}/favorite`), e => String(e).includes('請先登入會員'));
  assert.equal(count, 1);
});

test('all failed probes settle and preserve current API and image selections', async () => {
  const { jm, data } = source();
  const api = jm.baseUrl, image = jm.imageUrl;
  await jm.measureStreams(false);
  assert.equal(jm.baseUrl, api);
  assert.equal(jm.imageUrl, image);
  assert.equal(data.streamResults.api.length, 4);
  assert.ok(data.streamResults.images.every(e => e.ms === null));
});

test('image probes reject HTML and empty images, then apply a valid stream', async () => {
  const { jm, context, data } = source();
  jm.overwriteApiDomains(['api.example']);
  context.Network.get = async url => {
    const index = new URL(url).searchParams.get('app_img_shunt');
    return response({ img_host: `https://img${index}.example` });
  };
  context.Network.fetchBytes = async (_, url) => ({
    status: 200,
    headers: { 'content-type': url.includes('img1.') ? 'text/html' : 'image/jpeg' },
    body: url.includes('img2.') ? [] : [1, 2, 3],
  });
  await jm.measureStreams(false);
  assert.equal(data.streamResults.images[0].ms, null);
  assert.equal(data.streamResults.images[1].ms, null);
  assert.match(jm.imageUrl, /img[34]\.example/);
});

test('manual API changes supersede a previous automatic choice', () => {
  const { jm, settings } = source({ apiDomain: '1' });
  jm.overwriteApiDomains(['one.example', 'two.example', 'three.example']);
  void jm.baseUrl;
  jm.selectedApiIndex = 1;
  assert.equal(jm.baseUrl, 'https://two.example');
  settings.apiDomain = '3';
  assert.equal(jm.baseUrl, 'https://three.example');
});

test('timeouts reject instead of leaving a never-ending selection', async () => {
  const { jm } = source();
  const keepAlive = setTimeout(() => {}, 100);
  try { await assert.rejects(jm.bounded(new Promise(() => {}), 5), /连接超时/); }
  finally { clearTimeout(keepAlive); }
});

test('an unavailable image setting endpoint does not block an otherwise working list', async () => {
  const { jm, context } = source();
  jm.ready = Promise.resolve();
  context.Network.get = async url => url.includes('/setting') ? { status: 500 } : response([]);
  assert.equal(await jm.get(`${jm.baseUrl}/promote`), '[]');
});
