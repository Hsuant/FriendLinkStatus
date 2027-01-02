function safeExternalUrl(raw) {
  try {
    const url = new URL(raw, window.location.href);
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch (_) {
    /* invalid URL */
  }
  return null;
}

function getHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch (_) {
    return url;
  }
}

export function parseTimestamp(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) return null;
  const date = new Date(trimmed.replace(" ", "T") + "+08:00");
  return Number.isNaN(date.getTime()) ? null : date;
}

export function statusFor(latency) {
  return latency < 0 ? "offline" : latency > 4 ? "slow" : "healthy";
}

export function formatLatency(latency) {
  if (latency < 0) return "不可达";
  if (latency < 0.01) return "< 10 ms";
  return latency < 1 ? Math.round(latency * 1000) + " ms" : latency.toFixed(2) + " s";
}

function normalizeData(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.link_status)) {
    throw new Error("result.json 缺少 link_status 数组");
  }

  const day = parseTimestamp(raw.timestamp) ? raw.timestamp.trim().slice(0, 10) : null;
  const items = [];
  const counts = { healthy: 0, slow: 0, offline: 0 };
  raw.link_status.forEach((entry, index) => {
    if (!entry || typeof entry !== "object" || typeof entry.link !== "string") return;
    const href = safeExternalUrl(entry.link);
    if (!href) return;

    const parsedLatency = Number(entry.latency);
    const latency = Number.isFinite(parsedLatency) && parsedLatency >= 0 ? parsedLatency : -1;
    const parsedFails = Number(entry.fail_count);
    const failCount =
      Number.isFinite(parsedFails) && parsedFails > 0 ? Math.floor(parsedFails) : 0;
    const host = getHostname(href);
    const name = typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : host;
    const history = { ...entry.history };
    if (day) history[day] ??= latency;

    const status = statusFor(latency);
    counts[status] += 1;
    items.push({
      id: index + "-" + href,
      name,
      href,
      host,
      latency,
      failCount,
      status,
      history,
    });
  });

  return {
    sourceUrl: raw.source_url && safeExternalUrl(raw.source_url),
    timestamp: typeof raw.timestamp === "string" ? raw.timestamp.trim() : "",
    items,
    counts: { ...counts, total: items.length },
  };
}

export async function fetchResult() {
  const response = await fetch("./result.json?t=" + Date.now(), { cache: "no-store" });
  if (!response.ok) throw new Error("服务器返回 HTTP " + response.status);
  return normalizeData(await response.json());
}

const comparators = {
  attention(a, b) {
    const rank = { offline: 3, slow: 2, healthy: 1 };
    if (rank[a.status] !== rank[b.status]) return rank[b.status] - rank[a.status];
    if (a.status === "offline" && a.failCount !== b.failCount) return b.failCount - a.failCount;
    if (a.latency !== b.latency) return b.latency - a.latency;
    return a.name.localeCompare(b.name, "zh-CN");
  },
  "latency-desc"(a, b) {
    if (a.latency < 0 && b.latency < 0) return b.failCount - a.failCount;
    if (a.latency < 0) return 1;
    if (b.latency < 0) return -1;
    return b.latency - a.latency || a.name.localeCompare(b.name, "zh-CN");
  },
  "latency-asc"(a, b) {
    if (a.latency < 0 && b.latency < 0) return b.failCount - a.failCount;
    if (a.latency < 0) return 1;
    if (b.latency < 0) return -1;
    return a.latency - b.latency || a.name.localeCompare(b.name, "zh-CN");
  },
  fail(a, b) {
    if (a.failCount !== b.failCount) return b.failCount - a.failCount;
    const rank = { offline: 3, slow: 2, healthy: 1 };
    if (rank[a.status] !== rank[b.status]) return rank[b.status] - rank[a.status];
    return b.latency - a.latency || a.name.localeCompare(b.name, "zh-CN");
  },
  name(a, b) {
    return a.name.localeCompare(b.name, "zh-CN", { sensitivity: "base" });
  },
};

export function selectLinks(items, { query, filter, sort }) {
  const keyword = query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (filter !== "all" && item.status !== filter) return false;
    if (!keyword) return true;
    return (
      item.name.toLowerCase().includes(keyword) ||
      item.host.toLowerCase().includes(keyword) ||
      item.href.toLowerCase().includes(keyword)
    );
  });
  return filtered.sort(comparators[sort] || comparators.attention);
}
