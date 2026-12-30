import os
import re
import json
import time
import logging
import requests
import yaml
import warnings
from queue import Queue
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse
import concurrent.futures
from pathlib import Path
from dotenv import load_dotenv

# 设置日志
logging.basicConfig(
    level=logging.INFO,
    format="😎 %(asctime)s [%(levelname)s] %(message)s",
    handlers=[logging.StreamHandler()]
)

warnings.filterwarnings("ignore", message="Unverified HTTPS request is being made.*")

load_dotenv()

def shared_site(source):
    url = os.getenv("SITE_SOURCE_URL", "").strip()
    if url == "off" or (not url and not source.endswith("/active.json")):
        return {}
    url = url or source.removesuffix("active.json") + "site.json"
    try:
        response = requests.get(url, headers=RAW_HEADERS, timeout=5)
        response.raise_for_status()
        data = response.json()
    except (requests.RequestException, ValueError):
        logging.warning("本站信息不可用，使用本地配置")
        return {}
    return data if isinstance(data, dict) else {}


def site_config(site=None):
    site = site or {}
    title = site.get("title")
    title = title.strip() if isinstance(title, str) else ""
    repo = site.get("issues_repo")
    if not isinstance(repo, str) or not re.fullmatch(r"[\w.-]+/[\w.-]+", repo):
        repo = ""
    project = os.getenv("GITHUB_REPOSITORY", "").strip()
    owner = os.getenv("GITHUB_REPOSITORY_OWNER") or project.partition("/")[0]
    friends = os.getenv("FRIEND_LINKS_REPO", "").strip() or repo or (f"{owner}/FriendLinks" if owner else "")
    for key, repo in (("GITHUB_REPOSITORY", project), ("FRIEND_LINKS_REPO", friends)):
        if repo and not re.fullmatch(r"[\w.-]+/[\w.-]+", repo):
            raise ValueError(f"{key} 应为 owner/repo")
    return {
        "owner": os.getenv("SITE_NAME", "").strip() or title or owner or "FriendLinkStatus",
        "project": f"https://github.com/{project}" if project else "",
        "apply": f"https://github.com/{friends}/issues/new?template=template_friend.yaml" if friends else "",
    }

# 请求头统一配置
PROJECT_URL = site_config()["project"]
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/123.0.0.0 Safari/537.36 "
        "(FriendLinkStatus/1.0" + (f"; +{PROJECT_URL}" if PROJECT_URL else "") + ")"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9",
    "Accept-Encoding": "gzip, deflate, br",
    "Connection": "keep-alive",
    "X-Check-Flink": "1.0"
}

RAW_HEADERS = {  # 仅用于获取原始数据，防止接收到Accept-Language等头部导致乱码
    "User-Agent": HEADERS["User-Agent"],
    "X-Check-Flink": "1.0"
}

PROXY_URL_TEMPLATE = f"{os.getenv('PROXY_URL')}{{}}" if os.getenv("PROXY_URL") else None
RESULT_FILE = "./result.json"
api_request_queue = Queue()

if PROXY_URL_TEMPLATE:
    logging.info("代理 URL 获取成功，代理协议: %s", PROXY_URL_TEMPLATE.split(":")[0])

else:
    logging.info("未提供代理 URL")

def request_url(session, url, headers=HEADERS, desc="", timeout=15, verify=True, **kwargs):
    """统一封装的 GET 请求函数"""
    try:
        start_time = time.time()
        response = session.get(url, headers=headers, timeout=timeout, verify=verify, **kwargs)
        latency = round(time.time() - start_time, 2)
        return response, latency
    except requests.RequestException as e:
        logging.warning(f"[{desc}] 请求失败: {url}，错误如下: \n================================================================\n{e}\n================================================================")
        return None, -1

def load_previous_results():
    if os.path.exists(RESULT_FILE):
        try:
            with open(RESULT_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except json.JSONDecodeError:
            logging.warning("JSON 解析错误，使用空数据")
    return {}

def save_results(data):
    with open(RESULT_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=4)

def is_url(path):
    return urlparse(path).scheme in ("http", "https")

def _friend_links_cdn():
    owner = os.getenv("GITHUB_REPOSITORY_OWNER") or os.getenv("GITHUB_REPOSITORY", "").partition("/")[0]
    upstream = os.getenv("FRIEND_LINKS_REPO", "").strip() or (f"{owner}/FriendLinks" if owner else "")
    if not upstream:
        raise ValueError("请设置 FRIEND_LINKS_REPO、CDN_REPO 或 CDN_SOURCE_URL")
    if not re.fullmatch(r"[\w-]+/[\w.-]+", upstream) or upstream.split("/")[1] in (".", ".."):
        raise ValueError("FRIEND_LINKS_REPO 应为 owner/repo")
    default = upstream.partition("/")[0] + "/CDN"
    try:
        response = requests.get(f"https://api.github.com/repos/{upstream}/contents/config.yml",
                                headers={"Accept": "application/vnd.github.raw+json"}, timeout=8)
        if response.status_code == 404:
            return default
        response.raise_for_status()
        data = yaml.safe_load(response.content)
    except (requests.RequestException, yaml.YAMLError) as exc:
        raise ValueError(f"无法读取 {upstream}/config.yml（{type(exc).__name__}）") from None
    if not isinstance(data, dict) or not isinstance(data.get("cdn", {}), dict):
        raise ValueError(f"{upstream}/config.yml 的 cdn 配置无效")
    repo = data.get("cdn", {}).get("repo")
    return default if repo in (None, "") else repo


def source_url():
    url = os.getenv("CDN_SOURCE_URL", "").strip()
    if url:
        parsed = urlparse(url)
        if not is_url(url) or not parsed.hostname or parsed.username is not None or any(c.isspace() for c in url):
            raise ValueError("CDN_SOURCE_URL 必须是有效的 HTTP(S) 地址")
        return url
    repo = (os.getenv("CDN_REPO", "").strip() or os.getenv("DISPATCH_CDN_REPO", "").strip()
            or _friend_links_cdn())
    if (not isinstance(repo, str) or not re.fullmatch(r"[\w-]+/[\w.-]+", repo)
            or repo.split("/")[1] in (".", "..")):
        raise ValueError("CDN_REPO 或上游 cdn.repo 必须为 owner/repo")
    return f"https://raw.githubusercontent.com/{repo}/main/links/active.json"

def fetch_origin_data(url):
    logging.info(f"正在读取自有 CDN 数据源: {url}")
    try:
        with requests.Session() as session:
            response, _ = request_url(session, url, headers=RAW_HEADERS, desc="自有 CDN 数据源")
        if not response or response.status_code != 200:
            logging.error("读取自有 CDN 数据失败")
            return None
        data = response.json()
    except Exception as e:
        logging.error(f"读取数据失败: {e}")
        return None

    if (
        not isinstance(data, dict)
        or data.get("version") != "v1"
        or not isinstance(data.get("content"), list)
    ):
        logging.error("自有 CDN 数据格式无效：需要 version=v1 且 content 为数组")
        return None

    links = []
    for item in data["content"]:
        if not isinstance(item, dict):
            continue
        title = item.get("title")
        link = item.get("link")
        if not isinstance(title, str) or not isinstance(link, str) or not is_url(link):
            logging.warning(f"跳过无效友链: {item}")
            continue
        links.append({"name": title, "link": link})

    logging.info(f"成功解析自有 CDN 友链 {len(links)} 条")
    return links

def check_link(item, session):
    link = item['link']
    for method, url in [("直接访问", link), ("代理访问", PROXY_URL_TEMPLATE.format(link) if PROXY_URL_TEMPLATE else None)]:
        if not url or not is_url(url):
            logging.warning(f"[{method}] 无效链接: {link}")
            continue
        response, latency = request_url(session, url, desc=method)
        if response and response.status_code == 200:
            logging.info(f"[{method}] 成功访问: {link} ，延迟 {latency} 秒")
            return item, latency
        elif response and response.status_code != 200:
            logging.warning(f"[{method}] 状态码异常: {link} -> {response.status_code}")
        else:
            logging.warning(f"[{method}] 请求失败，Response 无效: {link}")

    api_request_queue.put(item)
    return item, -1

def handle_api_requests(session):
    results = []
    while not api_request_queue.empty():
        time.sleep(0.2)
        item = api_request_queue.get()
        link = item['link']
        api_url = f"https://v2.xxapi.cn/api/status?url={link}"
        response, latency = request_url(session, api_url,headers=RAW_HEADERS, desc="API 检查", timeout=30)
        if response:
            try:
                res_json = response.json()
                if int(res_json.get("code")) == 200 and int(res_json.get("data")) == 200:
                    logging.info(f"[API] 成功访问: {link} ，状态码 200")
                    item['latency'] = latency
                else:
                    logging.warning(f"[API] 状态异常: {link} -> [{res_json.get('code')}, {res_json.get('data')}]")
                    item['latency'] = -1
            except Exception as e:
                logging.error(f"[API] 解析响应失败: {link}，错误: {e}")
                item['latency'] = -1
        else:
            item['latency'] = -1
        results.append(item)
    return results

def daily_history(previous, previous_timestamp, today, latency):
    """保留最近 90 个自然日的最差延迟，失效优先于任意可用延迟。"""
    first = (today - timedelta(days=89)).isoformat()
    day = today.isoformat()
    history = dict(previous.get("history", {}))
    if previous_timestamp and "latency" in previous:
        history.setdefault(previous_timestamp[:10], previous["latency"])
    earlier = history.get(day, latency)
    history[day] = -1 if min(earlier, latency) < 0 else max(earlier, latency)
    return {date: value for date, value in history.items() if first <= date <= day}

def main(url=None):
    url = url or source_url()
    try:
        link_list = fetch_origin_data(url)
        if link_list is None:
            logging.error("自有 CDN 数据源读取失败，保留上一次结果")
            return
        if not link_list:
            logging.warning("自有 CDN 当前没有已发布友链，将生成空结果")

        previous_results = load_previous_results()

        with requests.Session() as session:
            with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
                results = list(executor.map(lambda item: check_link(item, session), link_list))

            updated_api_results = handle_api_requests(session)
            for updated_item in updated_api_results:
                for idx, (item, latency) in enumerate(results):
                    if item['link'] == updated_item['link']:
                        results[idx] = (item, updated_item['latency'])
                        break

        checked_at = datetime.now(timezone(timedelta(hours=8)))
        current_links = {item['link'] for item in link_list}
        link_status = []

        for item, latency in results:
            try:
                name = item.get('name', '未知')
                link = item.get('link')
                if not link:
                    logging.warning(f"跳过无效项: {item}")
                    continue

                prev_entry = next((x for x in previous_results.get("link_status", []) if x.get("link") == link), {})
                prev_fail_count = prev_entry.get("fail_count", 0)
                fail_count = prev_fail_count + 1 if latency == -1 else 0

                link_status.append({
                    'name': name,
                    'link': link,
                    'latency': latency,
                    'fail_count': fail_count,
                    'history': daily_history(
                        prev_entry, previous_results.get("timestamp"), checked_at.date(), latency
                    )
                })
            except Exception as e:
                logging.error(f"处理链接时发生错误: {item}, 错误: {e}")

        link_status = [entry for entry in link_status if entry["link"] in current_links]

        accessible = sum(1 for x in link_status if x["latency"] != -1)
        total = len(link_status)
        output = {
            "source_url": url,
            "timestamp": checked_at.strftime("%Y-%m-%d %H:%M:%S"),
            "accessible_count": accessible,
            "inaccessible_count": total - accessible,
            "total_count": total,
            "link_status": link_status
        }

        save_results(output)
        logging.info(f"共检查 {total} 个链接，成功 {accessible} 个，失败 {total - accessible} 个")
        logging.info(f"结果已保存至: {RESULT_FILE}")
    except Exception as e:
        logging.exception(f"运行主程序失败: {e}")

if __name__ == "__main__":
    url = source_url()
    Path(__file__).with_name("static").joinpath("site.js").write_text(
        "window.statusSite = " + json.dumps(site_config(shared_site(url))) + ";\n", encoding="utf-8"
    )
    main(url)
