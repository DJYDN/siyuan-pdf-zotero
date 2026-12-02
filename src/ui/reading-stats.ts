import {Dialog} from "siyuan";
import type {PluginHost} from "../host";
import {dailyTotals, formatDuration} from "../reading/stats";

/**
 * Reading analytics panel (F3).
 *
 * Pure SVG + DOM: the plugin ships no chart dependency, and these three views only need bars and
 * a simple distribution, which is cheaper to draw by hand than to bundle a library for.
 */

const DAYS_SHOWN = 30;

function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"}[ch] as string));
}

/** Fill the gaps so a quiet week still reads as time passing instead of collapsing. */
function buildDailySeries(totals: Array<{day: string; seconds: number}>): Array<{day: string; seconds: number}> {
    const byDay = new Map(totals.map(entry => [entry.day, entry.seconds]));
    const out: Array<{day: string; seconds: number}> = [];
    const now = new Date();
    for (let offset = DAYS_SHOWN - 1; offset >= 0; offset -= 1) {
        const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
        out.push({day: key, seconds: byDay.get(key) || 0});
    }
    return out;
}

function barChart(series: Array<{day: string; seconds: number}>): string {
    const width = 100;
    const max = Math.max(1, ...series.map(point => point.seconds));
    const bars = series.map((point, index) => {
        const height = Math.max(point.seconds > 0 ? 2 : 0, Math.round((point.seconds / max) * 100));
        const x = (index / series.length) * width;
        const barWidth = width / series.length * 0.72;
        const title = `${point.day} · ${point.seconds ? formatDuration(point.seconds) : "无记录"}`;
        return `<rect x="${x.toFixed(2)}" y="${(100 - height).toFixed(2)}" width="${barWidth.toFixed(2)}" height="${height}" rx="0.6"><title>${escapeHtml(title)}</title></rect>`;
    }).join("");
    return `<svg class="pz-chart-svg" viewBox="0 0 ${width} 100" preserveAspectRatio="none">${bars}</svg>`;
}

function distributionChart(entries: Array<{label: string; count: number}>, emptyText: string): string {
    if (!entries.length) return `<div class="pz-chart-empty">${escapeHtml(emptyText)}</div>`;
    const max = Math.max(1, ...entries.map(entry => entry.count));
    const rows = entries.map(entry => `
    <div class="pz-chart-row">
      <span class="pz-chart-row-label" title="${escapeHtml(entry.label)}">${escapeHtml(entry.label)}</span>
      <span class="pz-chart-row-bar"><i style="width:${Math.round((entry.count / max) * 100)}%"></i></span>
      <span class="pz-chart-row-count">${entry.count}</span>
    </div>`).join("");
    return `<div class="pz-chart-rows">${rows}</div>`;
}

/** Group attachment years from the library into a decade-ish histogram. */
function yearDistribution(host: PluginHost): Array<{label: string; count: number}> {
    const counts = new Map<number, number>();
    for (const item of host.store.state.zotero.items || []) {
        const year = Number(String(item.year || "").match(/\d{4}/)?.[0]);
        if (!year || year < 1800 || year > 2100) continue;
        counts.set(year, (counts.get(year) || 0) + 1);
    }
    return Array.from(counts.entries())
        .sort((a, b) => a[0] - b[0])
        .slice(-12)
        .map(([year, count]) => ({label: String(year), count}));
}

function journalDistribution(host: PluginHost): Array<{label: string; count: number}> {
    const counts = new Map<string, number>();
    for (const item of host.store.state.zotero.items || []) {
        // Journal lives in the CSL payload, not on the cache item itself.
        const csl = item.csl || {};
        const journal = String(
            csl["container-title"] || csl["collection-title"] || csl.publisher || "",
        ).trim();
        if (!journal) continue;
        counts.set(journal, (counts.get(journal) || 0) + 1);
    }
    return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([journal, count]) => ({label: journal, count}));
}

export function openReadingStats(host: PluginHost): void {
    const dialog = new Dialog({
        title: "阅读统计",
        width: "640px",
        content: `<div class="b3-dialog__content"><div class="pz-chart-loading">统计中…</div></div>`,
    });
    const stats = Object.values(host.store.state.reading || {});
    const totals = dailyTotals(stats);
    const series = buildDailySeries(totals);
    const last7 = series.slice(-7).reduce((sum, point) => sum + point.seconds, 0);
    const last30 = series.reduce((sum, point) => sum + point.seconds, 0);
    const activeDays = series.filter(point => point.seconds > 0).length;
    const totalSeconds = totals.reduce((sum, entry) => sum + entry.seconds, 0);

    dialog.element.querySelector(".b3-dialog__content")!.innerHTML = `
  <div class="pz-stats-summary">
    <div class="pz-stats-card"><span class="pz-stats-card-value">${formatDuration(last7) || "0 分钟"}</span><span class="pz-stats-card-label">最近 7 天</span></div>
    <div class="pz-stats-card"><span class="pz-stats-card-value">${formatDuration(last30) || "0 分钟"}</span><span class="pz-stats-card-label">最近 30 天</span></div>
    <div class="pz-stats-card"><span class="pz-stats-card-value">${activeDays}<small>/${DAYS_SHOWN}</small></span><span class="pz-stats-card-label">有记录天数</span></div>
    <div class="pz-stats-card"><span class="pz-stats-card-value">${formatDuration(totalSeconds) || "0 分钟"}</span><span class="pz-stats-card-label">累计阅读</span></div>
  </div>

  <section class="pz-stats-section">
    <header class="pz-stats-section-title">最近 30 天阅读时长</header>
    ${barChart(series)}
    <div class="pz-chart-axis"><span>${escapeHtml(series[0]?.day.slice(5) || "")}</span><span>${escapeHtml(series[series.length - 1]?.day.slice(5) || "")}</span></div>
  </section>

  <section class="pz-stats-section">
    <header class="pz-stats-section-title">文献年份分布</header>
    ${distributionChart(yearDistribution(host), "文献库还没有带年份的条目")}
  </section>

  <section class="pz-stats-section">
    <header class="pz-stats-section-title">期刊分布 Top 10</header>
    ${distributionChart(journalDistribution(host), "文献库还没有期刊信息")}
  </section>`;
}
