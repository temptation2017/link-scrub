const $ = (id) => document.getElementById(id);
let options = Object.assign({}, LinkScrub.DEFAULT_OPTIONS);

async function loadOptions() {
  const stored = await chrome.storage.sync.get(LinkScrub.DEFAULT_OPTIONS);
  options = Object.assign({}, LinkScrub.DEFAULT_OPTIONS, stored);
}

function render() {
  const r = LinkScrub.clean($('input').value, options);
  $('output').value = r.ok ? r.output : '';
  $('copy').disabled = !r.ok;
  if (!r.ok) {
    $('detail').hidden = true;
    $('status').textContent = $('input').value.trim() ? r.error : '';
    return;
  }
  $('status').textContent = r.changed ? '' : '没有需要清理的内容';
  $('detail').hidden = !(r.removed.length || r.unwrapped.length);
  $('unwrapped-box').hidden = !r.unwrapped.length;
  $('unwrapped').replaceChildren(...r.unwrapped.map((u) => { const li = document.createElement('li'); li.textContent = u; return li; }));
  $('removed-count').textContent = r.removed.length ? `(${r.removed.length})` : '';
  const items = r.removed.map((x) => {
    const li = document.createElement('li');
    li.textContent = x.kind === 'path' ? `路径 ${x.name}` : (x.value ? `${x.name}=${safeDecode(x.value)}` : x.name);
    return li;
  });
  if (!items.length) { const li = document.createElement('li'); li.textContent = '无'; items.push(li); }
  $('removed').replaceChildren(...items);
}

function safeDecode(v) {
  try { return decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { return v; }
}

async function readCurrentTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab && tab.url ? tab.url : '';
  } catch (e) { return ''; }
}

async function copy() {
  const text = $('output').value;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    $('status').textContent = '已复制';
  } catch (e) {
    $('output').select();
    $('status').textContent = document.execCommand('copy') ? '已复制' : '复制失败，请手动复制';
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadOptions();
  $('input').value = await readCurrentTab();
  render();
  $('input').addEventListener('input', render);
  $('copy').addEventListener('click', copy);
  $('use-tab').addEventListener('click', async () => { $('input').value = await readCurrentTab(); render(); });
  $('open-options').addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });
});

chrome.storage.onChanged.addListener(async () => { await loadOptions(); render(); });
