// 在真实 Chrome 中加载扩展，检查弹窗、设置页和后台复制流程
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const shots = process.env.SHOT_DIR || '';
let failures = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : '  ' + extra}`);
  if (!cond) failures++;
}

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end('<!doctype html><title>样例页</title><a id="l" href="https://example.org/article?utm_source=feed&id=7&fbclid=abc">示例链接</a>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'link-scrub-'));
const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  pipe: true,
  userDataDir: profile,
  enableExtensions: [root],
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

try {
  const swTarget = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/src/background.js'), { timeout: 15000 });
  const extId = new URL(swTarget.url()).host;
  const sw = await swTarget.worker();
  check('扩展后台 service worker 已加载', !!extId, swTarget.url());
  const errors = [];
  const origin = `chrome-extension://${extId}`;
  const ctx = browser.defaultBrowserContext();
  await ctx.overridePermissions(origin, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
  await ctx.overridePermissions(`http://127.0.0.1:${port}`, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);

  // 弹窗
  const popup = await browser.newPage();
  popup.on('pageerror', (e) => errors.push('popup: ' + e.message));
  popup.on('console', (m) => { if (m.type() === 'error') errors.push('popup console: ' + m.text()); });
  await popup.setViewport({ width: 400, height: 520 });
  await popup.goto(`chrome-extension://${extId}/src/popup.html`);
  await popup.$eval('#input', (el) => { el.value = 'https://www.google.com/url?q=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabc%26si%3Dxyz%26t%3D42&sa=D'; el.dispatchEvent(new Event('input')); });
  const out = await popup.$eval('#output', (el) => el.value);
  check('弹窗：解开跳转并去掉 YouTube si', out === 'https://www.youtube.com/watch?v=abc&t=42', out);
  const removed = await popup.$$eval('#removed li', (els) => els.map((e) => e.textContent));
  check('弹窗：列出移除的参数', removed.some((t) => t.startsWith('si=')), JSON.stringify(removed));
  const unwrap = await popup.$$eval('#unwrapped li', (els) => els.length);
  check('弹窗：显示被解开的跳转链接', unwrap === 1, String(unwrap));

  await popup.bringToFront();
  await popup.click('#copy');
  await popup.waitForFunction(() => document.getElementById('status').textContent.length > 0);
  const status = await popup.$eval('#status', (el) => el.textContent);
  let clip = '';
  try { clip = await popup.evaluate(() => navigator.clipboard.readText()); } catch (e) { clip = '(读取失败: ' + e.message + ')'; }
  check('弹窗：复制按钮写入剪贴板', status === '已复制' && clip === 'https://www.youtube.com/watch?v=abc&t=42', `${status} / ${clip}`);
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await popup.screenshot({ path: path.join(shots, 'popup.png') }); }

  await popup.$eval('#input', (el) => { el.value = 'chrome://settings'; el.dispatchEvent(new Event('input')); });
  check('弹窗：非 http(s) 链接禁用复制', await popup.$eval('#copy', (el) => el.disabled));

  // 后台：模拟右键菜单点击，经 offscreen 文档写剪贴板
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.bringToFront();
  await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await cleanAndCopy('https://shop.example.com/item?id=5&utm_campaign=spring&gclid=zzz', tab && tab.id);
  });
  let clip2 = '';
  try { clip2 = await page.evaluate(() => navigator.clipboard.readText()); } catch (e) { clip2 = '(读取失败: ' + e.message + ')'; }
  const badges = await sw.evaluate(async () => { const tabs = await chrome.tabs.query({}); return Promise.all(tabs.map((t) => chrome.action.getBadgeText({ tabId: t.id }))); });
  check('后台：右键/快捷键流程经 offscreen 写入剪贴板', clip2 === 'https://shop.example.com/item?id=5', clip2);
  check('后台：复制成功后显示 ✓ 角标', badges.includes('✓'), JSON.stringify(badges));

  const menus = await sw.evaluate(() => new Promise((resolve) => {
    // contextMenus 没有查询接口，重新注册一次，用 lastError 判断是否已存在
    const ids = ['link-scrub-link', 'link-scrub-page'];
    let dup = 0, done = 0;
    ids.forEach((id) => chrome.contextMenus.create({ id, title: 'x', contexts: ['all'] }, () => {
      if (chrome.runtime.lastError) dup++;
      else chrome.contextMenus.remove(id);
      if (++done === ids.length) resolve(dup);
    }));
  }));
  check('后台：两个右键菜单已注册', menus === 2, String(menus));

  // 设置页
  const opt = await browser.newPage();
  opt.on('pageerror', (e) => errors.push('options: ' + e.message));
  await opt.goto(`chrome-extension://${extId}/src/options.html`);
  await opt.waitForSelector('#rules li');
  const ruleCount = await opt.$$eval('#rules li', (els) => els.length);
  check('设置页：展示内置站点规则', ruleCount >= 5, String(ruleCount));
  await opt.type('#extra', 'share_token');
  await opt.click('#save');
  await opt.waitForFunction(() => document.getElementById('status').textContent === '已保存');
  await popup.reload();
  await popup.$eval('#input', (el) => { el.value = 'https://example.com/?share_token=1&a=2'; el.dispatchEvent(new Event('input')); });
  const out2 = await popup.$eval('#output', (el) => el.value);
  check('设置：额外移除参数生效', out2 === 'https://example.com/?a=2', out2);
  if (shots) await opt.screenshot({ path: path.join(shots, 'options.png'), fullPage: true });

  check('页面无脚本错误', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('端到端流程执行', false, e.stack);
} finally {
  await browser.close();
  server.close();
  fs.rmSync(profile, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} 项失败` : '\n全部通过');
process.exit(failures ? 1 : 0);
