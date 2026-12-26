# FriendLinkStatus

友链状态监测与静态展示页。只读取自己的 CDN `Hsuant/CDN` 中已发布的 v1 友链，定时检测可用性与响应延迟，并将 `result.json` 和状态页发布到 `page` 分支。

## 页面预览

<p align="center">
  <img src="docs/screenshots/desktop.png" alt="FriendLinkStatus 桌面端状态页：整体可用率、状态分布和友链列表" width="100%" />
</p>

<p align="center">
  <img src="docs/screenshots/mobile.png" alt="FriendLinkStatus 移动端状态页" width="300" />
</p>

<details>
<summary>查看空数据状态</summary>

<br />

<p align="center">
  <img src="docs/screenshots/empty.png" alt="Hsuant/CDN 暂无已发布友链时的空状态" width="760" />
</p>

</details>

> 截图使用演示数据，实际页面内容以 `page` 分支中的最新 `result.json` 为准。

## 功能

- 只读取自己 CDN 中已发布的友链，数据源固定，与 `Byte_wyrm` 无关。
- 展示整体可用率、正常/慢速/失效数量、平均延迟和逐条状态分布。
- 行式列表展示站点、延迟、检测结果与访问入口，移动端自动切换为三行布局。
- 支持按名称、域名或链接搜索，按状态筛选，以及按异常、延迟、连续失效次数或名称排序。
- 完整处理加载中、空数据、筛选无结果、读取失败和刷新失败状态。
- 检测时间超过 26 小时会提示数据可能过期；刷新失败时保留上一次成功读取的数据。
- 纯静态页面，不依赖第三方字体、图标库或统计脚本，支持键盘操作、可见焦点和减少动态效果偏好。

## 数据流

```text
Hsuant/FriendLinks（发布友链）
        │
        ▼
Hsuant/CDN · links/active.json（version: v1）
        │
        ▼
GitHub Actions → main.py → result.json
        │
        ▼
page 分支（static/ + result.json）
        │
        ├─ Vercel（Production Branch = page）
        └─ 自建服务器 / 其他静态托管
```

## 数据源

友链数据固定来自自己的 CDN：

```text
https://raw.githubusercontent.com/Hsuant/CDN/main/links/active.json
```

期望格式为 v1：

```json
{
  "version": "v1",
  "content": [
    {
      "title": "站点名称",
      "link": "https://example.com/",
      "avatar": "https://example.com/avatar.png",
      "descr": "站点简介"
    }
  ]
}
```

- `version` 必须为 `v1`，否则拒绝读取并保留上一次结果。
- 检测只使用 `title` 与 `link`，`avatar`、`descr` 不影响检测。
- 本仓库只读取 `Hsuant/FriendLinks` 发布到 `Hsuant/CDN` 的 `active.json`，不读取旧博客的 `friends.json`、本地 CSV 或其他远程列表，也不需要配置 `SOURCE_URL`。

## 检测规则

| 项目 | 规则 |
| --- | --- |
| 正常 | `0 <= latency <= 4` 秒 |
| 慢速 | `latency > 4` 秒 |
| 失效 | `latency < 0`，即直接访问与回退检测均失败 |
| 连续失效 | 每次失效累加 `fail_count`，成功一次后归零 |
| 过期提示 | 检测时间距今超过 26 小时 |

默认按“失效 → 慢速 → 正常”排序；失效站点优先显示连续失效次数更多的条目，其余站点优先显示延迟更高的条目。

## 工作方式

- 由 GitHub Actions 每天北京时间 `09:00`、`21:00` 自动执行，也支持手动运行。
- 并发检查链接可访问性与延迟；直接访问失败时，可选使用 `PROXY_URL` 代理，仍失败则使用内置 xxapi 回退检测。
- 生成 `result.json`，记录检测时间、可访问数量、不可访问数量以及每条友链的延迟和连续失效次数。
- 将 `result.json` 与 `static/` 一起推送到当前仓库的 `page` 分支。
- CDN 数据为空时生成 0 条记录的新结果；CDN 读取失败时保留上一次结果。

## 分支说明

| 分支 | 内容 | 用途 |
| --- | --- | --- |
| `main` | 源码、工作流和 `static/index.html` 模板 | 开发、本地运行与 Actions 执行 |
| `page` | `index.html`、`favicon.ico`、`result.json` 等静态文件 | Vercel、自建服务器或其他静态托管 |

> `page` 分支由工作流强制更新，不要直接在该分支修改文件。

## 部署

### Vercel

Vercel 只托管 `page` 分支中的静态文件，不需要运行 Python。

1. 在 Vercel 导入 GitHub 仓库（当前远端若仍为 `Hsuant/check_friend_links`，导入对应仓库即可）。
2. 导入配置填写：`Framework Preset = Other`、`Root Directory = ./`、`Build Command` 留空、`Output Directory = .`、`Install Command` 留空。
3. 导入后进入 **Settings → Git → Production Branch**，把生产分支设为 `page`。
4. 在 GitHub Actions 中手动运行一次工作流，等待 `page` 更新后 Vercel 会自动部署。
5. 访问 `/` 检查页面，访问 `/result.json` 确认结果可读取。

> 不要把 `main` 作为 Vercel 生产分支，也不要把 `Root Directory` 设为 `static`；`page` 分支根目录本身就是站点根目录。`PROXY_URL` 属于 GitHub Actions Secrets，不需要配置到 Vercel。

### 自建服务器或其他静态托管

部署 `page` 分支根目录即可，站点根目录需要同时包含 `index.html`、`favicon.ico` 和 `result.json`。每次 Actions 更新 `page` 后，同步该分支到服务器或触发重新部署即可，不需要 Node.js 或 Python 运行环境。GitHub Pages、Netlify 等静态托管平台同理。

## 配置

### Actions 权限

在 GitHub 仓库的 **Settings → Actions → General → Workflow permissions** 中选择 **Read and write permissions**，以便工作流把结果推送到 `page` 分支。

### Secrets

| 名称 | 是否必需 | 说明 |
| --- | --- | --- |
| `PROXY_URL` | 否 | 可选的代理模板，例如 `https://your-worker.example/?url={}`。不配置时直接检测，并在需要时使用内置 xxapi 回退。 |
| `GITHUB_TOKEN` | 自动提供 | 工作流用于推送 `page` 分支，无需手动创建。 |

- Secrets 配置在当前仓库的 **Settings → Secrets and variables → Actions** 中，不需要配置到 CDN 仓库或 Vercel。
- 数据源已固定在 `main.py` 中，不再使用 `SOURCE_URL`，旧的 `SOURCE_URL` Secret 可以删除。

## 本地运行

```bash
pip install -r requirements.txt
python main.py
```

运行后会在项目根目录生成 `result.json`。如需使用代理，请先在终端设置 `PROXY_URL`（格式见 `.env.example`）再运行：

```powershell
$env:PROXY_URL="https://your-worker.example/?url={}"
python main.py
```

本地预览状态页时，把生成的 `result.json` 复制到 `static/` 后启动静态服务器：

```bash
cp result.json static/
python -m http.server 8000 --directory static
```

然后访问 `http://localhost:8000`。

## 仓库结构

```text
.
├── .github/workflows/check_friend_links.yml
├── docs/screenshots/
│   ├── desktop.png
│   ├── mobile.png
│   └── empty.png
├── static/
│   ├── favicon.ico
│   ├── index.html
│   └── readme.md
├── .env.example
├── main.py
├── requirements.txt
├── LICENSE
└── README.md
```

- `.github/workflows/check_friend_links.yml`：定时检测、上传结果并更新 `page` 分支。
- `main.py`：读取自有 CDN 并检测友链状态。
- `static/`：状态页模板与发布到 `page` 分支的静态资源。
- `docs/screenshots/`：README 使用的页面截图。
- `.env.example`：本地运行时可选环境变量的格式参考。

## result.json 格式

```json
{
  "timestamp": "2026-01-01 12:00:00",
  "accessible_count": 1,
  "inaccessible_count": 0,
  "total_count": 1,
  "link_status": [
    {
      "name": "站点名称",
      "link": "https://example.com/",
      "latency": 0.52,
      "fail_count": 0
    }
  ]
}
```

`latency` 为 `-1` 表示不可达。检测结果仅供参考，不能作为友链是否可达的唯一依据。

## 许可证

MIT License。本项目基于 [willow-god/check-flink](https://github.com/willow-god/check-flink) 改进，原项目版权与许可声明保留在 `LICENSE` 中。
