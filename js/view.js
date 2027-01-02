import { formatLatency, parseTimestamp, selectLinks } from "./data.js";
import { renderHistory } from "./history.js";

const FILTER_LABELS = {
  all: "全部",
  healthy: "正常",
  slow: "慢速",
  offline: "失效",
};

export const els = {
  rowTemplate: document.getElementById("link-row-template"),
  refreshButton: document.getElementById("refresh-button"),
  updatedAt: document.getElementById("updated-at"),
  updatedRelative: document.getElementById("updated-relative"),
  gaugeValue: document.getElementById("gauge-value"),
  availabilityValue: document.getElementById("availability-value"),
  availabilityDetail: document.getElementById("availability-detail"),
  metricHealthy: document.getElementById("metric-healthy"),
  metricSlow: document.getElementById("metric-slow"),
  metricOffline: document.getElementById("metric-offline"),
  metricLatency: document.getElementById("metric-latency"),
  notice: document.getElementById("notice-banner"),
  noticeText: document.getElementById("notice-text"),
  resultSummary: document.getElementById("result-summary"),
  toolbar: document.getElementById("toolbar"),
  searchInput: document.getElementById("search-input"),
  clearSearch: document.getElementById("clear-search"),
  filterButtons: Array.from(document.querySelectorAll(".filter")),
  filterCountAll: document.getElementById("filter-count-all"),
  filterCountHealthy: document.getElementById("filter-count-healthy"),
  filterCountSlow: document.getElementById("filter-count-slow"),
  filterCountOffline: document.getElementById("filter-count-offline"),
  sortSelect: document.getElementById("sort-select"),
  loadingState: document.getElementById("loading-state"),
  errorState: document.getElementById("error-state"),
  errorMessage: document.getElementById("error-message"),
  retryButton: document.getElementById("retry-button"),
  emptyState: document.getElementById("empty-state"),
  filterEmpty: document.getElementById("filter-empty"),
  filterEmptyText: document.getElementById("filter-empty-text"),
  clearFilters: document.getElementById("clear-filters"),
  listPanel: document.getElementById("list-panel"),
  linkGrid: document.getElementById("link-grid"),
  year: document.getElementById("year"),
};

function relativeTime(date) {
  const diff = Date.now() - date.getTime();
  if (diff < 60 * 1000) return "刚刚";
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return minutes + " 分钟前";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + " 小时前";
  return Math.floor(hours / 24) + " 天前";
}

export function showNotice(message, tone = "warning") {
  els.notice.dataset.tone = tone;
  els.noticeText.textContent = message;
  els.notice.hidden = false;
}

export function hideNotice() {
  els.notice.hidden = true;
}

export function showLoadError(error) {
  els.loadingState.hidden = true;
  els.toolbar.hidden = true;
  els.emptyState.hidden = true;
  els.filterEmpty.hidden = true;
  els.listPanel.hidden = true;
  els.errorState.hidden = false;
  els.errorMessage.textContent =
    "读取 result.json 失败（" + (error.message || "未知错误") + "）。请确认文件已生成并可访问后重试。";
  els.updatedAt.textContent = "读取失败";
  els.updatedAt.removeAttribute("datetime");
  els.updatedRelative.hidden = true;
  els.resultSummary.textContent = "无法读取检测结果";
  els.availabilityValue.textContent = "—";
  els.availabilityValue.dataset.tone = "empty";
  els.availabilityDetail.textContent = "无法读取检测数据";
  els.metricHealthy.textContent = "—";
  els.metricSlow.textContent = "—";
  els.metricOffline.textContent = "—";
  els.metricLatency.textContent = "—";
}

function updateOverview(counts, items) {
  const accessible = counts.healthy + counts.slow;
  const ratio = counts.total ? accessible / counts.total : 0;
  const percent = counts.total ? Math.round(ratio * 100) : 0;
  const tone = !counts.total ? "empty" : ratio >= 0.9 ? "ok" : ratio >= 0.6 ? "warn" : "bad";

  els.availabilityValue.textContent = counts.total ? percent + "%" : "—";
  els.availabilityValue.dataset.tone = tone;
  els.gaugeValue.setAttribute("stroke-dasharray", ratio * 100 + " 100");
  els.availabilityDetail.textContent = counts.total
    ? "最近一次检测"
    : "等待首条友链";

  els.metricHealthy.textContent = String(counts.healthy);
  els.metricSlow.textContent = String(counts.slow);
  els.metricOffline.textContent = String(counts.offline);

  const latencies = items.map((item) => item.latency).filter((latency) => latency >= 0);
  const average = latencies.length
    ? latencies.reduce((sum, value) => sum + value, 0) / latencies.length
    : null;
  els.metricLatency.textContent = average === null ? "—" : formatLatency(average);
}

function updateSummary(counts, visibleCount) {
  if (!counts.total) {
    els.resultSummary.textContent = "共 0 条";
    return;
  }
  if (visibleCount === counts.total) {
    const attention = counts.slow + counts.offline;
    els.resultSummary.textContent =
      "共 " + counts.total + " 条" + (attention ? "，其中 " + attention + " 条需要关注" : "，全部响应良好");
    return;
  }
  els.resultSummary.textContent = "显示 " + visibleCount + " / " + counts.total + " 条友链";
}

function createRow(item, days) {
  const row = els.rowTemplate.content.firstElementChild.cloneNode(true);
  const link = row.querySelector(".site-link");
  link.href = item.href;
  link.title = item.name + "（在新窗口打开）";
  link.querySelector("span").textContent = item.name;

  const host = row.querySelector(".site-host");
  host.textContent = item.host;
  host.title = item.href;

  const latency = row.querySelector(".latency-cell");
  latency.classList.add("is-" + item.status);
  latency.append(formatLatency(item.latency));
  renderHistory(row, item, days);
  return row;
}

export function renderList({ items, counts }, days, filters) {
  const sorted = selectLinks(items, filters);
  els.toolbar.hidden = counts.total === 0;
  els.emptyState.hidden = counts.total > 0;
  els.filterEmpty.hidden = counts.total === 0 || sorted.length > 0;
  els.listPanel.hidden = sorted.length === 0;
  updateSummary(counts, sorted.length);

  if (!els.filterEmpty.hidden) {
    const label = FILTER_LABELS[filters.filter] || "当前条件";
    const query = filters.query.trim();
    els.filterEmptyText.textContent = query
      ? "没有找到与“" + query + "”匹配的" + label + "友链，换个关键词或清除筛选后再试试。"
      : "当前没有“" + label + "”状态的友链，可以切换到其他状态查看。";
  }

  const fragment = document.createDocumentFragment();
  sorted.forEach((item) => fragment.appendChild(createRow(item, days)));
  els.linkGrid.replaceChildren(fragment);
}

export function renderOverview(data) {
  document.querySelectorAll("a[data-source]").forEach((link) => {
    link.href = data.sourceUrl || "./result.json";
  });
  const { counts } = data;
  els.filterCountAll.textContent = String(counts.total);
  els.filterCountHealthy.textContent = String(counts.healthy);
  els.filterCountSlow.textContent = String(counts.slow);
  els.filterCountOffline.textContent = String(counts.offline);
  updateOverview(counts, data.items);

  const parsedDate = parseTimestamp(data.timestamp);
  if (parsedDate) {
    els.updatedAt.textContent = data.timestamp;
    els.updatedAt.setAttribute("datetime", parsedDate.toISOString());
    els.updatedRelative.textContent = relativeTime(parsedDate);
    els.updatedRelative.hidden = false;
    const age = Date.now() - parsedDate.getTime();
    if (age > 26 * 60 * 60 * 1000) {
      showNotice(
        "检测数据已有 " + Math.floor(age / (60 * 60 * 1000)) + " 小时未更新，实际状态可能已经变化。",
        "warning"
      );
    } else {
      hideNotice();
    }
  } else {
    els.updatedAt.textContent = data.timestamp || "暂无检测记录";
    els.updatedAt.removeAttribute("datetime");
    els.updatedRelative.hidden = true;
    hideNotice();
  }

  els.loadingState.hidden = true;
  els.errorState.hidden = true;
}
