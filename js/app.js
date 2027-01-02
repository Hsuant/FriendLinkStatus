import { fetchResult } from "./data.js";
import { historyDays } from "./history.js";
import { els, hideNotice, renderList, renderOverview, showLoadError, showNotice } from "./view.js";

let data = null;
let days = [];
let loading = false;
const filters = { query: "", filter: "all", sort: "attention" };

function updateList() {
  if (data) renderList(data, days, filters);
}

function setFilter(filter) {
  filters.filter = filter;
  els.filterButtons.forEach((button) => {
    const active = button.dataset.filter === filter;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function resetFilters() {
  els.searchInput.value = "";
  els.clearSearch.hidden = true;
  els.sortSelect.value = "attention";
  filters.query = "";
  filters.sort = "attention";
  setFilter("all");
  updateList();
}

async function loadResult() {
  if (loading) return;
  loading = true;
  els.refreshButton.disabled = true;
  els.refreshButton.classList.add("is-loading");
  els.refreshButton.setAttribute("aria-busy", "true");

  if (!data) {
    els.loadingState.hidden = false;
    els.errorState.hidden = true;
    els.emptyState.hidden = true;
    els.filterEmpty.hidden = true;
    els.listPanel.hidden = true;
    els.toolbar.hidden = true;
    els.updatedRelative.hidden = true;
    hideNotice();
  }

  try {
    data = await fetchResult();
    renderOverview(data);
    days = historyDays();
    updateList();
  } catch (error) {
    console.error("读取友链状态失败:", error);
    if (data) {
      showNotice(
        "刷新失败：" + (error.message || "无法读取 result.json") + "。当前显示上一次成功读取的数据。",
        "danger"
      );
    } else {
      showLoadError(error);
    }
  } finally {
    loading = false;
    els.refreshButton.disabled = false;
    els.refreshButton.classList.remove("is-loading");
    els.refreshButton.removeAttribute("aria-busy");
  }
}

els.refreshButton.addEventListener("click", loadResult);
els.retryButton.addEventListener("click", loadResult);

els.searchInput.addEventListener("input", () => {
  filters.query = els.searchInput.value;
  els.clearSearch.hidden = filters.query.length === 0;
  updateList();
});

els.searchInput.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && els.searchInput.value) {
    els.searchInput.value = "";
    filters.query = "";
    els.clearSearch.hidden = true;
    updateList();
  }
});

els.clearSearch.addEventListener("click", () => {
  els.searchInput.value = "";
  filters.query = "";
  els.clearSearch.hidden = true;
  els.searchInput.focus();
  updateList();
});

els.filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setFilter(button.dataset.filter);
    updateList();
  });
});

els.sortSelect.addEventListener("change", () => {
  filters.sort = els.sortSelect.value;
  updateList();
});

els.clearFilters.addEventListener("click", resetFilters);
els.year.textContent = String(new Date().getFullYear());

const site = window.statusSite || {};
document.getElementById("site-owner").textContent = site.owner || "FriendLinkStatus";
if (site.project) {
  document.querySelectorAll("[data-project]").forEach((link) => {
    link.href = site.project;
    link.hidden = false;
  });
}
if (site.apply) {
  const apply = document.querySelector(".apply-link");
  apply.href = site.apply;
  apply.hidden = false;
}

loadResult();
