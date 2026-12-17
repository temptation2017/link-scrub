const $ = (id) => document.getElementById(id);

async function load() {
  const o = Object.assign({}, LinkScrub.DEFAULT_OPTIONS, await chrome.storage.sync.get(LinkScrub.DEFAULT_OPTIONS));
  $('extra').value = (o.extraParams || []).join(', ');
  $('keep').value = (o.keepParams || []).join(', ');
  $('unwrap').checked = o.unwrap !== false;
}

async function save() {
  await chrome.storage.sync.set({
    extraParams: LinkScrub.parseList($('extra').value),
    keepParams: LinkScrub.parseList($('keep').value),
    unwrap: $('unwrap').checked,
  });
  $('status').textContent = '已保存';
  setTimeout(() => { $('status').textContent = ''; }, 1500);
}

document.addEventListener('DOMContentLoaded', () => {
  load();
  $('save').addEventListener('click', save);
  $('reset').addEventListener('click', async () => {
    await chrome.storage.sync.set(LinkScrub.DEFAULT_OPTIONS);
    await load();
    $('status').textContent = '已恢复默认';
  });
  $('rules').replaceChildren(...LinkScrub.SITE_RULES.map((r) => {
    const li = document.createElement('li');
    li.textContent = `${r.hosts.join(' / ')}：${r.params.join('、')}`;
    return li;
  }));
});
