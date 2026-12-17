chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'link-scrub-copy') return false;
  const ta = document.getElementById('clip');
  ta.value = msg.text;
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  sendResponse({ ok });
  return false;
});
