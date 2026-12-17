const test = require('node:test');
const assert = require('node:assert/strict');
const { clean, parseList } = require('../src/clean.js');

const out = (u, o) => clean(u, o).output;

test('移除通用追踪参数，保留业务参数及原始顺序', () => {
  const r = clean('https://example.com/a?b=2&utm_source=news&id=3&fbclid=abc&a=1');
  assert.equal(r.output, 'https://example.com/a?b=2&id=3&a=1');
  assert.deepEqual(r.removed.map((x) => x.name), ['utm_source', 'fbclid']);
  assert.equal(r.changed, true);
});

test('没有追踪参数时保持原样', () => {
  const u = 'https://example.com/search?q=hello%20world&page=2#top';
  const r = clean(u);
  assert.equal(r.output, u);
  assert.equal(r.changed, false);
});

test('保留未改动参数的原始编码', () => {
  assert.equal(out('https://example.com/?q=a+b%2Fc&utm_medium=x&z=%E4%B8%AD'), 'https://example.com/?q=a+b%2Fc&z=%E4%B8%AD');
});

test('参数名大小写不敏感，utm 前缀全部移除', () => {
  assert.equal(out('https://example.com/?UTM_Campaign=a&FbClid=b&x=1'), 'https://example.com/?x=1');
});

test('全部参数被移除时去掉问号，保留片段', () => {
  assert.equal(out('https://example.com/p?utm_source=a#sec'), 'https://example.com/p#sec');
});

test('站点规则只在对应站点生效', () => {
  assert.equal(out('https://www.youtube.com/watch?v=abc&si=xyz&t=30'), 'https://www.youtube.com/watch?v=abc&t=30');
  assert.equal(out('https://youtu.be/abc?si=xyz'), 'https://youtu.be/abc');
  assert.equal(out('https://example.com/?si=xyz'), 'https://example.com/?si=xyz');
  assert.equal(out('https://www.bilibili.com/video/BV1xx411c7mD?p=2&spm_id_from=333.788&vd_source=ab'), 'https://www.bilibili.com/video/BV1xx411c7mD?p=2');
  assert.equal(out('https://x.com/someone/status/1?s=20&t=abc'), 'https://x.com/someone/status/1');
});

test('Amazon 路径中的 /ref= 片段被移除', () => {
  const r = clean('https://www.amazon.com/Some-Book/dp/1234567890/ref=sr_1_3?keywords=book&th=1');
  assert.equal(r.output, 'https://www.amazon.com/Some-Book/dp/1234567890?th=1');
  assert.ok(r.removed.some((x) => x.kind === 'path'));
  assert.equal(out('https://example.com/ref=abc'), 'https://example.com/ref=abc');
});

test('解开跳转包装链接并继续清理', () => {
  const r = clean('https://www.google.com/url?q=https%3A%2F%2Fexample.org%2Fp%3Futm_medium%3De%26k%3D1&sa=D');
  assert.equal(r.output, 'https://example.org/p?k=1');
  assert.equal(r.unwrapped.length, 1);
  assert.equal(out('https://link.zhihu.com/?target=https%3A//example.org/%3Fgclid%3D1'), 'https://example.org/');
  assert.equal(out('https://nam.safelinks.protection.outlook.com/?url=https%3A%2F%2Fexample.org%2Fa%3Futm_source%3Dm&data=x'), 'https://example.org/a');
});

test('可关闭解开跳转', () => {
  const u = 'https://www.google.com/url?q=https%3A%2F%2Fexample.org%2F&sa=D';
  assert.equal(out(u, { unwrap: false }), u);
});

test('跳转目标不是 http(s) 时不解开', () => {
  const u = 'https://www.google.com/url?q=javascript%3Aalert(1)';
  assert.equal(out(u), u);
});

test('自定义额外移除与保留', () => {
  assert.equal(out('https://example.com/?share_token=1&a=2', { extraParams: ['Share_Token'] }), 'https://example.com/?a=2');
  assert.equal(out('https://example.com/?utm_source=1&a=2', { keepParams: ['utm_source'] }), 'https://example.com/?utm_source=1&a=2');
  assert.equal(out('https://example.com/?ref=1', { extraParams: ['ref'], keepParams: ['ref'] }), 'https://example.com/?ref=1');
});

test('非法输入给出错误', () => {
  assert.equal(clean('').error, '链接为空');
  assert.equal(clean('not a url').ok, false);
  assert.equal(clean('chrome://extensions').error, '只处理 http/https 链接');
  assert.equal(clean('javascript:alert(1)').ok, false);
});

test('首尾空白被忽略', () => {
  assert.equal(out('  https://example.com/?fbclid=1 \n'), 'https://example.com/');
});

test('parseList 支持多种分隔符', () => {
  assert.deepEqual(parseList('a, b，c\nd;e；'), ['a', 'b', 'c', 'd', 'e']);
});
