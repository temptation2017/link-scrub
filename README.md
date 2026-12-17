# link-scrub

一个 Chrome / Edge 浏览器扩展（Manifest V3）：复制链接前去掉 `utm_*`、`fbclid`、`gclid` 等追踪参数，并解开 Google、Outlook Safe Links、知乎等跳转包装链接。所有处理都在本地完成，不联网、不收集数据。

![弹窗截图](docs/popup.png)

## 能做什么

- 点工具栏图标打开弹窗：自动读取当前标签页链接，显示清理后的结果、被解开的跳转链接和移除了哪些参数，一键复制。也可以在弹窗里粘贴任意链接来清理。
- 右键菜单：在链接上右键选「复制干净的链接地址」，或在页面空白处右键选「复制本页的干净链接」。复制后图标上短暂显示 ✓。
- 快捷键 `Alt+Shift+C`：直接复制当前标签页的干净链接。
- 设置页：添加额外要移除的参数名、指定始终保留的参数名、开关“解开跳转包装”。

## 安装

扩展没有上架商店，用开发者模式加载：

1. 下载本仓库（`git clone https://github.com/temptation2017/link-scrub.git` 或下载 ZIP 后解压）。
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`），打开右上角「开发者模式」。
3. 点「加载已解压的扩展程序」，选择仓库根目录（含 `manifest.json` 的目录）。
4. 建议在工具栏的扩展菜单里把 link-scrub 固定出来。

需要 Chrome / Edge 109 或更新版本（用到了 offscreen 文档写剪贴板）。

## 用法示例

| 原链接 | 干净链接 |
| --- | --- |
| `https://example.com/a?b=2&utm_source=news&id=3&fbclid=abc` | `https://example.com/a?b=2&id=3` |
| `https://www.google.com/url?q=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabc%26si%3Dxyz%26t%3D42&sa=D` | `https://www.youtube.com/watch?v=abc&t=42` |
| `https://www.bilibili.com/video/BV1xx411c7mD?p=2&spm_id_from=333.788&vd_source=ab` | `https://www.bilibili.com/video/BV1xx411c7mD?p=2` |
| `https://www.amazon.com/Some-Book/dp/1234567890/ref=sr_1_3?keywords=book&th=1` | `https://www.amazon.com/Some-Book/dp/1234567890?th=1` |
| `https://link.zhihu.com/?target=https%3A//example.org/%3Fgclid%3D1` | `https://example.org/` |

以上均为虚构示例。

## 清理规则

- 所有站点：`utm_` 开头的参数，以及 `fbclid`、`gclid`、`gbraid`、`wbraid`、`msclkid`、`twclid`、`ttclid`、`yclid`、`mc_eid`、`_hsenc`、`igshid` 等常见广告、邮件追踪参数。
- 特定站点才清理的参数：YouTube 的 `si`、`feature`；Spotify 的 `si`；B 站的 `spm_id_from`、`vd_source`、分享参数；Amazon 的 `ref`、`tag` 和路径里的 `/ref=...`；X/Twitter 的 `s`、`t`；Reddit、淘宝、京东的部分分享参数。完整列表见设置页。
- 跳转包装：`google.*/url`、`*.safelinks.protection.outlook.com`、`l.facebook.com/l.php`、`link.zhihu.com`、`steamcommunity.com/linkfilter`、`out.reddit.com`、`l.instagram.com`、`t.umblr.com/redirect`，最多连续解开 5 层，只接受 http/https 目标。
- 保留：其余参数按原顺序、原编码保留；`#` 片段（包括 `#:~:text=` 文本定位）保留。

## 权限说明

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 点开弹窗时读取当前标签页地址 |
| `clipboardWrite` | 写入剪贴板 |
| `contextMenus` | 注册右键菜单 |
| `storage` | 保存设置（通过浏览器同步） |
| `offscreen` | 右键菜单和快捷键触发时，在后台文档里写剪贴板 |

没有申请任何网站访问权限，不会读取网页内容。

## 开发与测试

不需要构建。核心清理逻辑在 `src/clean.js`，弹窗、设置页和后台共用。

```bash
node --test                                   # 单元测试（14 项）
npm install --no-save puppeteer-core@26
node scripts/browser-check.mjs                # 在真实 Chrome 中加载扩展做端到端检查
CHROME_PATH=/path/to/chrome node scripts/browser-check.mjs
SHOT_DIR=docs node scripts/browser-check.mjs  # 顺便更新截图
```

端到端检查会加载扩展，验证弹窗清理与复制、后台经 offscreen 写剪贴板、角标、右键菜单注册、设置页自定义参数生效，以及页面无脚本错误。GitHub Actions 在 push 和 PR 时运行这两类测试。

## 限制

- 只按参数名匹配，无法识别站点自定义的、名字看起来像业务参数的追踪字段；可以用设置页补充。
- 只处理查询串，不处理路径或片段里的追踪信息（Amazon 的 `/ref=` 路径除外）。
- 不会改写页面里已有的链接，也不会在点击链接时自动跳过跳转包装页。
- 跳转包装只支持上面列出的站点；短链接（如 `t.co`、`b23.tv`）需要联网解析，本扩展不处理。
- 个别站点的分享参数可能同时承担功能（例如 Spotify 的 `context`），清理后可能丢失播放来源信息，可在设置里加入“始终保留”。
- 只在 Chrome 中测试过；Firefox 的 MV3 接口有差异，暂不支持。

## 后续可改进

- 支持 Firefox。
- 提供规则导入导出，或按站点开关规则。
- 可选：自动改写页面中的链接，或复制时自动清理。
- 支持解析常见短链接（需用户明确同意联网）。

## 许可

[MIT](LICENSE)
