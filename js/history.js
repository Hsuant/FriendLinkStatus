import { formatLatency, statusFor } from "./data.js";

export function historyDays() {
  // 按北京时间划分自然日，漏检的日期保留为空。
  const now = Date.now() + 8 * 3600000;
  return Array.from({ length: 90 }, (_, i) =>
    new Date(now - (89 - i) * 86400000).toISOString().slice(0, 10)
  );
}

export function renderHistory(row, item, days) {
  const strip = row.querySelector(".history-strip");
  const detail = row.querySelector("output");
  row.querySelector(".history-axis span").textContent = days[0].slice(5);
  strip.setAttribute("aria-label", item.name + " 每日最差延迟");
  strip.setAttribute("aria-valuemax", days.length - 1);

  const labels = days.map((day) => {
    const latency = item.history[day];
    const tick = document.createElement("span");
    if (Number.isFinite(latency)) tick.className = "is-" + statusFor(latency);
    strip.appendChild(tick);
    return day + (Number.isFinite(latency) ? " · 当日最差 " + formatLatency(latency) : " · 无记录");
  });

  let index = labels.length - 1;
  function select(next) {
    strip.children[index].classList.remove("selected");
    index = Math.max(0, Math.min(next, labels.length - 1));
    strip.children[index].classList.add("selected");
    strip.setAttribute("aria-valuenow", index);
    strip.setAttribute("aria-valuetext", labels[index]);
    detail.textContent = labels[index];
  }
  function point(event) {
    const bounds = strip.getBoundingClientRect();
    select(Math.floor((event.clientX - bounds.left) / bounds.width * labels.length));
  }

  select(index);
  strip.addEventListener("pointermove", point);
  strip.addEventListener("pointerdown", point);
  strip.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" && !strip.matches(":focus-visible")) select(labels.length - 1);
  });
  strip.addEventListener("keydown", (event) => {
    const next = {
      ArrowLeft: index - 1, ArrowRight: index + 1,
      ArrowDown: index - 1, ArrowUp: index + 1,
      Home: 0, End: labels.length - 1,
    }[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    select(next);
  });
}
