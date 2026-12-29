<h1 align="center">
  <a href="https://friend-link-status.vercel.app/"><img src="docs/screenshots/cover.png" alt="FriendLinkStatus · 友链延迟与 90 天状态监测" width="100%"></a>
</h1>

<p align="center">
  <strong><a href="https://friend-link-status.vercel.app/">在线查看</a></strong>
  · <a href="https://friend-link-status.vercel.app/result.json">检测结果</a>
  · <a href="#部署指南">部署指南</a>
  · <a href="#本地预览">本地预览</a>
</p>

**早上失联，晚上恢复。今天该标什么颜色？**

**红色。** 下图中，「山间来信」最新一次响应只用了 **320 ms**，今天的红色竖条仍保留着早上的异常。FriendLinkStatus 把每条友链近 90 天的记录排成一行，帮你区分偶发波动和连续故障。

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/desktop.png"><img src="docs/screenshots/desktop.png" width="100%" alt="桌面总览，12 条演示友链中有 1 条慢速、1 条失效"></a><br>
      <strong>全站概览</strong><br>先看哪些站点异常
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/history.png"><img src="docs/screenshots/history.png" width="100%" alt="每条友链独立的 90 天历史，山间来信最新延迟为 320 ms，当日曾不可达"></a><br>
      <strong>逐站回看</strong><br>对比最新与当日最差
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/mobile.png"><img src="docs/screenshots/mobile.png" width="47%" alt="手机上的可用率和平均延迟"></a>
      <a href="docs/screenshots/mobile-search.png"><img src="docs/screenshots/mobile-search.png" width="44%" alt="在手机上搜索山间来信并点按历史条查看当日记录"></a><br>
      <strong>手机查站</strong><br>搜站名，点按查延迟
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/empty.png"><img src="docs/screenshots/empty.png" width="100%" alt="暂无已发布友链时的空列表和数据源入口"></a><br>
      <strong>等待第一条友链</strong><br>空列表不算故障
    </td>
  </tr>
</table>

<p align="center"><sub>截图使用本地演示数据，点击可查看原图。线上只展示已发布友链的真实检测结果。</sub></p>

## 读懂状态条

每条友链的状态条有 **90 格**，从左到右按北京时间排列，最右一格是今天。鼠标悬停、手机点按，或用 `Tab` 聚焦后按左右方向键，即可查看当天的日期和延迟。

| 状态 | 当天的检测结果 |
| --- | --- |
| 🟢 正常 | 所有检测的延迟均 ≤ 4 秒 |
| 🟠 慢速 | 每次都可达，最高延迟 > 4 秒 |
| 🔴 不可达 | 至少有一次检测判定为不可达 |
| ⚪ 无记录 | 尚未开始检测，或当天缺少数据 |

- **看现在**　站名旁显示最新一次检测的延迟。整体可用率按本次可访问的站点占比计算，慢速站点也计入可用，平均延迟只统计可访问的站点。
- **看历史**　每天保留最差结果。连续几天的红色值得优先排查，灰色只代表缺少记录。
- **找异常**　列表默认先列出失效、慢速站点。可按名称、域名或链接搜索，按状态筛选，再按延迟、连续失效情况或名称排序。

页面上的「刷新」会重新读取已发布的结果。超过 **26 小时**没有更新时，页面会提示数据可能过期。刷新失败时会保留上一次成功加载的内容。

## 从友链到状态页

[FriendLinks](https://github.com/Hsuant/FriendLinks) 发布友链，[Hsuant/CDN](https://github.com/Hsuant/CDN) 提供清单，GitHub Actions 负责检测。**托管端只需要提供静态文件**，无需常驻 Python 服务、数据库或前端构建工具。

| 环节 | 工作方式 |
| --- | --- |
| 读取清单 | [main.py](main.py) 读取 [links/active.json](https://raw.githubusercontent.com/Hsuant/CDN/main/links/active.json)，只使用 v1 清单中的 `title` 与 `link`。 |
| 检测延迟 | [工作流](.github/workflows/check_friend_links.yml) 计划在每天北京时间 **09:00、21:00** 并发检测，也可以[手动运行](https://github.com/Hsuant/FriendLinkStatus/actions/workflows/check_friend_links.yml)。 |
| 合并历史 | 从上一次的 `result_json` 构件恢复记录，按完整链接匹配站点，将近 90 天的结果写入新的 `result.json`。 |
| 发布页面 | 工作流将 [static/](static/) 和 `result.json` 一起推送到 [page 分支](https://github.com/Hsuant/FriendLinkStatus/tree/page)，由 Vercel 自动部署。 |

<details>
<summary><strong>查看数据源和 result.json 示例</strong></summary>

### 输入清单

数据源地址固定在 [main.py](main.py) 的 `SOURCE_URL` 常量中，无需配置同名 Secret。使用自己的清单时，修改该常量并保持以下格式。

```json
{
  "version": "v1",
  "content": [
    {
      "title": "山间来信",
      "link": "https://letters.example.org/"
    }
  ]
}
```

### 检测结果

```json
{
  "timestamp": "2026-12-29 21:00:00",
  "accessible_count": 1,
  "inaccessible_count": 0,
  "total_count": 1,
  "link_status": [
    {
      "name": "山间来信",
      "link": "https://letters.example.org/",
      "latency": 0.32,
      "fail_count": 0,
      "history": {
        "2026-12-27": 0.58,
        "2026-12-28": 4.68,
        "2026-12-29": -1
      }
    }
  ]
}
```

`latency` 和 `history` 中的数值单位都是秒，`-1` 表示不可达。这里最新一次检测耗时 320 ms，但当天早些时候有一次检测失败，因此当天的历史值仍为 `-1`。`fail_count` 用于排序，恢复访问后归零。

</details>

## 部署指南

### 1. 在 GitHub 生成静态页面

1. 确认仓库已启用 Actions，且工作流有写入仓库内容的权限。可在 **Settings → Actions → General → Workflow permissions** 中检查。
2. 打开 **Actions → Check Links and Generate JSON → Run workflow**，选择 `main` 运行。
3. 等待工作流完成，确认 `page` 分支根目录包含 `index.html`、`skyline.svg`、`favicon.ico` 和 `result.json`。

> 请在 `main` 分支修改源码和 [页面模板](static/index.html)。工作流每次都会强制更新 `page` 分支，直接在该分支进行的修改会被覆盖。

### 2. 在 Vercel 发布

导入 `Hsuant/FriendLinkStatus` 或自己的仓库副本。进入项目 **Settings → Environments → Production**，将生产分支设为 `page`。在 **Build and Deployment** 中设置静态托管参数。

| 设置 | 值 |
| --- | --- |
| Production Branch | `page` |
| Framework Preset | `Other` |
| Root Directory | 保持默认 `./` |
| Output Directory | `.` |
| Build Command / Install Command | 分别开启 Override，命令留空 |

### 3. 验证发布

重新部署 `page` 的最新提交，或再次运行工作流。打开站点首页和 `/result.json`，核对页面的「最近检测」与 JSON 中的 `timestamp`。后续每次工作流更新 `page`，Vercel 都会自动部署。

<details>
<summary><strong>自建服务器、其他静态托管与可选代理</strong></summary>

**静态托管**　将 `page` 分支根目录完整同步到站点目录。确保首页能以相对路径读取 `./result.json` 和 `./skyline.svg`，后续跟随 `page` 更新即可。

**代理配置**　在当前仓库的 **Settings → Secrets and variables → Actions** 中添加可选的 `PROXY_URL`。填写以目标网址参数结尾的前缀，例如 `https://your-worker.example/?url=`。脚本会自动追加目标网址，无需填写 `{}`。工作流使用 GitHub 自动提供的 `GITHUB_TOKEN`，Vercel 无需配置这两个变量。

**延迟口径**　脚本先直接访问站点，失败后尝试已配置的代理，最后通过 xxapi 回退检测。回退时目标网址会发送给对应服务，记录的是该次请求的耗时，可能与访客直连站点的速度不同。

</details>

## 本地预览

在仓库根目录使用 Python 3.12 执行以下命令。脚本会读取已发布的清单并生成 `result.json`。

```bash
python -m pip install -r requirements.txt
python main.py
python -c "from shutil import copyfile; copyfile('result.json', 'static/result.json')"
python -m http.server 8000 --bind 127.0.0.1 --directory static
```

打开 [本地状态页](http://127.0.0.1:8000/)。重新检测后，再将最新的 `result.json` 复制到 `static/` 并刷新页面。

## 常见问题

<details>
<summary><strong>Vercel 报错 PYTHON_ENTRYPOINT_NOT_FOUND，怎么办？</strong></summary>

`main.py` 是 Actions 检测脚本。生产分支选成 `main`，或已经选择 `page` 但仍保留 Python 预设，都可能触发入口错误。请同时核对生产分支为 `page`、框架为 `Other`，再使用最新项目设置重新部署 `page`。

</details>

<details>
<summary><strong>页面显示「暂无已发布友链」或「无法读取检测结果」，有什么区别？</strong></summary>

- **暂无已发布友链**　页面已成功读取结果，但清单里没有可展示的站点。发布首条友链后，下一次检测会自动更新页面。
- **无法读取检测结果**　先检查 `/result.json` 是否可以访问，以及其中是否包含 `link_status` 数组。不要将 Vercel 根目录指向 `main` 下的 `static/`，检测结果由工作流生成并发布到 `page` 根目录。

如果 CDN 读取失败或清单格式无效，脚本会保留已恢复的旧结果。此时可查看 Actions 日志和上次检测时间。

</details>

<details>
<summary><strong>为什么历史条有灰色空白？</strong></summary>

未发布、漏检或缺少历史数据的日期都显示为灰色。历史随上一次的构件传递，工作流设置的构件保留期为 10 天。如果长时间停跑导致旧构件过期，或站点更换了链接，历史会重新积累。

</details>

## 许可证与致谢

基于 [willow-god/check-flink](https://github.com/willow-god/check-flink) 改进，状态条设计参考 [GitHub Status](https://www.githubstatus.com/)。本项目采用 [MIT 许可证](LICENSE)。
