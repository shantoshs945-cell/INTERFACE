/**
 * Maa Chef Amma — UI Rendering & Form Builders
 * Pure DOM/HTML template renderers for Dashboard, Orders, Products, Settings,
 * modals, loading skeletons, confirmations, and toast notifications.
 */

import { computeVariantMetrics } from './analytics.js';
import {
  escapeHTML,
  formatDisplayDate,
  formatINR,
  formatPercent,
  getDateRangeLabel,
  getTodayISO
} from './utils.js';

/* ============================================================================
 * TOASTS, MODALS & CONFIRMATION DIALOG
 * ============================================================================ */

export function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${escapeHTML(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.2s ease';
    setTimeout(() => toast.remove(), 220);
  }, 3200);
}

export function openModal(title, bodyHTML) {
  const root = document.getElementById('modal-root');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');
  if (!root || !titleEl || !bodyEl) return;

  titleEl.textContent = title;
  bodyEl.innerHTML = bodyHTML;
  root.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

export function closeModal() {
  const root = document.getElementById('modal-root');
  const bodyEl = document.getElementById('modal-body');
  if (!root) return;
  root.classList.add('hidden');
  if (bodyEl) bodyEl.innerHTML = '';
  document.body.style.overflow = '';
}

/**
 * Custom promise-based confirmation dialog (never uses browser confirm()).
 */
export function confirmAction({
  title = 'Confirm Archive',
  message = 'Are you sure?',
  confirmLabel = 'Archive',
  confirmVariant = 'danger'
}) {
  return new Promise((resolve) => {
    const root = document.getElementById('confirm-root');
    const titleEl = document.getElementById('confirm-title');
    const msgEl = document.getElementById('confirm-message');
    const okBtn = document.getElementById('confirm-ok-btn');
    const cancelBtn = document.getElementById('confirm-cancel-btn');
    const closeBtn = document.getElementById('confirm-close-btn');

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = confirmLabel;
    okBtn.className = `btn btn-${confirmVariant}`;

    root.classList.remove('hidden');

    const cleanup = (result) => {
      root.classList.add('hidden');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      closeBtn.removeEventListener('click', onCancel);
      root.removeEventListener('click', onBackdrop);
      resolve(result);
    };

    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = (e) => {
      if (e.target === root) cleanup(false);
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    closeBtn.addEventListener('click', onCancel);
    root.addEventListener('click', onBackdrop);
  });
}

/* ============================================================================
 * LOADING SKELETON
 * ============================================================================ */

export function renderLoadingSkeleton() {
  return `
    <div class="section-stack" aria-label="Loading dashboard data">
      <div class="kpi-grid">
        <div class="skeleton skeleton-kpi"></div>
        <div class="skeleton skeleton-kpi"></div>
        <div class="skeleton skeleton-kpi"></div>
        <div class="skeleton skeleton-kpi"></div>
        <div class="skeleton skeleton-kpi"></div>
        <div class="skeleton skeleton-kpi"></div>
      </div>
      <div class="dashboard-2col">
        <div class="skeleton skeleton-card"></div>
        <div class="skeleton skeleton-card"></div>
      </div>
      <div class="skeleton skeleton-card"></div>
    </div>
  `;
}

/* ============================================================================
 * DASHBOARD PAGE
 * ============================================================================ */

export function renderDashboardPage(state, uiState, analytics) {
  const { dashboardPreset, dashboardCustomFrom, dashboardCustomTo } = uiState;
  const { summary, weeklySummary, platformSummary, productPerformance, enrichedOrders } = analytics;
  const activeOrdersTotal = (state.orders || []).filter((o) => !o.is_archived).length;
  const rangeLabel = getDateRangeLabel(dashboardPreset, dashboardCustomFrom, dashboardCustomTo);

  const presets = [
    { key: 'last_30_days', label: 'Last 30 days' },
    { key: 'this_week', label: 'This week' },
    { key: 'this_month', label: 'This month' },
    { key: 'all_time', label: 'All time' },
    { key: 'custom', label: 'Custom' }
  ];

  const chipsHTML = presets
    .map((p) => `
      <button type="button" class="chip ${dashboardPreset === p.key ? 'active' : ''}" data-action="set-dashboard-preset" data-preset="${p.key}">
        ${p.label}
      </button>
    `)
    .join('');

  const customDateHTML = dashboardPreset === 'custom'
    ? `
      <div class="custom-date-bar">
        <div class="field-group">
          <label for="dash-custom-from">From</label>
          <input id="dash-custom-from" type="date" value="${escapeHTML(dashboardCustomFrom)}" />
        </div>
        <div class="field-group">
          <label for="dash-custom-to">To</label>
          <input id="dash-custom-to" type="date" value="${escapeHTML(dashboardCustomTo)}" />
        </div>
      </div>
    `
    : '';

  const profitClass = summary.totalProfit > 0 ? 'text-green' : summary.totalProfit < 0 ? 'text-red' : '';
  const avgProfitClass = summary.avgProfitPerOrder > 0 ? 'text-gold' : summary.avgProfitPerOrder < 0 ? 'text-red' : '';

  const kpisHTML = `
    <section class="kpi-grid" aria-label="Business summary">
      <div class="kpi-card">
        <span class="kpi-label">Total Orders</span>
        <strong class="kpi-value tabular">${summary.totalOrders}</strong>
        <span class="kpi-sub">${summary.totalUnits} total units sold</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Total Revenue</span>
        <strong class="kpi-value tabular">${formatINR(summary.totalRevenue)}</strong>
        <span class="kpi-sub">Excludes extra charges</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Making Cost</span>
        <strong class="kpi-value tabular">${formatINR(summary.totalMakingCost)}</strong>
        <span class="kpi-sub">Includes packing cost</span>
      </div>
      <div class="kpi-card kpi-highlight">
        <span class="kpi-label">Total Profit</span>
        <strong class="kpi-value tabular ${profitClass}">${formatINR(summary.totalProfit)}</strong>
        <span class="kpi-sub">${formatPercent(summary.overallMarginPercent)} margin</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Avg Profit / Order</span>
        <strong class="kpi-value tabular ${avgProfitClass}">${formatINR(summary.avgProfitPerOrder)}</strong>
        <span class="kpi-sub">Per completed order</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Extra Charges</span>
        <strong class="kpi-value tabular">${formatINR(summary.totalExtraCharges)}</strong>
        <span class="kpi-sub">Separate (not in profit)</span>
      </div>
    </section>
  `;

  let bodyHTML = '';

  if (activeOrdersTotal === 0) {
    bodyHTML = `
      <div class="empty-state">
        <div class="empty-icon">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
        </div>
        <h3>Welcome to Maa Chef Amma</h3>
        <p>Your dashboard starts completely empty. Set up your platforms in Settings and products in Products, then log your first order.</p>
        <div class="header-actions" style="justify-content:center">
          <button type="button" class="btn btn-primary" data-action="open-add-order">+ Log First Order</button>
          <button type="button" class="btn btn-secondary" data-nav="products">Add Products</button>
          <button type="button" class="btn btn-secondary" data-nav="settings">Add Platforms</button>
        </div>
      </div>
    `;
  } else if (summary.totalOrders === 0) {
    bodyHTML = `
      <div class="empty-state">
        <div class="empty-icon">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
        </div>
        <h3>No orders in this date range</h3>
        <p>No active orders found for <strong>${escapeHTML(rangeLabel)}</strong>. Try switching to "All time" or log a new order.</p>
        <div class="header-actions" style="justify-content:center">
          <button type="button" class="btn btn-secondary" data-action="set-dashboard-preset" data-preset="all_time">View All Time</button>
          <button type="button" class="btn btn-primary" data-action="open-add-order">+ Add Order</button>
        </div>
      </div>
    `;
  } else {
    const weeklyRowsHTML = weeklySummary
      .map((wk) => `
        <tr>
          <td><span class="cell-primary">${escapeHTML(wk.label)}</span></td>
          <td class="num">${wk.ordersCount}</td>
          <td class="num">${formatINR(wk.revenue)}</td>
          <td class="num ${wk.profit >= 0 ? 'text-green' : 'text-red'}"><strong>${formatINR(wk.profit)}</strong></td>
        </tr>
      `)
      .join('');

    const platformRowsHTML = platformSummary
      .map((pl) => `
        <tr>
          <td>
            <span class="cell-primary">${escapeHTML(pl.name)}</span>
            ${pl.isBankSettled ? '<span class="badge badge-gold">Bank Settled</span>' : ''}
            ${pl.isArchived ? '<span class="badge badge-archived">Archived</span>' : ''}
          </td>
          <td class="num">${pl.ordersCount}</td>
          <td class="num">${formatINR(pl.revenue)}</td>
          <td class="num ${pl.profit >= 0 ? 'text-green' : 'text-red'}"><strong>${formatINR(pl.profit)}</strong></td>
        </tr>
      `)
      .join('');

    const productPerfRowsHTML = productPerformance.length > 0
      ? productPerformance
          .map((row) => `
            <tr class="${row.isBestSeller ? 'row-best-seller' : ''}">
              <td>
                <span class="cell-primary">${escapeHTML(row.productName)}</span>
                <span class="cell-secondary">
                  ${escapeHTML(row.variantLabel)}
                  ${row.isBestSeller ? '<span class="badge badge-gold">Best Seller</span>' : ''}
                  ${row.isArchived ? '<span class="badge badge-archived">Archived</span>' : ''}
                </span>
              </td>
              <td class="num"><strong>${row.unitsSold}</strong></td>
              <td class="num">${formatINR(row.revenue)}</td>
              <td class="num ${row.profit >= 0 ? 'text-green' : 'text-red'}"><strong>${formatINR(row.profit)}</strong></td>
            </tr>
          `)
          .join('')
      : `<tr><td colspan="4" class="cell-secondary">No item sales recorded in this period.</td></tr>`;

    const recentOrdersHTML = enrichedOrders
      .slice(0, 6)
      .map((order) => renderOrderCardHTML(order, { compact: true }))
      .join('');

    bodyHTML = `
      <div class="dashboard-2col">
        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Weekly Profit</h2>
              <p class="card-subtitle">Profit by week (Monday – Sunday)</p>
            </div>
          </div>
          <div class="chart-box">
            <canvas id="weekly-profit-chart" aria-label="Weekly Profit Bar Chart"></canvas>
          </div>
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:36%">Week</th>
                <th class="num" style="width:16%">Orders</th>
                <th class="num" style="width:24%">Revenue</th>
                <th class="num" style="width:24%">Profit</th>
              </tr>
            </thead>
            <tbody>${weeklyRowsHTML}</tbody>
          </table>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Orders by Platform</h2>
              <p class="card-subtitle">Order share, revenue &amp; profit</p>
            </div>
          </div>
          <div class="chart-box chart-box-donut">
            <canvas id="platform-donut-chart" aria-label="Orders by Platform Donut Chart"></canvas>
          </div>
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:36%">Platform</th>
                <th class="num" style="width:16%">Orders</th>
                <th class="num" style="width:24%">Revenue</th>
                <th class="num" style="width:24%">Profit</th>
              </tr>
            </thead>
            <tbody>${platformRowsHTML}</tbody>
          </table>
        </section>
      </div>

      <section class="card" style="margin-bottom:18px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">Product Performance</h2>
            <p class="card-subtitle">Sorted by units sold • Top product highlighted</p>
          </div>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:42%">Product &amp; Variant</th>
              <th class="num" style="width:14%">Units</th>
              <th class="num" style="width:22%">Revenue</th>
              <th class="num" style="width:22%">Profit</th>
            </tr>
          </thead>
          <tbody>${productPerfRowsHTML}</tbody>
        </table>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Recent Orders</h2>
            <p class="card-subtitle">Latest orders in ${escapeHTML(rangeLabel)}</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-nav="orders">View all</button>
        </div>
        <div class="orders-list">
          ${recentOrdersHTML}
        </div>
      </section>
    `;
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Business Dashboard</h1>
        <p class="page-desc">${escapeHTML(rangeLabel)}</p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-action="open-export">Download Excel / CSV</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-add-order">+ Add Order</button>
      </div>
    </div>

    <div class="chip-row" role="group" aria-label="Dashboard date range filter">
      ${chipsHTML}
    </div>
    ${customDateHTML}
    ${kpisHTML}
    ${bodyHTML}
  `;
}

/* ============================================================================
 * ORDERS PAGE & ORDER CARD
 * ============================================================================ */

function renderOrderCardHTML(order, { compact = false } = {}) {
  const itemLines = order.items
    .map((it) => `
      <div class="order-item-line">
        <span>
          <strong>${it.quantity}×</strong> ${escapeHTML(it.display.productName)} (${escapeHTML(it.display.variantLabel)})
          ${it.display.isArchived ? '<span class="badge badge-archived">Archived item</span>' : ''}
        </span>
        <span class="tabular">
          ${order.is_bank_settled
            ? `Cost ${formatINR(it.making_cost_snapshot * it.quantity)}`
            : `${formatINR(it.selling_price_snapshot)} × ${it.quantity}`}
        </span>
      </div>
    `)
    .join('');

  const revenueLabel = order.metrics.isBankSettled ? 'Bank Settled' : 'Revenue';
  const profitClass = order.metrics.profit > 0 ? 'text-green' : order.metrics.profit < 0 ? 'text-red' : '';

  return `
    <article class="order-card">
      <div class="order-card-top">
        <div>
          <span class="order-date">${formatDisplayDate(order.order_date)}</span>
          ${order.customer_note ? `<div class="order-customer">${escapeHTML(order.customer_note)}</div>` : ''}
        </div>
        <div class="header-actions">
          <span class="badge ${order.is_bank_settled ? 'badge-gold' : 'badge-muted'}">${escapeHTML(order.platformName)}</span>
          ${order.is_bank_settled ? '<span class="badge badge-gold">Bank Settled</span>' : ''}
          ${order.platformArchived ? '<span class="badge badge-archived">Archived Platform</span>' : ''}
        </div>
      </div>

      <div class="order-items-summary">
        ${itemLines || '<span class="cell-secondary">No active line items</span>'}
      </div>

      <div class="order-metrics-row">
        <div class="order-metric">
          <span>${revenueLabel}</span>
          <strong>${formatINR(order.metrics.revenue)}</strong>
        </div>
        <div class="order-metric">
          <span>Making Cost</span>
          <strong>${formatINR(order.metrics.makingCost)}</strong>
        </div>
        <div class="order-metric">
          <span>Profit</span>
          <strong class="${profitClass}">${formatINR(order.metrics.profit)}</strong>
        </div>
      </div>

      <div class="order-card-actions">
        ${order.metrics.extraCharges > 0
          ? `<span class="badge badge-muted">Extra charges: ${formatINR(order.metrics.extraCharges)} (not in profit)</span>`
          : '<span class="cell-secondary">No extra charges</span>'}
        <div class="action-btn-group">
          <button type="button" class="btn btn-secondary btn-sm" data-action="edit-order" data-id="${order.id}">Edit</button>
          ${!compact
            ? `<button type="button" class="btn btn-danger btn-sm" data-action="archive-order" data-id="${order.id}">Archive</button>`
            : ''}
        </div>
      </div>
    </article>
  `;
}

export function renderOrdersPage(state, uiState, allOrdersAnalytics) {
  const { ordersSearch, ordersPlatformFilter, ordersPreset } = uiState;
  const activePlatforms = (state.platforms || []).filter((p) => !p.is_archived);
  const usedArchivedPlatforms = (state.platforms || []).filter((p) =>
    p.is_archived && (state.orders || []).some((o) => !o.is_archived && o.platform_id === p.id)
  );
  const filterPlatforms = [...activePlatforms, ...usedArchivedPlatforms];

  const presetOptions = [
    { key: 'all_time', label: 'All orders' },
    { key: 'last_30_days', label: 'Last 30 days' },
    { key: 'this_week', label: 'This week' },
    { key: 'this_month', label: 'This month' }
  ];

  const chipsHTML = presetOptions
    .map((p) => `
      <button type="button" class="chip ${ordersPreset === p.key ? 'active' : ''}" data-action="set-orders-preset" data-preset="${p.key}">
        ${p.label}
      </button>
    `)
    .join('');

  const query = (ordersSearch || '').trim().toLowerCase();
  const filtered = allOrdersAnalytics.enrichedOrders.filter((order) => {
    if (ordersPlatformFilter && ordersPlatformFilter !== 'all' && order.platform_id !== ordersPlatformFilter) {
      return false;
    }
    if (!query) return true;
    const textMatch =
      (order.customer_note || '').toLowerCase().includes(query) ||
      (order.platformName || '').toLowerCase().includes(query) ||
      (order.order_date || '').includes(query) ||
      order.items.some((it) =>
        it.display.productName.toLowerCase().includes(query) ||
        it.display.variantLabel.toLowerCase().includes(query)
      );
    return textMatch;
  });

  const platformOptionsHTML = [
    `<option value="all">All platforms</option>`,
    ...filterPlatforms.map((pl) => `
      <option value="${pl.id}" ${ordersPlatformFilter === pl.id ? 'selected' : ''}>
        ${escapeHTML(pl.name)}${pl.is_archived ? ' (Archived)' : ''}
      </option>
    `)
  ].join('');

  const listHTML = filtered.length > 0
    ? `<div class="orders-list">${filtered.map((o) => renderOrderCardHTML(o)).join('')}</div>`
    : `
      <div class="empty-state">
        <div class="empty-icon">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/></svg>
        </div>
        <h3>${(state.orders || []).filter((o) => !o.is_archived).length === 0 ? 'No orders yet' : 'No matching orders'}</h3>
        <p>${(state.orders || []).filter((o) => !o.is_archived).length === 0
          ? 'Log your first homemade food order in just a few taps.'
          : 'Try clearing your search or changing the platform/date filter.'}</p>
        <button type="button" class="btn btn-primary" data-action="open-add-order">+ Add Order</button>
      </div>
    `;

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Orders</h1>
        <p class="page-desc">${filtered.length} order${filtered.length === 1 ? '' : 's'} shown</p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-action="open-export">Download</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-add-order">+ Add Order</button>
      </div>
    </div>

    <div class="chip-row">${chipsHTML}</div>

    <div class="filter-toolbar">
      <input id="orders-search-input" type="search" placeholder="Search customer, product, or date..." value="${escapeHTML(ordersSearch)}" />
      <select id="orders-platform-select" aria-label="Filter orders by platform">
        ${platformOptionsHTML}
      </select>
    </div>

    ${listHTML}
  `;
}

/* ============================================================================
 * PRODUCTS PAGE
 * ============================================================================ */

export function renderProductsPage(state, uiState) {
  const activeCategories = (state.categories || []).filter((c) => !c.is_archived);
  const activeCatIds = new Set(activeCategories.map((c) => c.id));
  const activeProducts = (state.products || []).filter((p) => !p.is_archived && activeCatIds.has(p.category_id));
  const activeVariants = (state.variants || []).filter((v) => !v.is_archived);

  let selectedCatId = uiState.selectedCategoryId || 'all';
  if (selectedCatId !== 'all' && !activeCatIds.has(selectedCatId)) {
    selectedCatId = 'all';
  }

  const countByCat = new Map();
  for (const prod of activeProducts) {
    countByCat.set(prod.category_id, (countByCat.get(prod.category_id) || 0) + 1);
  }

  const categoryTabsHTML = activeCategories.length > 0
    ? `
      <div class="chip-row" role="tablist" aria-label="Product categories">
        <button type="button" class="chip ${selectedCatId === 'all' ? 'active' : ''}" data-action="select-category-tab" data-id="all">
          All (${activeProducts.length})
        </button>
        ${activeCategories.map((cat) => `
          <button type="button" class="chip ${selectedCatId === cat.id ? 'active' : ''}" data-action="select-category-tab" data-id="${cat.id}">
            ${escapeHTML(cat.name)} (${countByCat.get(cat.id) || 0})
          </button>
        `).join('')}
      </div>
    `
    : '';

  const selectedCategory = activeCategories.find((c) => c.id === selectedCatId);
  const categoryManageBarHTML = selectedCategory
    ? `
      <div class="category-manage-bar">
        <div>
          <strong class="text-gold">${escapeHTML(selectedCategory.name)}</strong>
          <span class="cell-secondary" style="display:inline;margin-left:8px;">Category options</span>
        </div>
        <div class="header-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="rename-category" data-id="${selectedCategory.id}">Rename</button>
          <button type="button" class="btn btn-danger btn-sm" data-action="archive-category" data-id="${selectedCategory.id}">Archive</button>
        </div>
      </div>
    `
    : '';

  const visibleProducts = selectedCatId === 'all'
    ? activeProducts
    : activeProducts.filter((p) => p.category_id === selectedCatId);

  let contentHTML = '';

  if (activeCategories.length === 0) {
    contentHTML = `
      <div class="empty-state">
        <div class="empty-icon">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>
        </div>
        <h3>No categories yet</h3>
        <p>Start by adding your first product category — for example, Pickles or Premix Powders.</p>
        <button type="button" class="btn btn-primary" data-action="open-add-category">+ Add First Category</button>
      </div>
    `;
  } else if (visibleProducts.length === 0) {
    contentHTML = `
      <div class="empty-state">
        <div class="empty-icon">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/></svg>
        </div>
        <h3>No products yet${selectedCategory ? ` in ${escapeHTML(selectedCategory.name)}` : ''}</h3>
        <p>Add your first homemade product, then add its pack sizes or weight variants.</p>
        <button type="button" class="btn btn-primary" data-action="open-add-product">+ Add First Product</button>
      </div>
    `;
  } else {
    const categoriesMap = new Map(activeCategories.map((c) => [c.id, c]));
    contentHTML = `
      <div class="products-grid">
        ${visibleProducts.map((product) => {
          const cat = categoriesMap.get(product.category_id);
          const prodVariants = activeVariants.filter((v) => v.product_id === product.id);
          const isExpanded = uiState.expandedProductIds.has(product.id);

          let priceSummary = 'No variants yet';
          if (prodVariants.length > 0) {
            const prices = prodVariants.map((v) => Number(v.selling_price));
            const minP = Math.min(...prices);
            const maxP = Math.max(...prices);
            priceSummary = `${prodVariants.length} variant${prodVariants.length > 1 ? 's' : ''} • ${minP === maxP ? formatINR(minP) : `${formatINR(minP)} – ${formatINR(maxP)}`}`;
          }

          const variantsHTML = prodVariants.length > 0
            ? prodVariants.map((v) => {
                const vm = computeVariantMetrics(v);
                const profitColor = vm.profitPerUnit > 0 ? 'text-green' : vm.profitPerUnit < 0 ? 'text-red' : '';
                return `
                  <div class="variant-card">
                    <div class="variant-top">
                      <span class="variant-label">${escapeHTML(v.label)}</span>
                      <span class="badge ${vm.profitPerUnit >= 0 ? 'badge-green' : 'badge-archived'}">
                        ${formatINR(vm.profitPerUnit)} profit (${formatPercent(vm.marginPercent)})
                      </span>
                    </div>
                    <div class="variant-metrics-grid">
                      <div class="variant-stat">
                        <span>Making Cost (incl. packing)</span>
                        <strong>${formatINR(vm.makingCost)}</strong>
                      </div>
                      <div class="variant-stat">
                        <span>MRP</span>
                        <strong>${formatINR(vm.mrp)}</strong>
                      </div>
                      <div class="variant-stat">
                        <span>Selling Price</span>
                        <strong>${formatINR(vm.sellingPrice)}</strong>
                      </div>
                      <div class="variant-stat">
                        <span>Meesho Price</span>
                        <strong>${vm.meeshoPrice !== null ? formatINR(vm.meeshoPrice) : '—'}</strong>
                      </div>
                      <div class="variant-stat">
                        <span>Profit / Unit</span>
                        <strong class="${profitColor}">${formatINR(vm.profitPerUnit)}</strong>
                      </div>
                      <div class="variant-stat">
                        <span>Margin %</span>
                        <strong class="${profitColor}">${formatPercent(vm.marginPercent)}</strong>
                      </div>
                    </div>
                    <div class="variant-actions">
                      <button type="button" class="btn btn-secondary btn-sm" data-action="edit-variant" data-id="${v.id}">Edit Variant</button>
                      <button type="button" class="btn btn-danger btn-sm" data-action="archive-variant" data-id="${v.id}">Archive</button>
                    </div>
                  </div>
                `;
              }).join('')
            : `<p class="cell-secondary" style="margin:8px 0;">No variants yet. Tap "+ Add Variant" to set weight/pack size and pricing.</p>`;

          return `
            <article class="product-card ${isExpanded ? 'expanded' : ''}">
              <button type="button" class="product-card-header" data-action="toggle-product" data-id="${product.id}" aria-expanded="${isExpanded}">
                <div class="product-header-main">
                  <div class="product-name">${escapeHTML(product.name)}</div>
                  <div class="product-meta">
                    <span class="badge badge-gold">${escapeHTML(cat?.name || 'Category')}</span>
                    <span>${escapeHTML(priceSummary)}</span>
                  </div>
                </div>
                <svg class="chevron-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
              </button>

              ${isExpanded ? `
                <div class="product-card-body">
                  ${(product.description || product.notes) ? `
                    <div class="product-notes-box">
                      ${product.description ? `<div><strong>Description:</strong> ${escapeHTML(product.description)}</div>` : ''}
                      ${product.notes ? `<div style="margin-top:4px;"><strong>Notes:</strong> ${escapeHTML(product.notes)}</div>` : ''}
                    </div>
                  ` : ''}
                  <div class="product-toolbar">
                    <button type="button" class="btn btn-primary btn-sm" data-action="open-add-variant" data-product-id="${product.id}">+ Add Variant</button>
                    <div class="header-actions">
                      <button type="button" class="btn btn-secondary btn-sm" data-action="edit-product" data-id="${product.id}">Edit Product</button>
                      <button type="button" class="btn btn-danger btn-sm" data-action="archive-product" data-id="${product.id}">Archive Product</button>
                    </div>
                  </div>
                  <div class="variants-list">
                    ${variantsHTML}
                  </div>
                </div>
              ` : ''}
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Products &amp; Pricing</h1>
        <p class="page-desc">Tap any product card to view or add variants and profit margins.</p>
      </div>
      <div class="header-actions">
        <button type="button" class="btn btn-gold-outline btn-sm" data-action="open-add-category">+ Add Category</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-add-product">+ Add Product</button>
      </div>
    </div>

    ${categoryTabsHTML}
    ${categoryManageBarHTML}
    ${contentHTML}
  `;
}

/* ============================================================================
 * SETTINGS PAGE (Platforms, Account, Export, Archive Restore Center)
 * ============================================================================ */

export function renderSettingsPage(state, uiState, user) {
  const activePlatforms = (state.platforms || []).filter((p) => !p.is_archived);
  const archiveTab = uiState.archiveTab || 'orders';

  const platformsHTML = activePlatforms.length > 0
    ? `
      <div class="platform-list">
        ${activePlatforms.map((pl) => `
          <div class="list-item-row">
            <div>
              <strong class="cell-primary">${escapeHTML(pl.name)}</strong>
              <span class="cell-secondary">
                ${pl.is_bank_settled
                  ? 'Bank-settled payout mode (e.g. Meesho) — Profit = Settled amount − Making cost'
                  : 'Standard order mode — Profit = (Selling price − Making cost) × Qty'}
              </span>
            </div>
            <div class="header-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-action="edit-platform" data-id="${pl.id}">Edit</button>
              <button type="button" class="btn btn-danger btn-sm" data-action="archive-platform" data-id="${pl.id}">Archive</button>
            </div>
          </div>
        `).join('')}
      </div>
    `
    : `
      <div class="empty-state">
        <h3>No platforms added yet</h3>
        <p>Add the sales channels you sell on — such as Website, Instagram DM, Local WhatsApp, and Meesho.</p>
        <button type="button" class="btn btn-primary" data-action="open-add-platform">+ Add First Platform</button>
      </div>
    `;

  const archivedCategories = (state.categories || []).filter((c) => c.is_archived);
  const archivedProducts = (state.products || []).filter((p) => p.is_archived);
  const archivedVariants = (state.variants || []).filter((v) => v.is_archived);
  const archivedOrders = (state.orders || []).filter((o) => o.is_archived);
  const archivedPlatforms = (state.platforms || []).filter((p) => p.is_archived);

  const archiveCounts = {
    orders: archivedOrders.length,
    products: archivedProducts.length,
    variants: archivedVariants.length,
    categories: archivedCategories.length,
    platforms: archivedPlatforms.length
  };

  const categoriesById = new Map((state.categories || []).map((c) => [c.id, c]));
  const productsById = new Map((state.products || []).map((p) => [p.id, p]));
  const platformsById = new Map((state.platforms || []).map((pl) => [pl.id, pl]));

  let archiveRowsHTML = '';
  if (archiveTab === 'categories') {
    archiveRowsHTML = archivedCategories.map((c) => `
      <div class="list-item-row">
        <div>
          <strong class="cell-primary">${escapeHTML(c.name)}</strong>
          <span class="cell-secondary">Archived ${c.archived_at ? formatDisplayDate(c.archived_at.slice(0, 10)) : ''}</span>
        </div>
        <button type="button" class="btn btn-gold-outline btn-sm" data-action="restore-item" data-type="category" data-id="${c.id}">Restore</button>
      </div>
    `).join('');
  } else if (archiveTab === 'products') {
    archiveRowsHTML = archivedProducts.map((p) => {
      const cat = categoriesById.get(p.category_id);
      return `
        <div class="list-item-row">
          <div>
            <strong class="cell-primary">${escapeHTML(p.name)}</strong>
            <span class="cell-secondary">Category: ${escapeHTML(cat?.name || 'Category')}${cat?.is_archived ? ' (will also restore category)' : ''}</span>
          </div>
          <button type="button" class="btn btn-gold-outline btn-sm" data-action="restore-item" data-type="product" data-id="${p.id}">Restore</button>
        </div>
      `;
    }).join('');
  } else if (archiveTab === 'variants') {
    archiveRowsHTML = archivedVariants.map((v) => {
      const prod = productsById.get(v.product_id);
      return `
        <div class="list-item-row">
          <div>
            <strong class="cell-primary">${escapeHTML(prod?.name || 'Product')} — ${escapeHTML(v.label)}</strong>
            <span class="cell-secondary">Selling: ${formatINR(v.selling_price)} • Cost: ${formatINR(v.making_cost)}</span>
          </div>
          <button type="button" class="btn btn-gold-outline btn-sm" data-action="restore-item" data-type="variant" data-id="${v.id}">Restore</button>
        </div>
      `;
    }).join('');
  } else if (archiveTab === 'platforms') {
    archiveRowsHTML = archivedPlatforms.map((pl) => `
      <div class="list-item-row">
        <div>
          <strong class="cell-primary">${escapeHTML(pl.name)}</strong>
          <span class="cell-secondary">${pl.is_bank_settled ? 'Bank-settled mode' : 'Standard mode'}</span>
        </div>
        <button type="button" class="btn btn-gold-outline btn-sm" data-action="restore-item" data-type="platform" data-id="${pl.id}">Restore</button>
      </div>
    `).join('');
  } else {
    archiveRowsHTML = archivedOrders.map((o) => {
      const pl = platformsById.get(o.platform_id);
      return `
        <div class="list-item-row">
          <div>
            <strong class="cell-primary">${formatDisplayDate(o.order_date)} • ${escapeHTML(pl?.name || o.platform_name_snapshot || 'Order')}</strong>
            <span class="cell-secondary">${escapeHTML(o.customer_note || 'No customer note')}</span>
          </div>
          <button type="button" class="btn btn-gold-outline btn-sm" data-action="restore-item" data-type="order" data-id="${o.id}">Restore</button>
        </div>
      `;
    }).join('');
  }

  return `
    <div class="page-header">
      <div>
        <h1 class="page-title">Settings</h1>
        <p class="page-desc">Manage sales platforms, exports, archived items, and your owner account.</p>
      </div>
    </div>

    <div class="settings-stack">
      <section class="card card-gold">
        <div class="card-header">
          <div>
            <h2 class="card-title">Sales Platforms</h2>
            <p class="card-subtitle">Add platforms like Website, Instagram DM, Local WhatsApp, Meesho, or new channels later.</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-add-platform">+ Add Platform</button>
        </div>
        ${platformsHTML}
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Export Business Data</h2>
            <p class="card-subtitle">Download an Excel workbook (.xlsx with 5 sheets) or CSV backup.</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="open-export">Download Data</button>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Archived Items &amp; Restore</h2>
            <p class="card-subtitle">Nothing is ever permanently deleted. Restore anything archived anytime.</p>
          </div>
        </div>
        <div class="chip-row">
          <button type="button" class="chip ${archiveTab === 'orders' ? 'active' : ''}" data-action="select-archive-tab" data-tab="orders">Orders (${archiveCounts.orders})</button>
          <button type="button" class="chip ${archiveTab === 'products' ? 'active' : ''}" data-action="select-archive-tab" data-tab="products">Products (${archiveCounts.products})</button>
          <button type="button" class="chip ${archiveTab === 'variants' ? 'active' : ''}" data-action="select-archive-tab" data-tab="variants">Variants (${archiveCounts.variants})</button>
          <button type="button" class="chip ${archiveTab === 'categories' ? 'active' : ''}" data-action="select-archive-tab" data-tab="categories">Categories (${archiveCounts.categories})</button>
          <button type="button" class="chip ${archiveTab === 'platforms' ? 'active' : ''}" data-action="select-archive-tab" data-tab="platforms">Platforms (${archiveCounts.platforms})</button>
        </div>
        <div class="archive-list">
          ${archiveRowsHTML || `<p class="cell-secondary">No archived ${escapeHTML(archiveTab)}.</p>`}
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Owner Account</h2>
            <p class="card-subtitle">Signed in as <strong>${escapeHTML(user?.email || 'Owner')}</strong> • Kept logged in on this device</p>
          </div>
          <button type="button" class="btn btn-danger btn-sm" data-action="logout">Sign Out</button>
        </div>
      </section>
    </div>
  `;
}

/* ============================================================================
 * MODAL FORMS
 * ============================================================================ */

export function buildCategoryFormHTML(category = null) {
  return `
    <form id="category-form" class="form-stack" novalidate>
      <div id="modal-form-error" class="alert-banner alert-error hidden"></div>
      <div class="field-group">
        <label for="cat-name-input">Category Name *</label>
        <input id="cat-name-input" type="text" placeholder="e.g., Pickles, Premix Powders" value="${escapeHTML(category?.name || '')}" required />
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button>
        <button type="submit" class="btn btn-primary">${category ? 'Save Category' : 'Add Category'}</button>
      </div>
    </form>
  `;
}

export function buildProductFormHTML(state, product = null, defaultCategoryId = '') {
  const activeCategories = (state.categories || []).filter((c) => !c.is_archived);
  const selectedCatId = product?.category_id || defaultCategoryId || activeCategories[0]?.id || '';

  // Include current category if editing a product whose category was archived
  const categoryOptions = [...activeCategories];
  if (product && !categoryOptions.some((c) => c.id === product.category_id)) {
    const archivedCat = (state.categories || []).find((c) => c.id === product.category_id);
    if (archivedCat) categoryOptions.push(archivedCat);
  }

  return `
    <form id="product-form" class="form-stack" novalidate>
      <div id="modal-form-error" class="alert-banner alert-error hidden"></div>
      <div class="field-group">
        <label for="prod-category-select">Category *</label>
        <select id="prod-category-select" required>
          ${categoryOptions.map((c) => `
            <option value="${c.id}" ${c.id === selectedCatId ? 'selected' : ''}>
              ${escapeHTML(c.name)}${c.is_archived ? ' (Archived)' : ''}
            </option>
          `).join('')}
        </select>
      </div>
      <div class="field-group">
        <label for="prod-name-input">Product Name *</label>
        <input id="prod-name-input" type="text" placeholder="e.g., Avakaya Mango Pickle" value="${escapeHTML(product?.name || '')}" required />
      </div>
      <div class="field-group">
        <label for="prod-desc-input">Description <span class="field-hint">Optional</span></label>
        <textarea id="prod-desc-input" placeholder="e.g., Traditional cold-pressed sesame oil pickle">${escapeHTML(product?.description || '')}</textarea>
      </div>
      <div class="field-group">
        <label for="prod-notes-input">Internal Notes <span class="field-hint">Optional</span></label>
        <textarea id="prod-notes-input" placeholder="e.g., Best-selling batch size, shelf life notes">${escapeHTML(product?.notes || '')}</textarea>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button>
        <button type="submit" class="btn btn-primary">${product ? 'Save Product' : 'Add Product'}</button>
      </div>
    </form>
  `;
}

export function buildVariantFormHTML(product, variant = null) {
  const metrics = variant
    ? computeVariantMetrics(variant)
    : { profitPerUnit: 0, marginPercent: 0 };

  return `
    <form id="variant-form" class="form-stack" novalidate>
      <div id="modal-form-error" class="alert-banner alert-error hidden"></div>
      <div class="badge badge-gold" style="align-self:flex-start;">Product: ${escapeHTML(product.name)}</div>

      <div class="field-group">
        <label for="var-label-input">Variant Label *</label>
        <input id="var-label-input" type="text" placeholder="e.g., 250g Glass Jar, 500g Pack" value="${escapeHTML(variant?.label || '')}" required />
      </div>

      <div class="form-grid-2">
        <div class="field-group">
          <label for="var-cost-input">
            <span>Making Cost (₹) *</span>
            <span class="field-hint">include packing cost</span>
          </label>
          <input id="var-cost-input" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0" value="${variant ? variant.making_cost : ''}" required />
        </div>

        <div class="field-group">
          <label for="var-mrp-input">MRP (₹) *</label>
          <input id="var-mrp-input" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0" value="${variant ? variant.mrp : ''}" required />
        </div>
      </div>

      <div class="form-grid-2">
        <div class="field-group">
          <label for="var-selling-input">Selling Price (₹) *</label>
          <input id="var-selling-input" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0" value="${variant ? variant.selling_price : ''}" required />
        </div>

        <div class="field-group">
          <label for="var-meesho-input">Meesho Price (₹) <span class="field-hint">Optional</span></label>
          <input id="var-meesho-input" type="number" step="0.01" min="0" inputmode="decimal" placeholder="Leave blank if not on Meesho" value="${variant && variant.meesho_price !== null && variant.meesho_price !== undefined ? variant.meesho_price : ''}" />
        </div>
      </div>

      <div id="variant-margin-preview" class="order-live-summary">
        <div class="summary-line">
          <span>Profit per unit (Selling Price − Making Cost)</span>
          <strong id="var-preview-profit" class="tabular ${metrics.profitPerUnit >= 0 ? 'text-green' : 'text-red'}">${formatINR(metrics.profitPerUnit)}</strong>
        </div>
        <div class="summary-line">
          <span>Profit margin %</span>
          <strong id="var-preview-margin" class="tabular">${formatPercent(metrics.marginPercent)}</strong>
        </div>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button>
        <button type="submit" class="btn btn-primary">${variant ? 'Save Variant' : 'Add Variant'}</button>
      </div>
    </form>
  `;
}

export function buildPlatformFormHTML(platform = null) {
  return `
    <form id="platform-form" class="form-stack" novalidate>
      <div id="modal-form-error" class="alert-banner alert-error hidden"></div>
      <div class="field-group">
        <label for="platform-name-input">Platform Name *</label>
        <input id="platform-name-input" type="text" placeholder="e.g., Website, Instagram DM, Local WhatsApp, Meesho" value="${escapeHTML(platform?.name || '')}" required />
      </div>

      <label class="checkbox-row" for="platform-bank-settled-input">
        <input id="platform-bank-settled-input" type="checkbox" ${platform?.is_bank_settled ? 'checked' : ''} />
        <span class="checkbox-text">
          <strong>Bank-settled payout platform (e.g., Meesho)</strong>
          <span>Shows a "Bank settled amount" field on orders and calculates Profit = Settled amount − Total making cost.</span>
        </span>
      </label>

      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button>
        <button type="submit" class="btn btn-primary">${platform ? 'Save Platform' : 'Add Platform'}</button>
      </div>
    </form>
  `;
}

export function buildExportModalHTML(uiState) {
  const activeLabel = getDateRangeLabel(
    uiState.dashboardPreset,
    uiState.dashboardCustomFrom,
    uiState.dashboardCustomTo
  );

  return `
    <div class="form-stack">
      <div class="field-group">
        <label>Which date range do you want to export?</label>
        <label class="checkbox-row">
          <input type="radio" name="export-scope" value="filtered" checked />
          <span class="checkbox-text">
            <strong>Current Dashboard Filter</strong>
            <span>${escapeHTML(activeLabel)}</span>
          </span>
        </label>
        <label class="checkbox-row">
          <input type="radio" name="export-scope" value="all" />
          <span class="checkbox-text">
            <strong>All Data (All time)</strong>
            <span>Every non-archived order plus full product catalog</span>
          </span>
        </label>
      </div>

      <div class="card card-gold">
        <h3 class="card-title" style="font-size:1.05rem;">Excel Workbook (.xlsx)</h3>
        <p class="field-helper" style="margin:6px 0 12px;">
          Includes 5 separate sheets: Orders, Order Items, Products and Variants, Weekly Profit Summary, and Platform Summary.
        </p>
        <button type="button" id="btn-download-xlsx" class="btn btn-primary btn-block">Download Excel (.xlsx)</button>
      </div>

      <div class="card">
        <h3 class="card-title" style="font-size:1.05rem;">CSV Export</h3>
        <p class="field-helper" style="margin:6px 0 10px;">Choose a table to download as a single CSV file:</p>
        <div class="form-grid-2">
          <select id="csv-sheet-select" aria-label="Select table for CSV export">
            <option value="Orders">Orders</option>
            <option value="Order Items">Order Items</option>
            <option value="Products and Variants">Products and Variants</option>
            <option value="Weekly Profit Summary">Weekly Profit Summary</option>
            <option value="Platform Summary">Platform Summary</option>
          </select>
          <button type="button" id="btn-download-csv" class="btn btn-secondary">Download CSV</button>
        </div>
      </div>
    </div>
  `;
}

export function buildOrderModalHTML(state, existingOrder = null, existingItems = []) {
  const activePlatforms = (state.platforms || []).filter((p) => !p.is_archived);
  const activeCategories = (state.categories || []).filter((c) => !c.is_archived);
  const activeCatIds = new Set(activeCategories.map((c) => c.id));
  const activeProducts = (state.products || []).filter((p) => !p.is_archived && activeCatIds.has(p.category_id));
  const activeProdIds = new Set(activeProducts.map((p) => p.id));
  const activeVariants = (state.variants || []).filter((v) => !v.is_archived && activeProdIds.has(v.product_id));

  // If creating a new order and prerequisites are missing, guide the owner gently
  if (!existingOrder && (activePlatforms.length === 0 || activeVariants.length === 0)) {
    return `
      <div class="empty-state">
        <h3>Quick setup needed first</h3>
        <p>
          ${activePlatforms.length === 0 ? 'Add at least one sales platform (in Settings). ' : ''}
          ${activeVariants.length === 0 ? 'Add at least one category, product, and variant (in Products).' : ''}
        </p>
        <div class="header-actions" style="justify-content:center;">
          ${activePlatforms.length === 0
            ? '<button type="button" class="btn btn-primary" data-action="goto-settings-from-modal">Add Platforms</button>'
            : ''}
          ${activeVariants.length === 0
            ? '<button type="button" class="btn btn-primary" data-action="goto-products-from-modal">Add Products</button>'
            : ''}
        </div>
      </div>
    `;
  }

  const platformOptions = [...activePlatforms];
  if (existingOrder && !platformOptions.some((p) => p.id === existingOrder.platform_id)) {
    const archivedPl = (state.platforms || []).find((p) => p.id === existingOrder.platform_id);
    if (archivedPl) platformOptions.push(archivedPl);
  }

  const selectedPlatformId = existingOrder?.platform_id || platformOptions[0]?.id || '';
  const selectedPlatform = platformOptions.find((p) => p.id === selectedPlatformId);
  const isBankSettled = existingOrder ? Boolean(existingOrder.is_bank_settled) : Boolean(selectedPlatform?.is_bank_settled);

  return `
    <form id="order-form" class="form-stack" novalidate>
      <div id="modal-form-error" class="alert-banner alert-error hidden"></div>

      <div class="form-grid-2">
        <div class="field-group">
          <label for="order-date-input">Order Date *</label>
          <input id="order-date-input" type="date" value="${escapeHTML(existingOrder?.order_date || getTodayISO())}" required />
        </div>

        <div class="field-group">
          <label for="order-platform-select">Platform *</label>
          <select id="order-platform-select" required>
            ${platformOptions.map((pl) => `
              <option value="${pl.id}" data-bank-settled="${(existingOrder && pl.id === existingOrder.platform_id ? existingOrder.is_bank_settled : pl.is_bank_settled) ? '1' : '0'}" ${pl.id === selectedPlatformId ? 'selected' : ''}>
                ${escapeHTML(pl.name)}${pl.is_archived ? ' (Archived)' : ''}
              </option>
            `).join('')}
          </select>
        </div>
      </div>

      <div id="meesho-settled-box" class="meesho-panel ${isBankSettled ? '' : 'hidden'}">
        <div class="field-group">
          <label for="order-settled-input">
            <span>Bank Settled Amount (₹) *</span>
            <span class="field-hint">Actual payout credited</span>
          </label>
          <input id="order-settled-input" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0" value="${existingOrder && existingOrder.bank_settled_amount !== null ? existingOrder.bank_settled_amount : ''}" />
          <p class="field-helper">Meesho profit = Bank settled amount − Total making cost</p>
        </div>
      </div>

      <div class="field-group">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <label style="margin:0;">Order Items *</label>
          <button type="button" id="add-order-item-btn" class="btn btn-gold-outline btn-sm">+ Add Item</button>
        </div>
        <div id="order-items-container" class="form-stack" style="gap:10px;margin-top:8px;"></div>
      </div>

      <div class="form-grid-2">
        <div class="field-group">
          <label for="order-extra-input">Extra Charges (₹) <span class="field-hint">Optional</span></label>
          <input id="order-extra-input" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0" value="${existingOrder ? existingOrder.extra_charges : 0}" />
          <p class="field-helper">Delivery charges paid by customer (NOT included in profit).</p>
        </div>

        <div class="field-group">
          <label for="order-note-input">Customer Name / Note <span class="field-hint">Optional</span></label>
          <input id="order-note-input" type="text" placeholder="e.g., Priya, repeat order" value="${escapeHTML(existingOrder?.customer_note || '')}" />
        </div>
      </div>

      <div id="order-live-summary" class="order-live-summary"></div>

      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Cancel</button>
        <button type="submit" class="btn btn-primary">${existingOrder ? 'Save Changes' : 'Save Order'}</button>
      </div>
    </form>
  `;
}

/**
 * Helper to build a single Order Item card element inside the Order Modal.
 */
export function renderOrderItemRowHTML(index, state, itemState, isBankSettled, canRemove) {
  const categoriesById = new Map((state.categories || []).map((c) => [c.id, c]));
  const productsById = new Map((state.products || []).map((p) => [p.id, p]));
  const variantsById = new Map((state.variants || []).map((v) => [v.id, v]));

  const activeCategories = (state.categories || []).filter((c) => !c.is_archived);
  const categoryOptions = [...activeCategories];
  if (itemState.category_id && !categoryOptions.some((c) => c.id === itemState.category_id)) {
    const archCat = categoriesById.get(itemState.category_id);
    if (archCat) categoryOptions.push(archCat);
  }

  const selectedCatId = itemState.category_id || '';
  const activeProductsInCat = (state.products || []).filter(
    (p) => !p.is_archived && p.category_id === selectedCatId
  );
  const productOptions = [...activeProductsInCat];
  if (itemState.product_id && !productOptions.some((p) => p.id === itemState.product_id)) {
    const archProd = productsById.get(itemState.product_id);
    if (archProd && archProd.category_id === selectedCatId) productOptions.push(archProd);
  }

  const selectedProdId = itemState.product_id || '';
  const activeVariantsInProd = (state.variants || []).filter(
    (v) => !v.is_archived && v.product_id === selectedProdId
  );
  const variantOptions = [...activeVariantsInProd];
  if (itemState.variant_id && !variantOptions.some((v) => v.id === itemState.variant_id)) {
    const archVar = variantsById.get(itemState.variant_id);
    if (archVar && archVar.product_id === selectedProdId) variantOptions.push(archVar);
  }

  return `
    <div class="order-item-card" data-item-idx="${index}">
      <div class="order-item-card-header">
        <span>Item #${index + 1}</span>
        ${canRemove
          ? `<button type="button" class="btn-text-danger" data-item-action="remove" data-idx="${index}">Remove</button>`
          : ''}
      </div>

      <div class="form-grid-2">
        <div class="field-group">
          <label>Category *</label>
          <select data-item-field="category_id" data-idx="${index}" required>
            <option value="">Select category...</option>
            ${categoryOptions.map((c) => `
              <option value="${c.id}" ${c.id === selectedCatId ? 'selected' : ''}>
                ${escapeHTML(c.name)}${c.is_archived ? ' (Archived)' : ''}
              </option>
            `).join('')}
          </select>
        </div>

        <div class="field-group">
          <label>Product *</label>
          <select data-item-field="product_id" data-idx="${index}" ${!selectedCatId ? 'disabled' : ''} required>
            <option value="">${selectedCatId ? 'Select product...' : 'Pick category first'}</option>
            ${productOptions.map((p) => `
              <option value="${p.id}" ${p.id === selectedProdId ? 'selected' : ''}>
                ${escapeHTML(p.name)}${p.is_archived ? ' (Archived)' : ''}
              </option>
            `).join('')}
          </select>
        </div>
      </div>

      <div class="field-group">
        <label>Variant *</label>
        <select data-item-field="variant_id" data-idx="${index}" ${!selectedProdId ? 'disabled' : ''} required>
          <option value="">${selectedProdId ? 'Select variant...' : 'Pick product first'}</option>
          ${variantOptions.map((v) => `
            <option value="${v.id}" ${v.id === itemState.variant_id ? 'selected' : ''}>
              ${escapeHTML(v.label)} (${formatINR(v.selling_price)})${v.is_archived ? ' [Archived]' : ''}
            </option>
          `).join('')}
        </select>
      </div>

      <div class="form-grid-2">
        <div class="field-group">
          <label>Quantity *</label>
          <div class="qty-stepper">
            <button type="button" class="qty-btn" data-item-action="dec-qty" data-idx="${index}" aria-label="Decrease quantity">−</button>
            <input type="number" min="1" step="1" inputmode="numeric" data-item-field="quantity" data-idx="${index}" value="${itemState.quantity}" required />
            <button type="button" class="qty-btn" data-item-action="inc-qty" data-idx="${index}" aria-label="Increase quantity">+</button>
          </div>
        </div>

        <div class="field-group">
          <label>${isBankSettled ? 'Listed Price / unit (₹)' : 'Selling Price / unit (₹) *'}</label>
          <input type="number" min="0" step="0.01" inputmode="decimal" data-item-field="selling_price" data-idx="${index}" value="${itemState.selling_price === '' ? '' : itemState.selling_price}" required />
        </div>
      </div>

      <div class="summary-line" style="font-size:0.8rem;">
        <span>Snapshot making cost: <strong class="tabular">${formatINR(itemState.making_cost || 0)}</strong> / unit (incl. packing)</span>
        <span>Line cost: <strong class="tabular" data-line-cost>${formatINR((Number(itemState.making_cost) || 0) * (Number(itemState.quantity) || 0))}</strong></span>
      </div>
    </div>
  `;
}
