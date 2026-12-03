/**
 * Maa Chef Amma — Chart.js Renderers
 * Renders mobile-readable Weekly Profit bar chart and Orders by Platform donut chart.
 */

import { formatINR, roundCurrency } from './utils.js';

let weeklyChartInstance = null;
let platformChartInstance = null;

const PLATFORM_PALETTE = [
  '#C9A025', // Brand Gold
  '#38B881', // Warm Emerald
  '#5C92F5', // Soft Cobalt
  '#E07A5F', // Terracotta
  '#A584EB', // Plum
  '#E6BC4C', // Light Champagne Gold
  '#5CC4C6'  // Teal
];

/**
 * Compact Indian Rupee label for Y-axis ticks on narrow mobile screens.
 */
function formatCompactINR(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '₹0';
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

/**
 * Render or update the Weekly Profit Bar Chart.
 */
export function renderWeeklyProfitChart(canvasEl, weeklySummary) {
  if (!canvasEl || typeof window.Chart === 'undefined') return;

  if (weeklyChartInstance) {
    weeklyChartInstance.destroy();
    weeklyChartInstance = null;
  }

  if (!weeklySummary || weeklySummary.length === 0) return;

  const labels = weeklySummary.map((w) => w.label);
  const profits = weeklySummary.map((w) => roundCurrency(w.profit));
  const colors = profits.map((p) => (p >= 0 ? '#C9A025' : '#E05252'));
  const hoverColors = profits.map((p) => (p >= 0 ? '#DFB63B' : '#EC6E6E'));

  weeklyChartInstance = new window.Chart(canvasEl.getContext('2d'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Weekly Profit',
          data: profits,
          backgroundColor: colors,
          hoverBackgroundColor: hoverColors,
          borderRadius: 6,
          maxBarThickness: 44
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#191919',
          borderColor: 'rgba(201, 160, 37, 0.45)',
          borderWidth: 1,
          titleColor: '#F5F2EB',
          bodyColor: '#D6D0C4',
          padding: 12,
          callbacks: {
            label(ctx) {
              const wk = weeklySummary[ctx.dataIndex];
              return [
                `Profit: ${formatINR(wk.profit)}`,
                `Revenue: ${formatINR(wk.revenue)}`,
                `Orders: ${wk.ordersCount}`
              ];
            }
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: 'rgba(255,255,255,0.08)' },
          ticks: {
            color: '#A8A298',
            font: { family: 'Inter, sans-serif', size: 11 },
            maxRotation: 30,
            autoSkip: true
          }
        },
        y: {
          grid: {
            color: 'rgba(255, 255, 255, 0.06)'
          },
          border: { display: false },
          ticks: {
            color: '#A8A298',
            font: { family: 'Inter, sans-serif', size: 11 },
            callback: (val) => formatCompactINR(val)
          }
        }
      }
    }
  });
}

/**
 * Render or update the Orders by Platform Donut Chart.
 */
export function renderPlatformDonutChart(canvasEl, platformSummary) {
  if (!canvasEl || typeof window.Chart === 'undefined') return;

  if (platformChartInstance) {
    platformChartInstance.destroy();
    platformChartInstance = null;
  }

  const activeSlices = (platformSummary || []).filter((p) => p.ordersCount > 0);
  if (activeSlices.length === 0) return;

  const totalOrders = activeSlices.reduce((acc, p) => acc + p.ordersCount, 0);

  platformChartInstance = new window.Chart(canvasEl.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: activeSlices.map((p) => p.name),
      datasets: [
        {
          data: activeSlices.map((p) => p.ordersCount),
          backgroundColor: activeSlices.map((_, i) => PLATFORM_PALETTE[i % PLATFORM_PALETTE.length]),
          borderColor: '#141414',
          borderWidth: 2,
          hoverOffset: 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '64%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            color: '#E7E2D8',
            padding: 14,
            boxWidth: 11,
            boxHeight: 11,
            usePointStyle: true,
            pointStyle: 'circle',
            font: { family: 'Inter, sans-serif', size: 12 }
          }
        },
        tooltip: {
          backgroundColor: '#191919',
          borderColor: 'rgba(201, 160, 37, 0.45)',
          borderWidth: 1,
          titleColor: '#F5F2EB',
          bodyColor: '#D6D0C4',
          padding: 12,
          callbacks: {
            label(ctx) {
              const row = activeSlices[ctx.dataIndex];
              const pct = totalOrders > 0 ? ((row.ordersCount / totalOrders) * 100).toFixed(1) : '0.0';
              return [
                `Orders: ${row.ordersCount} (${pct}%)`,
                `Revenue: ${formatINR(row.revenue)}`,
                `Profit: ${formatINR(row.profit)}`
              ];
            }
          }
        }
      }
    }
  });
}

export function destroyCharts() {
  if (weeklyChartInstance) {
    weeklyChartInstance.destroy();
    weeklyChartInstance = null;
  }
  if (platformChartInstance) {
    platformChartInstance.destroy();
    platformChartInstance = null;
  }
}
