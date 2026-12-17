// 链接清理核心：只做字符串处理，不发网络请求。
(function (root) {
  'use strict';

  // 所有站点都视为追踪参数的名字（小写比较）
  const GLOBAL_PARAMS = [
    'fbclid', 'gclid', 'gclsrc', 'dclid', 'gbraid', 'wbraid', 'gad_source', 'gad_campaignid',
    'msclkid', 'twclid', 'ttclid', 'yclid', 'ysclid', 'li_fat_id', 'rdt_cid', 'epik',
    'mc_cid', 'mc_eid', '_hsenc', '_hsmi', '__hssc', '__hstc', '__hsfp', 'mkt_tok',
    'vero_id', 'vero_conv', 'oly_anon_id', 'oly_enc_id', 'wickedid', '_openstat',
    'igshid', 'igsh', 's_cid', 'ml_subscriber', 'ml_subscriber_hash',
  ];
  const GLOBAL_PREFIXES = ['utm_'];

  // 只在特定站点清理的参数
  const SITE_RULES = [
    { hosts: ['youtube.com', 'youtu.be'], params: ['si', 'feature', 'pp'] },
    { hosts: ['open.spotify.com'], params: ['si', 'context', 'nd'] },
    { hosts: ['bilibili.com'], params: ['spm_id_from', 'vd_source', 'share_source', 'share_medium',
      'share_plat', 'share_session_id', 'share_tag', 'share_times', 'timestamp', 'unique_k',
      'buvid', 'is_story_h5', 'mid', 'plat_id', 'up_id', 'bbid', 'ts'] },
    { hosts: ['b23.tv'], params: ['share_source', 'share_medium', 'share_plat', 'share_session_id', 'share_tag'] },
    { hosts: ['zhihu.com'], params: ['utm_psn', 'utm_id', 'utm_oi'] },
    { hosts: ['amazon.com', 'amazon.cn', 'amazon.co.jp', 'amazon.de', 'amazon.co.uk'],
      params: ['ref', 'ref_', 'tag', 'linkcode', 'pd_rd_r', 'pd_rd_w', 'pd_rd_wg', 'pf_rd_p',
        'pf_rd_r', 'psc', 'content-id', 'dib', 'dib_tag', 'crid', 'keywords', 'qid', 'sr', 'sprefix'] },
    { hosts: ['twitter.com', 'x.com'], params: ['s', 't', 'ref_src', 'ref_url'] },
    { hosts: ['reddit.com'], params: ['share_id', 'correlation_id', 'ref', 'ref_source', 'rdt'] },
    { hosts: ['taobao.com', 'tmall.com'], params: ['spm', 'scm', 'pvid', 'utparam'] },
    { hosts: ['jd.com'], params: ['utm_source', 'gx', 'gxd', 'ad_od'] },
  ];

  // 跳转包装链接：取出其中的真实地址
  const REDIRECTORS = [
    { host: /(^|\.)google\.[a-z.]+$/, path: /^\/url$/, keys: ['q', 'url'] },
    { host: /(^|\.)safelinks\.protection\.outlook\.com$/, path: null, keys: ['url'] },
    { host: /^l(m)?\.facebook\.com$/, path: /^\/l\.php$/, keys: ['u'] },
    { host: /^link\.zhihu\.com$/, path: null, keys: ['target'] },
    { host: /^steamcommunity\.com$/, path: /^\/linkfilter\/?$/, keys: ['u'] },
    { host: /^out\.reddit\.com$/, path: null, keys: ['url'] },
    { host: /^l\.instagram\.com$/, path: null, keys: ['u'] },
    { host: /^t\.umblr\.com$/, path: /^\/redirect$/, keys: ['z'] },
  ];

  const DEFAULT_OPTIONS = { extraParams: [], keepParams: [], unwrap: true };

  function hostMatches(host, base) {
    return host === base || host.endsWith('.' + base);
  }

  function normalizeName(name) {
    return name.trim().toLowerCase();
  }

  function siteParamsFor(host) {
    const set = new Set();
    for (const rule of SITE_RULES) {
      if (rule.hosts.some((h) => hostMatches(host, h))) rule.params.forEach((p) => set.add(p));
    }
    return set;
  }

  function unwrapOnce(url) {
    const host = url.hostname.toLowerCase();
    for (const r of REDIRECTORS) {
      if (!r.host.test(host)) continue;
      if (r.path && !r.path.test(url.pathname)) continue;
      for (const k of r.keys) {
        const v = url.searchParams.get(k);
        if (v && /^https?:\/\//i.test(v)) return v;
      }
    }
    return null;
  }

  // 按 & 拆原始查询串，保留未改动参数的原始编码
  function splitQuery(search) {
    const q = search.startsWith('?') ? search.slice(1) : search;
    if (!q) return [];
    return q.split('&').filter((p) => p.length > 0);
  }

  function paramName(pair) {
    const i = pair.indexOf('=');
    const raw = i === -1 ? pair : pair.slice(0, i);
    try { return decodeURIComponent(raw.replace(/\+/g, ' ')); } catch (e) { return raw; }
  }

  function cleanPath(url) {
    const host = url.hostname.toLowerCase();
    if (SITE_RULES.some((r) => r.hosts.some((h) => h.startsWith('amazon.') && hostMatches(host, h)))) {
      const m = url.pathname.match(/^(.*?)\/ref=[^/]*\/?$/);
      if (m) return { path: m[1] || '/', removed: url.pathname.slice(m[1].length) };
    }
    return { path: url.pathname, removed: null };
  }

  function clean(input, options) {
    const opts = Object.assign({}, DEFAULT_OPTIONS, options || {});
    const original = String(input == null ? '' : input).trim();
    const result = { input: original, output: original, removed: [], unwrapped: [], ok: false, error: null, changed: false };
    if (!original) { result.error = '链接为空'; return result; }

    let url;
    try { url = new URL(original); } catch (e) { result.error = '不是有效的链接'; return result; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      result.error = '只处理 http/https 链接';
      return result;
    }
    result.ok = true;

    if (opts.unwrap) {
      for (let i = 0; i < 5; i++) {
        const inner = unwrapOnce(url);
        if (!inner) break;
        let next;
        try { next = new URL(inner); } catch (e) { break; }
        result.unwrapped.push(url.href);
        url = next;
      }
    }

    const host = url.hostname.toLowerCase();
    const site = siteParamsFor(host);
    const extra = new Set((opts.extraParams || []).map(normalizeName).filter(Boolean));
    const keep = new Set((opts.keepParams || []).map(normalizeName).filter(Boolean));

    const kept = [];
    for (const pair of splitQuery(url.search)) {
      const name = paramName(pair);
      const lower = name.toLowerCase();
      const tracked = !keep.has(lower) && (
        GLOBAL_PARAMS.includes(lower) ||
        GLOBAL_PREFIXES.some((p) => lower.startsWith(p)) ||
        site.has(lower) ||
        extra.has(lower)
      );
      if (tracked) result.removed.push({ kind: 'param', name, value: pair.slice(pair.indexOf('=') + 1) });
      else kept.push(pair);
    }

    const { path, removed: pathRemoved } = cleanPath(url);
    if (pathRemoved) result.removed.push({ kind: 'path', name: pathRemoved, value: '' });

    // 片段里的 #:~:text= 是文本定位，保留；片段中的追踪参数少见，不处理
    const search = kept.length ? '?' + kept.join('&') : '';
    const out = url.protocol + '//' + url.host + path + search + url.hash;
    result.output = out;
    result.changed = out !== original;
    return result;
  }

  function parseList(text) {
    return String(text || '').split(/[\s,，;；]+/).map((s) => s.trim()).filter(Boolean);
  }

  const api = { clean, parseList, DEFAULT_OPTIONS, GLOBAL_PARAMS, SITE_RULES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LinkScrub = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
