importScripts('clean.js');

const MENU_LINK = 'link-scrub-link';
const MENU_PAGE = 'link-scrub-page';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_LINK, title: '复制干净的链接地址', contexts: ['link'] });
    chrome.contextMenus.create({ id: MENU_PAGE, title: '复制本页的干净链接', contexts: ['page', 'frame'] });
  });
});

async function loadOptions() {
  const stored = await chrome.storage.sync.get(LinkScrub.DEFAULT_OPTIONS);
  return Object.assign({}, LinkScrub.DEFAULT_OPTIONS, stored);
}

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (contexts.length) return;
  await chrome.offscreen.createDocument({
    url: 'src/offscreen.html',
    reasons: ['CLIPBOARD'],
    justification: '把清理后的链接写入剪贴板',
  });
}

async function copyText(text) {
  await ensureOffscreen();
  const res = await chrome.runtime.sendMessage({ type: 'link-scrub-copy', text });
  return !!(res && res.ok);
}

async function flashBadge(tabId, text, color) {
  if (tabId == null) return;
  await chrome.action.setBadgeBackgroundColor({ tabId, color });
  await chrome.action.setBadgeText({ tabId, text });
  setTimeout(() => chrome.action.setBadgeText({ tabId, text: '' }), 2000);
}

async function cleanAndCopy(rawUrl, tabId) {
  const opts = await loadOptions();
  const r = LinkScrub.clean(rawUrl, opts);
  if (!r.ok) {
    await flashBadge(tabId, '!', '#b91c1c');
    return r;
  }
  const ok = await copyText(r.output);
  await flashBadge(tabId, ok ? '✓' : '×', ok ? '#15803d' : '#b91c1c');
  return r;
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const url = info.menuItemId === MENU_LINK ? info.linkUrl : (info.pageUrl || (tab && tab.url));
  if (url) cleanAndCopy(url, tab && tab.id);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'copy-clean-current') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.url) cleanAndCopy(tab.url, tab.id);
});
