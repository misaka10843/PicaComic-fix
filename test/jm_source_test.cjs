const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { parseHTML } = require('linkedom');
class HtmlElement {
  constructor(element) { this.element = element; }
  get text() { return this.element.textContent; }
  get attributes() { return Object.fromEntries(Array.from(this.element.attributes, a => [a.name, a.value])); }
  querySelector(selector) { const e = this.element.querySelector(selector); return e ? new HtmlElement(e) : null; }
  querySelectorAll(selector) { return Array.from(this.element.querySelectorAll(selector), e => new HtmlElement(e)); }
}
class HtmlDocument extends HtmlElement {
  constructor(html) { super(parseHTML(html).document); }
  dispose() {}
}

const script = readFileSync(path.join(__dirname, '../assets/comic_sources/jm.js'), 'utf8');

function source(settings = {}, data = {}) {
  const calls = [];
  const context = vm.createContext({
    console: { error() {}, log() {} },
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
    HtmlDocument,
  });
  const jm = vm.runInContext(`${script}\nnew JM()`, context);
  jm.convertData = value => value;
  jm.getApiHeaders = () => ({});
  return { jm, context, calls, data, settings };
}

function response(value, status = 200) {
  return { status, body: JSON.stringify({ data: JSON.stringify(value) }) };
}

function webFixture(count = 80) {
  return `<div class="well well-sm"><span class="text-white">161</span> 搜索结果</div>` +
    Array.from({ length: count }, (_, i) => `<div class="list-col"><a href="/album/${i + 1}/fixture"><img title="fixture"></a><span class="video-title">A &amp; B</span><a href="/search/photos?main_tag=2">Author</a><div class="tags"><a>AI繪圖</a><a>全彩</a></div><div class="category-icon"><div class="label-category">全彩</div></div></div>`).join('') +
    '<div class="pagination"><a href="?page=3">3</a></div>';
}

test('80 webpage cards include decoded tags in one request without API initialization', async () => {
  const { jm, context, calls } = source({ webDomain: 'list.example', completeListTags: true });
  context.Network.get = async url => { calls.push(url); return { status: 200, body: webFixture() }; };
  const result = await jm.search.load(' AI & test ', ['mv_m'], 2);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /\/search\/photos\?o=mv&t=m&page=2&main_tag=0&search_query=AI%20%26%20test$/);
  assert.equal(result.comics.length, 80);
  assert.deepEqual(Array.from(result.comics[0].tags), ['AI繪圖', '全彩']);
  assert.equal(result.comics[0].title, 'A & B');
  assert.equal(result.comics[0].subTitle, 'Author');
  assert.equal(result.maxPage, 3);
});

test('publisher discovery ignores app links, caches mirrors and remembers a working mirror', async () => {
  const { jm, context, calls, data } = source();
  context.Network.get = async url => {
    calls.push(url);
    if (url === 'https://jmcomicgo.org') return { status: 200, body: '<div class="china"><span>https://bad.example</span></div><div class="first_line"><span>https://good.example</span></div><div class="app"><span>https://app.example</span></div>' };
    if (url.startsWith('https://bad.example')) throw new Error('offline');
    return { status: 200, body: webFixture(1) };
  };
  await jm.categoryComics.load('latest', '0', ['mr'], 1);
  await jm.categoryComics.load('latest', '0', ['mr'], 2);
  assert.equal(calls.length, 4);
  assert.equal(data.webDomains[0], 'https://good.example');
  assert.ok(!calls.some(url => url.includes('app.example')));
});

test('empty search is valid but verification pages and unsafe custom domains fail', async () => {
  const { jm } = source();
  assert.equal(jm.parseWebList('<div class="well well-sm">0 搜索结果</div>', 1).comics.length, 0);
  assert.throws(() => jm.parseWebList('<title>Just a moment</title>', 1), /没有可识别/);
  for (const host of ['https://host.example/path', 'https://user@host.example', 'http://host.example']) assert.throws(() => jm.webOrigin(host));
});

test('list tags preserve specific labels, deduplicate categories and tolerate missing fields', () => {
  const { jm } = source();
  const comic = jm.parseComic({ id: 1, name: 'fixture', tags: ['AI繪圖', { name: '全彩' }], category: { title: '全彩' } });
  assert.deepEqual(Array.from(comic.tags), ['AI繪圖', '全彩']);
  assert.equal(jm.parseComic({ id: 2, name: 'fixture' }).subTitle, '');
});

test('API lists never fetch details even with the legacy setting enabled', async () => {
  const { jm } = source({ completeListTags: true });
  jm.get = () => { throw new Error('unexpected detail request'); };
  jm.tagCache.set('2', { tags: ['AI繪圖'], time: Date.now() });
  const items = Array.from({ length: 80 }, (_, id) => ({ id, name: 'fixture' }));
  const comics = await jm.parseComics(items);
  assert.deepEqual(Array.from(comics, c => c.id), items.map(c => String(c.id)));
  assert.equal(comics[2].tags[0], 'AI繪圖');
  assert.equal(comics[3].tags.length, 0);
});

test('provided tags and disabled enrichment do not fetch details', async () => {
  const { jm } = source({ completeListTags: false });
  jm.get = () => { throw new Error('unexpected request'); };
  const comics = await jm.parseComics([{ id: 1, tag_list: ['全彩'] }, { id: 2 }]);
  assert.equal(comics[0].tags[0], '全彩');
  assert.equal(comics[1].tags.length, 0);
});

test('expired tags do not cause background detail requests', async () => {
  const { jm } = source();
  jm.tagCache.set('1', { tags: ['old'], time: 0 });
  jm.get = () => { throw new Error('unexpected request'); };
  const comics = await jm.parseComics([{ id: 1, name: 'fixture' }]);
  assert.equal(comics[0].title, 'fixture');
  assert.equal(comics[0].tags.length, 0);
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

test('domain refresh displays request failures instead of hiding them behind a generic title', async () => {
  const { jm, context } = source();
  let shown;
  context.UI.showDialog = async (title, content) => { shown = { title, content }; };
  context.Network.get = async () => { throw new Error('Failed to load libsqlite3.so'); };
  await jm.refreshApiDomains(true);
  assert.equal(shown.title, '更新失败');
  assert.match(shown.content, /失败原因/);
  assert.match(shown.content, /请求失败（\d+ ms）/);
  assert.match(shown.content, /libsqlite3\.so/);
  assert.match(shown.content, /tos-cn-hongkong/);
  assert.match(shown.content, /tos-ap-southeast-1/);
});

test('domain refresh distinguishes successful HTTP from an invalid decoded server list', async () => {
  const { jm, context } = source();
  let content;
  context.UI.showDialog = async (_, message) => { content = message; };
  context.Network.get = async () => ({ status: 200, body: '{"Server":[]}' });
  await jm.refreshApiDomains(true);
  assert.match(content, /解密\/解析失败/);
  assert.match(content, /响应中没有有效 API 域名/);
});

test('a failed image setting request does not undo or misreport a successful domain update', async () => {
  const { jm, context, data } = source();
  let actions, message;
  context.UI.showDialog = async (_, __, value) => { actions = value; };
  context.UI.showMessage = value => { message = value; };
  context.Network.get = async () => ({ status: 200, body: '{"Server":["new.example"]}' });
  jm.refreshImgUrl = async () => { throw new Error('HTTP 500'); };
  await jm.refreshApiDomains(true);
  await actions[1].callback();
  assert.equal(data.apiDomains[0], 'new.example');
  assert.match(message, /API 域名已更新/);
  assert.match(message, /图片分流刷新失败.*HTTP 500/);
});
