/**
 * Maa Chef Amma — Application Controller
 * Handles Supabase Auth session lifecycle, one-time data loading, navigation,
 * forms, validation, archive/restore confirmations, charts, and exports.
 */

import { computeDashboardAnalytics, computeVariantMetrics } from './analytics.js';
import { destroyCharts, renderPlatformDonutChart, renderWeeklyProfitChart } from './charts.js';
import * as db from './db.js';
import { downloadCSVReport, downloadExcelReport } from './export.js';
import { formatSupabaseError, getSupabaseClient, isSupabaseConfigured } from './supabase-client.js';
import {
  buildCategoryFormHTML,
  buildExportModalHTML,
  buildOrderModalHTML,
  buildPlatformFormHTML,
  buildProductFormHTML,
  buildVariantFormHTML,
  closeModal,
  confirmAction,
  openModal,
  renderDashboardPage,
  renderLoadingSkeleton,
  renderOrderItemRowHTML,
  renderOrdersPage,
  renderProductsPage,
  renderSettingsPage,
  showToast
} from './ui.js';
import {
  escapeHTML,
  formatINR,
  formatPercent,
  getDateRangeForPreset,
  getTodayISO,
  roundCurrency,
  validateMoney,
  validateQuantity,
  validateRequiredText
} from './utils.js';

const appState = {
  user: null,
  loaded: false,
  categories: [],
  products: [],
  variants: [],
  platforms: [],
  orders: [],
  orderItems: []
};

const uiState = {
  page: 'dashboard',
  dashboardPreset: 'last_30_days',
  dashboardCustomFrom: '',
  dashboardCustomTo: getTodayISO(),
  ordersPreset: 'all_time',
  ordersSearch: '',
  ordersPlatformFilter: 'all',
  selectedCategoryId: 'all',
  expandedProductIds: new Set(),
  archiveTab: 'orders'
};

/* ============================================================================
 * STATE HELPERS
 * ============================================================================ */

function upsertById(list, record) {
  const idx = list.findIndex((item) => item.id === record.id);
  if (idx >= 0) {
    list[idx] = record;
  } else {
    list.push(record);
  }
}

function getAnalyticsForDashboard() {
  const range = getDateRangeForPreset(
    uiState.dashboardPreset,
    uiState.dashboardCustomFrom,
    uiState.dashboardCustomTo
  );
  return computeDashboardAnalytics(appState, range);
}

function getAnalyticsForOrders() {
  const range = getDateRangeForPreset(uiState.ordersPreset);
  return computeDashboardAnalytics(appState, range);
}

/* ============================================================================
 * NAVIGATION & RENDERING
 * ============================================================================ */

function setActiveNav(page) {
  uiState.page = page;

  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === page);
  });

  const subtitleEl = document.getElementById('mobile-page-subtitle');
  if (subtitleEl) {
    const titles = {
      dashboard: 'Dashboard',
      orders: 'Orders',
      products: 'Products & Pricing',
      settings: 'Settings'
    };
    subtitleEl.textContent = titles[page] || 'Dashboard';
  }
}

function renderCurrentPage({ preserveFocusId = null, selectionRange = null } = {}) {
  const container = document.getElementById('page-content');
  if (!container) return;

  if (!appState.loaded) {
    destroyCharts();
    container.innerHTML = renderLoadingSkeleton();
    return;
  }

  if (uiState.page !== 'dashboard') {
    destroyCharts();
  }

  if (uiState.page === 'dashboard') {
    const analytics = getAnalyticsForDashboard();
    container.innerHTML = renderDashboardPage(appState, uiState, analytics);
    bindDashboardFilterInputs();

    if (analytics.summary.totalOrders > 0) {
      requestAnimationFrame(() => {
        const weeklyCanvas = document.getElementById('weekly-profit-chart');
        const platformCanvas = document.getElementById('platform-donut-chart');
        renderWeeklyProfitChart(weeklyCanvas, analytics.weeklySummary);
        renderPlatformDonutChart(platformCanvas, analytics.platformSummary);
      });
    }
  } else if (uiState.page === 'orders') {
    const analytics = getAnalyticsForOrders();
    container.innerHTML = renderOrdersPage(appState, uiState, analytics);
    bindOrdersFilterInputs();
  } else if (uiState.page === 'products') {
    container.innerHTML = renderProductsPage(appState, uiState);
  } else if (uiState.page === 'settings') {
    container.innerHTML = renderSettingsPage(appState, uiState, appState.user);
  }

  if (preserveFocusId) {
    const el = document.getElementById(preserveFocusId);
    if (el) {
      el.focus();
      if (selectionRange && typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(selectionRange[0], selectionRange[1]);
      }
    }
  }
}

function bindDashboardFilterInputs() {
  const fromEl = document.getElementById('dash-custom-from');
  const toEl = document.getElementById('dash-custom-to');

  if (fromEl) {
    fromEl.addEventListener('change', () => {
      uiState.dashboardCustomFrom = fromEl.value;
      if (uiState.dashboardCustomFrom && uiState.dashboardCustomTo && uiState.dashboardCustomFrom > uiState.dashboardCustomTo) {
        showToast('"From" date cannot be after "To" date.', 'error');
        return;
      }
      renderCurrentPage();
    });
  }

  if (toEl) {
    toEl.addEventListener('change', () => {
      uiState.dashboardCustomTo = toEl.value;
      if (uiState.dashboardCustomFrom && uiState.dashboardCustomTo && uiState.dashboardCustomFrom > uiState.dashboardCustomTo) {
        showToast('"To" date cannot be before "From" date.', 'error');
        return;
      }
      renderCurrentPage();
    });
  }
}

function bindOrdersFilterInputs() {
  const searchEl = document.getElementById('orders-search-input');
  const platformEl = document.getElementById('orders-platform-select');

  if (searchEl) {
    searchEl.addEventListener('input', (e) => {
      const start = e.target.selectionStart;
      const end = e.target.selectionEnd;
      uiState.ordersSearch = e.target.value;
      renderCurrentPage({
        preserveFocusId: 'orders-search-input',
        selectionRange: [start, end]
      });
    });
  }

  if (platformEl) {
    platformEl.addEventListener('change', (e) => {
      uiState.ordersPlatformFilter = e.target.value;
      renderCurrentPage();
    });
  }
}

/* ============================================================================
 * AUTHENTICATION & DATA BOOTSTRAP
 * ============================================================================ */

function showAuthScreen(message = '') {
  const authScreen = document.getElementById('auth-screen');
  const appShell = document.getElementById('app-shell');
  const errEl = document.getElementById('auth-error');

  appShell.classList.add('hidden');
  authScreen.classList.remove('hidden');
  destroyCharts();

  if (message) {
    errEl.textContent = message;
    errEl.classList.remove('hidden');
  } else {
    errEl.classList.add('hidden');
  }
}

async function enterApp(user) {
  appState.user = user;
  appState.loaded = false;

  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');

  const emailEl = document.getElementById('sidebar-user-email');
  if (emailEl) emailEl.textContent = user.email || 'Owner';

  renderCurrentPage();

  try {
    const data = await db.loadAllData();
    appState.categories = data.categories;
    appState.products = data.products;
    appState.variants = data.variants;
    appState.platforms = data.platforms;
    appState.orders = data.orders;
    appState.orderItems = data.orderItems;
    appState.loaded = true;
    renderCurrentPage();
  } catch (err) {
    appState.loaded = true;
    const container = document.getElementById('page-content');
    if (container) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>Could not load your business data</h3>
          <p>${escapeHTML(formatSupabaseError(err))}</p>
          <button type="button" class="btn btn-primary" data-action="refresh-data">Try Again</button>
        </div>
      `;
    }
    showToast(formatSupabaseError(err), 'error');
  }
}

async function refreshAllData() {
  if (!appState.user) return;
  try {
    const data = await db.loadAllData();
    appState.categories = data.categories;
    appState.products = data.products;
    appState.variants = data.variants;
    appState.platforms = data.platforms;
    appState.orders = data.orders;
    appState.orderItems = data.orderItems;
    appState.loaded = true;
    renderCurrentPage();
    showToast('Data refreshed');
  } catch (err) {
    showToast(formatSupabaseError(err), 'error');
  }
}

function initAuth() {
  const loginForm = document.getElementById('login-form');
  const emailInput = document.getElementById('login-email');
  const passInput = document.getElementById('login-password');
  const togglePassBtn = document.getElementById('toggle-password-btn');
  const submitBtn = document.getElementById('login-submit-btn');
  const configWarn = document.getElementById('config-warning');

  togglePassBtn?.addEventListener('click', () => {
    const isPass = passInput.type === 'password';
    passInput.type = isPass ? 'text' : 'password';
    togglePassBtn.textContent = isPass ? 'Hide' : 'Show';
  });

  if (!isSupabaseConfigured()) {
    configWarn.classList.remove('hidden');
    submitBtn.disabled = true;
    showAuthScreen();
    return;
  }

  const client = getSupabaseClient();

  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('auth-error');
    errEl.classList.add('hidden');

    const emailCheck = validateRequiredText(emailInput.value, 'Email');
    if (!emailCheck.ok) {
      errEl.textContent = emailCheck.error;
      errEl.classList.remove('hidden');
      return;
    }
    if (!passInput.value) {
      errEl.textContent = 'Password is required.';
      errEl.classList.remove('hidden');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';

    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: emailCheck.value,
        password: passInput.value
      });
      if (error) throw error;
      if (data?.user) {
        await enterApp(data.user);
      }
    } catch (err) {
      errEl.textContent = formatSupabaseError(err);
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In to Dashboard';
    }
  });

  // Check existing persisted session so owner stays logged in across reloads
  client.auth.getSession().then(({ data, error }) => {
    if (error || !data?.session?.user) {
      showAuthScreen();
      return;
    }
    enterApp(data.session.user);
  });

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      appState.user = null;
      appState.loaded = false;
      showAuthScreen();
    } else if (event === 'TOKEN_REFRESHED' && session?.user) {
      appState.user = session.user;
    }
  });
}

/* ============================================================================
 * MODAL WORKFLOWS: CATEGORIES, PRODUCTS, VARIANTS, PLATFORMS
 * ============================================================================ */

function showModalError(msg) {
  const errEl = document.getElementById('modal-form-error');
  if (!errEl) return;
  if (!msg) {
    errEl.classList.add('hidden');
    errEl.textContent = '';
  } else {
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
  }
}

function openCategoryModal(category = null) {
  openModal(category ? 'Rename Category' : 'Add Category', buildCategoryFormHTML(category));
  const form = document.getElementById('category-form');
  const input = document.getElementById('cat-name-input');
  input?.focus();

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const check = validateRequiredText(input.value, 'Category name');
    if (!check.ok) {
      showModalError(check.error);
      return;
    }

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const saved = category
        ? await db.renameCategory(category.id, check.value)
        : await db.createCategory(check.value);
      upsertById(appState.categories, saved);
      if (!category) uiState.selectedCategoryId = saved.id;
      closeModal();
      renderCurrentPage();
      showToast(category ? 'Category renamed' : 'Category added');
    } catch (err) {
      showModalError(formatSupabaseError(err));
      btn.disabled = false;
    }
  });
}

function openProductModal(product = null) {
  const activeCats = appState.categories.filter((c) => !c.is_archived);
  if (!product && activeCats.length === 0) {
    showToast('Add a category first before creating a product.', 'error');
    openCategoryModal();
    return;
  }

  const defaultCatId = uiState.selectedCategoryId !== 'all' ? uiState.selectedCategoryId : '';
  openModal(product ? 'Edit Product' : 'Add Product', buildProductFormHTML(appState, product, defaultCatId));
  const form = document.getElementById('product-form');
  document.getElementById('prod-name-input')?.focus();

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const catId = document.getElementById('prod-category-select').value;
    const nameCheck = validateRequiredText(document.getElementById('prod-name-input').value, 'Product name');
    const description = document.getElementById('prod-desc-input').value;
    const notes = document.getElementById('prod-notes-input').value;

    if (!catId) {
      showModalError('Please choose a category.');
      return;
    }
    if (!nameCheck.ok) {
      showModalError(nameCheck.error);
      return;
    }

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const saved = product
        ? await db.updateProduct(product.id, { category_id: catId, name: nameCheck.value, description, notes })
        : await db.createProduct({ category_id: catId, name: nameCheck.value, description, notes });
      upsertById(appState.products, saved);
      uiState.expandedProductIds.add(saved.id);
      closeModal();
      renderCurrentPage();
      showToast(product ? 'Product updated' : 'Product added');
    } catch (err) {
      showModalError(formatSupabaseError(err));
      btn.disabled = false;
    }
  });
}

function openVariantModal(product, variant = null) {
  openModal(variant ? 'Edit Variant' : 'Add Variant', buildVariantFormHTML(product, variant));
  const form = document.getElementById('variant-form');
  const labelEl = document.getElementById('var-label-input');
  const costEl = document.getElementById('var-cost-input');
  const mrpEl = document.getElementById('var-mrp-input');
  const sellingEl = document.getElementById('var-selling-input');
  const meeshoEl = document.getElementById('var-meesho-input');
  const previewProfitEl = document.getElementById('var-preview-profit');
  const previewMarginEl = document.getElementById('var-preview-margin');

  const updatePreview = () => {
    const m = computeVariantMetrics({
      making_cost: Number(costEl.value || 0),
      mrp: Number(mrpEl.value || 0),
      selling_price: Number(sellingEl.value || 0),
      meesho_price: meeshoEl.value === '' ? null : Number(meeshoEl.value)
    });
    previewProfitEl.textContent = formatINR(m.profitPerUnit);
    previewProfitEl.className = `tabular ${m.profitPerUnit >= 0 ? 'text-green' : 'text-red'}`;
    previewMarginEl.textContent = formatPercent(m.marginPercent);
  };

  [costEl, mrpEl, sellingEl, meeshoEl].forEach((el) => el?.addEventListener('input', updatePreview));
  labelEl?.focus();

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const labelCheck = validateRequiredText(labelEl.value, 'Variant label');
    const costCheck = validateMoney(costEl.value, 'Making cost');
    const mrpCheck = validateMoney(mrpEl.value, 'MRP');
    const sellingCheck = validateMoney(sellingEl.value, 'Selling price');
    const meeshoCheck = validateMoney(meeshoEl.value, 'Meesho price', { required: false });

    const firstError = [labelCheck, costCheck, mrpCheck, sellingCheck, meeshoCheck].find((c) => !c.ok);
    if (firstError) {
      showModalError(firstError.error);
      return;
    }

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const payload = {
        product_id: product.id,
        label: labelCheck.value,
        making_cost: costCheck.value,
        mrp: mrpCheck.value,
        selling_price: sellingCheck.value,
        meesho_price: meeshoCheck.value
      };
      const saved = variant
        ? await db.updateVariant(variant.id, payload)
        : await db.createVariant(payload);
      upsertById(appState.variants, saved);
      uiState.expandedProductIds.add(product.id);
      closeModal();
      renderCurrentPage();
      showToast(variant ? 'Variant updated' : 'Variant added');
    } catch (err) {
      showModalError(formatSupabaseError(err));
      btn.disabled = false;
    }
  });
}

function openPlatformModal(platform = null) {
  openModal(platform ? 'Edit Platform' : 'Add Sales Platform', buildPlatformFormHTML(platform));
  const form = document.getElementById('platform-form');
  const nameEl = document.getElementById('platform-name-input');
  const settledEl = document.getElementById('platform-bank-settled-input');
  let userToggledSettled = Boolean(platform);

  settledEl?.addEventListener('change', () => {
    userToggledSettled = true;
  });

  // Smart UX: auto-check Bank-settled mode when typing "Meesho" on new platform
  nameEl?.addEventListener('input', () => {
    if (!userToggledSettled && /meesho/i.test(nameEl.value)) {
      settledEl.checked = true;
    }
  });

  nameEl?.focus();

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nameCheck = validateRequiredText(nameEl.value, 'Platform name');
    if (!nameCheck.ok) {
      showModalError(nameCheck.error);
      return;
    }

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const payload = {
        name: nameCheck.value,
        is_bank_settled: settledEl.checked
      };
      const saved = platform
        ? await db.updatePlatform(platform.id, payload)
        : await db.createPlatform(payload);
      upsertById(appState.platforms, saved);
      closeModal();
      renderCurrentPage();
      showToast(platform ? 'Platform updated' : 'Platform added');
    } catch (err) {
      showModalError(formatSupabaseError(err));
      btn.disabled = false;
    }
  });
}

/* ============================================================================
 * ORDER MODAL WORKFLOW (ADD & EDIT WITH SNAPSHOTS + MEESHO HANDLING)
 * ============================================================================ */

function openOrderModal(existingOrder = null) {
  const existingItems = existingOrder
    ? appState.orderItems.filter((it) => it.order_id === existingOrder.id && !it.is_archived)
    : [];

  openModal(existingOrder ? 'Edit Order' : 'Add New Order', buildOrderModalHTML(appState, existingOrder, existingItems));

  const form = document.getElementById('order-form');
  if (!form) return; // Prerequisites empty-state guide rendered instead

  const platformSelect = document.getElementById('order-platform-select');
  const settledBox = document.getElementById('meesho-settled-box');
  const settledInput = document.getElementById('order-settled-input');
  const extraInput = document.getElementById('order-extra-input');
  const itemsContainer = document.getElementById('order-items-container');
  const addItemBtn = document.getElementById('add-order-item-btn');
  const liveSummaryEl = document.getElementById('order-live-summary');

  const variantsById = new Map(appState.variants.map((v) => [v.id, v]));
  const categoriesById = new Map(appState.categories.map((c) => [c.id, c]));
  const productsById = new Map(appState.products.map((p) => [p.id, p]));

  const draftItems = existingItems.length > 0
    ? existingItems.map((it) => ({
        id: it.id,
        category_id: it.category_id,
        product_id: it.product_id,
        variant_id: it.variant_id,
        making_cost: Number(it.making_cost_snapshot),
        selling_price: Number(it.selling_price_snapshot),
        priceManuallyEdited: true,
        quantity: Number(it.quantity)
      }))
    : [{
        id: null,
        category_id: '',
        product_id: '',
        variant_id: '',
        making_cost: 0,
        selling_price: '',
        priceManuallyEdited: false,
        quantity: 1
      }];

  const getCurrentBankSettledFlag = () => {
    const opt = platformSelect.options[platformSelect.selectedIndex];
    return opt?.dataset?.bankSettled === '1';
  };

  const updateLiveSummary = () => {
    const isBankSettled = getCurrentBankSettledFlag();
    let totalMakingCost = 0;
    let listedItemsTotal = 0;

    for (const item of draftItems) {
      const qty = Math.max(0, Number(item.quantity) || 0);
      const cost = Math.max(0, Number(item.making_cost) || 0);
      const price = Math.max(0, Number(item.selling_price) || 0);
      totalMakingCost += cost * qty;
      listedItemsTotal += price * qty;
    }

    totalMakingCost = roundCurrency(totalMakingCost);
    listedItemsTotal = roundCurrency(listedItemsTotal);

    const settledVal = roundCurrency(Number(settledInput.value) || 0);
    const revenue = isBankSettled ? settledVal : listedItemsTotal;
    const profit = roundCurrency(revenue - totalMakingCost);
    const extraCharges = roundCurrency(Number(extraInput.value) || 0);
    const profitClass = profit > 0 ? 'text-green' : profit < 0 ? 'text-red' : '';

    liveSummaryEl.innerHTML = `
      <div class="summary-line">
        <span>${isBankSettled ? 'Bank Settled Amount' : 'Items Revenue'}</span>
        <strong class="tabular">${formatINR(revenue)}</strong>
      </div>
      <div class="summary-line">
        <span>Total Making Cost (incl. packing)</span>
        <strong class="tabular">${formatINR(totalMakingCost)}</strong>
      </div>
      <div class="summary-line total">
        <span>Order Profit</span>
        <strong class="tabular ${profitClass}">${formatINR(profit)}</strong>
      </div>
      <div class="summary-line" style="font-size:0.8rem;">
        <span>Extra charges (not included in profit)</span>
        <strong class="tabular">${formatINR(extraCharges)}</strong>
      </div>
    `;
  };

  const renderDraftItems = () => {
    const isBankSettled = getCurrentBankSettledFlag();
    settledBox.classList.toggle('hidden', !isBankSettled);
    itemsContainer.innerHTML = draftItems
      .map((item, idx) => renderOrderItemRowHTML(idx, appState, item, isBankSettled, draftItems.length > 1))
      .join('');
    updateLiveSummary();
  };

  platformSelect.addEventListener('change', () => {
    const isBankSettled = getCurrentBankSettledFlag();
    for (const item of draftItems) {
      if (!item.priceManuallyEdited && item.variant_id) {
        const v = variantsById.get(item.variant_id);
        if (v) {
          item.selling_price = isBankSettled && v.meesho_price !== null && v.meesho_price !== undefined
            ? Number(v.meesho_price)
            : Number(v.selling_price);
        }
      }
    }
    renderDraftItems();
  });

  settledInput?.addEventListener('input', updateLiveSummary);
  extraInput?.addEventListener('input', updateLiveSummary);

  addItemBtn?.addEventListener('click', () => {
    draftItems.push({
      id: null,
      category_id: '',
      product_id: '',
      variant_id: '',
      making_cost: 0,
      selling_price: '',
      priceManuallyEdited: false,
      quantity: 1
    });
    renderDraftItems();
  });

  itemsContainer.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-item-action]');
    if (!btn) return;
    const idx = Number(btn.dataset.idx);
    const action = btn.dataset.itemAction;
    if (Number.isNaN(idx) || !draftItems[idx]) return;

    if (action === 'remove' && draftItems.length > 1) {
      draftItems.splice(idx, 1);
      renderDraftItems();
    } else if (action === 'dec-qty') {
      draftItems[idx].quantity = Math.max(1, Number(draftItems[idx].quantity || 1) - 1);
      renderDraftItems();
    } else if (action === 'inc-qty') {
      draftItems[idx].quantity = Math.max(1, Number(draftItems[idx].quantity || 1) + 1);
      renderDraftItems();
    }
  });

  itemsContainer.addEventListener('change', (e) => {
    const el = e.target.closest('[data-item-field]');
    if (!el) return;
    const idx = Number(el.dataset.idx);
    const field = el.dataset.itemField;
    const item = draftItems[idx];
    if (!item) return;

    if (field === 'category_id') {
      item.category_id = el.value;
      item.product_id = '';
      item.variant_id = '';
      item.making_cost = 0;
      item.selling_price = '';
      item.priceManuallyEdited = false;
      renderDraftItems();
    } else if (field === 'product_id') {
      item.product_id = el.value;
      item.variant_id = '';
      item.making_cost = 0;
      item.selling_price = '';
      item.priceManuallyEdited = false;
      renderDraftItems();
    } else if (field === 'variant_id') {
      item.variant_id = el.value;
      const v = variantsById.get(el.value);
      if (v) {
        const isBankSettled = getCurrentBankSettledFlag();
        item.making_cost = Number(v.making_cost);
        item.selling_price = isBankSettled && v.meesho_price !== null && v.meesho_price !== undefined
          ? Number(v.meesho_price)
          : Number(v.selling_price);
        item.priceManuallyEdited = false;
      } else {
        item.making_cost = 0;
        item.selling_price = '';
      }
      renderDraftItems();
    }
  });

  itemsContainer.addEventListener('input', (e) => {
    const el = e.target.closest('[data-item-field]');
    if (!el) return;
    const idx = Number(el.dataset.idx);
    const field = el.dataset.itemField;
    const item = draftItems[idx];
    if (!item) return;

    if (field === 'selling_price') {
      item.selling_price = el.value;
      item.priceManuallyEdited = true;
      updateLiveSummary();
    } else if (field === 'quantity') {
      item.quantity = el.value;
      const card = el.closest('.order-item-card');
      const lineCostText = card?.querySelector('[data-line-cost]');
      if (lineCostText) {
        const qtyNum = Math.max(0, Number(el.value) || 0);
        lineCostText.textContent = formatINR((Number(item.making_cost) || 0) * qtyNum);
      }
      updateLiveSummary();
    }
  });

  renderDraftItems();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showModalError('');

    const orderDate = document.getElementById('order-date-input').value;
    const platformId = platformSelect.value;
    const isBankSettled = getCurrentBankSettledFlag();
    const customerNote = document.getElementById('order-note-input').value;

    if (!orderDate) {
      showModalError('Order date is required.');
      return;
    }
    if (!platformId) {
      showModalError('Please select a platform.');
      return;
    }

    let bankSettledAmount = null;
    if (isBankSettled) {
      const settledCheck = validateMoney(settledInput.value, 'Bank settled amount', { required: true });
      if (!settledCheck.ok) {
        showModalError(settledCheck.error);
        return;
      }
      bankSettledAmount = settledCheck.value;
    }

    const extraCheck = validateMoney(
      extraInput.value === '' ? '0' : extraInput.value,
      'Extra charges',
      { required: true }
    );
    if (!extraCheck.ok) {
      showModalError(extraCheck.error);
      return;
    }

    if (draftItems.length === 0) {
      showModalError('Add at least one item to the order.');
      return;
    }

    const preparedItems = [];
    for (let i = 0; i < draftItems.length; i++) {
      const it = draftItems[i];
      const numLabel = `Item #${i + 1}`;
      if (!it.category_id || !it.product_id || !it.variant_id) {
        showModalError(`${numLabel}: Please select category, product, and variant.`);
        return;
      }
      const qtyCheck = validateQuantity(it.quantity, `${numLabel} quantity`);
      if (!qtyCheck.ok) {
        showModalError(qtyCheck.error);
        return;
      }
      const priceCheck = validateMoney(it.selling_price, `${numLabel} selling price`, { required: true });
      if (!priceCheck.ok) {
        showModalError(priceCheck.error);
        return;
      }

      const cat = categoriesById.get(it.category_id);
      const prod = productsById.get(it.product_id);
      const variant = variantsById.get(it.variant_id);

      preparedItems.push({
        id: it.id || null,
        category_id: it.category_id,
        product_id: it.product_id,
        variant_id: it.variant_id,
        category_name_snapshot: cat?.name || '',
        product_name_snapshot: prod?.name || '',
        variant_label_snapshot: variant?.label || '',
        making_cost_snapshot: roundCurrency(it.making_cost),
        selling_price_snapshot: priceCheck.value,
        quantity: qtyCheck.value
      });
    }

    const platform = appState.platforms.find((p) => p.id === platformId);
    const orderPayload = {
      order_date: orderDate,
      platform_id: platformId,
      platform_name_snapshot: platform?.name || existingOrder?.platform_name_snapshot || '',
      is_bank_settled: isBankSettled,
      bank_settled_amount: bankSettledAmount,
      customer_note: customerNote,
      extra_charges: extraCheck.value
    };

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;

    try {
      if (existingOrder) {
        const prevIds = existingItems.map((x) => x.id);
        const res = await db.updateOrder(existingOrder.id, orderPayload, preparedItems, prevIds);
        upsertById(appState.orders, res.order);
        for (const item of res.items) upsertById(appState.orderItems, item);
        for (const arch of res.archivedItems) upsertById(appState.orderItems, arch);
      } else {
        const res = await db.createOrder(orderPayload, preparedItems);
        upsertById(appState.orders, res.order);
        for (const item of res.items) upsertById(appState.orderItems, item);
      }

      closeModal();
      renderCurrentPage();
      showToast(existingOrder ? 'Order updated' : 'Order saved');
    } catch (err) {
      showModalError(formatSupabaseError(err));
      submitBtn.disabled = false;
    }
  });
}

/* ============================================================================
 * EXPORT MODAL WORKFLOW
 * ============================================================================ */

function openExportModal() {
  openModal('Download Business Data', buildExportModalHTML(uiState));

  const getOptions = () => {
    const scope = document.querySelector('input[name="export-scope"]:checked')?.value || 'filtered';
    return {
      scope,
      preset: uiState.dashboardPreset,
      customFrom: uiState.dashboardCustomFrom,
      customTo: uiState.dashboardCustomTo
    };
  };

  document.getElementById('btn-download-xlsx')?.addEventListener('click', () => {
    try {
      const file = downloadExcelReport(appState, getOptions());
      closeModal();
      showToast(`Exported ${file}`);
    } catch (err) {
      showToast(err.message || 'Excel export failed', 'error');
    }
  });

  document.getElementById('btn-download-csv')?.addEventListener('click', () => {
    try {
      const sheet = document.getElementById('csv-sheet-select')?.value || 'Orders';
      const file = downloadCSVReport(appState, getOptions(), sheet);
      closeModal();
      showToast(`Exported ${file}`);
    } catch (err) {
      showToast(err.message || 'CSV export failed', 'error');
    }
  });
}

/* ============================================================================
 * ARCHIVE & RESTORE HANDLERS
 * ============================================================================ */

async function handleArchiveCategory(id) {
  const cat = appState.categories.find((c) => c.id === id);
  if (!cat) return;
  const activeProdCount = appState.products.filter((p) => p.category_id === id && !p.is_archived).length;
  const ok = await confirmAction({
    title: `Archive "${cat.name}"?`,
    message: `This hides the category${activeProdCount ? ` and its ${activeProdCount} active product(s)` : ''} from active lists. Past orders stay untouched, and you can restore it anytime from Settings.`
  });
  if (!ok) return;

  try {
    const updated = await db.setCategoryArchived(id, true);
    upsertById(appState.categories, updated);
    if (uiState.selectedCategoryId === id) uiState.selectedCategoryId = 'all';
    renderCurrentPage();
    showToast('Category archived');
  } catch (err) {
    showToast(formatSupabaseError(err), 'error');
  }
}

async function handleArchiveProduct(id) {
  const prod = appState.products.find((p) => p.id === id);
  if (!prod) return;
  const ok = await confirmAction({
    title: `Archive "${prod.name}"?`,
    message: 'This hides the product and its variants from new orders. Historical orders remain untouched, and you can restore it anytime from Settings.'
  });
  if (!ok) return;

  try {
    const updated = await db.setProductArchived(id, true);
    upsertById(appState.products, updated);
    renderCurrentPage();
    showToast('Product archived');
  } catch (err) {
    showToast(formatSupabaseError(err), 'error');
  }
}

async function handleArchiveVariant(id) {
  const variant = appState.variants.find((v) => v.id === id);
  if (!variant) return;
  const ok = await confirmAction({
    title: `Archive variant "${variant.label}"?`,
    message: 'This hides the variant from new orders while keeping all past order totals and history intact. You can restore it anytime from Settings.'
  });
  if (!ok) return;

  try {
    const updated = await db.setVariantArchived(id, true);
    upsertById(appState.variants, updated);
    renderCurrentPage();
    showToast('Variant archived');
  } catch (err) {
    showToast(formatSupabaseError(err), 'error');
  }
}

async function handleArchivePlatform(id) {
  const pl = appState.platforms.find((p) => p.id === id);
  if (!pl) return;
  const ok = await confirmAction({
    title: `Archive "${pl.name}"?`,
    message: 'Past orders on this platform remain intact in your reports, and you can restore the platform anytime.'
  });
  if (!ok) return;

  try {
    const updated = await db.setPlatformArchived(id, true);
    upsertById(appState.platforms, updated);
    renderCurrentPage();
    showToast('Platform archived');
  } catch (err) {
    showToast(formatSupabaseError(err), 'error');
  }
}

async function handleArchiveOrder(id) {
  const ok = await confirmAction({
    title: 'Archive this order?',
    message: 'Archived orders are excluded from dashboard totals and exports, and can be restored anytime from Settings -> Archived Items.'
  });
  if (!ok) return;

  try {
    const updated = await db.setOrderArchived(id, true);
    upsertById(appState.orders, updated);
    renderCurrentPage();
    showToast('Order archived');
  } catch (err) {
    showToast(formatSupabaseError(err), 'error');
  }
}

async function handleRestoreItem(type, id) {
  try {
    if (type === 'category') {
      const updated = await db.setCategoryArchived(id, false);
      upsertById(appState.categories, updated);
    } else if (type === 'product') {
      const prod = appState.products.find((p) => p.id === id);
      if (prod) {
        const cat = appState.categories.find((c) => c.id === prod.category_id);
        if (cat?.is_archived) {
          upsertById(appState.categories, await db.setCategoryArchived(cat.id, false));
        }
      }
      upsertById(appState.products, await db.setProductArchived(id, false));
    } else if (type === 'variant') {
      const v = appState.variants.find((x) => x.id === id);
      if (v) {
        const prod = appState.products.find((p) => p.id === v.product_id);
        if (prod) {
          const cat = appState.categories.find((c) => c.id === prod.category_id);
          if (cat?.is_archived) {
            upsertById(appState.categories, await db.setCategoryArchived(cat.id, false));
          }
          if (prod.is_archived) {
            upsertById(appState.products, await db.setProductArchived(prod.id, false));
          }
        }
      }
      upsertById(appState.variants, await db.setVariantArchived(id, false));
    } else if (type === 'platform') {
      upsertById(appState.platforms, await db.setPlatformArchived(id, false));
    } else if (type === 'order') {
      const order = appState.orders.find((o) => o.id === id);
      if (order) {
        const pl = appState.platforms.find((p) => p.id === order.platform_id);
        if (pl?.is_archived) {
          upsertById(appState.platforms, await db.setPlatformArchived(pl.id, false));
        }
      }
      upsertById(appState.orders, await db.setOrderArchived(id, false));
    }
    renderCurrentPage();
    showToast('Restored successfully');
  } catch (err) {
    showToast(formatSupabaseError(err), 'error');
  }
}

/* ============================================================================
 * GLOBAL CLICK DELEGATION & KEYBOARD SHORTCUTS
 * ============================================================================ */

function initEventDelegation() {
  document.getElementById('modal-close-btn')?.addEventListener('click', closeModal);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const confirmRoot = document.getElementById('confirm-root');
      if (confirmRoot && !confirmRoot.classList.contains('hidden')) {
        document.getElementById('confirm-cancel-btn')?.click();
        return;
      }
      const modalRoot = document.getElementById('modal-root');
      if (modalRoot && !modalRoot.classList.contains('hidden')) {
        closeModal();
      }
    }
  });

  document.addEventListener('click', async (e) => {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      setActiveNav(navBtn.dataset.nav);
      renderCurrentPage();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    const id = actionEl.dataset.id;

    switch (action) {
      case 'close-modal':
        closeModal();
        break;
      case 'refresh-data':
        await refreshAllData();
        break;
      case 'logout': {
        try {
          const client = getSupabaseClient();
          await client.auth.signOut();
          showToast('Signed out');
        } catch (err) {
          showToast(formatSupabaseError(err), 'error');
        }
        break;
      }
      case 'set-dashboard-preset':
        uiState.dashboardPreset = actionEl.dataset.preset;
        renderCurrentPage();
        break;
      case 'set-orders-preset':
        uiState.ordersPreset = actionEl.dataset.preset;
        renderCurrentPage();
        break;
      case 'select-category-tab':
        uiState.selectedCategoryId = id;
        renderCurrentPage();
        break;
      case 'select-archive-tab':
        uiState.archiveTab = actionEl.dataset.tab;
        renderCurrentPage();
        break;
      case 'toggle-product':
        if (uiState.expandedProductIds.has(id)) {
          uiState.expandedProductIds.delete(id);
        } else {
          uiState.expandedProductIds.add(id);
        }
        renderCurrentPage();
        break;
      case 'open-add-category':
        openCategoryModal();
        break;
      case 'rename-category': {
        const cat = appState.categories.find((c) => c.id === id);
        if (cat) openCategoryModal(cat);
        break;
      }
      case 'archive-category':
        await handleArchiveCategory(id);
        break;
      case 'open-add-product':
        openProductModal();
        break;
      case 'edit-product': {
        const prod = appState.products.find((p) => p.id === id);
        if (prod) openProductModal(prod);
        break;
      }
      case 'archive-product':
        await handleArchiveProduct(id);
        break;
      case 'open-add-variant': {
        const prod = appState.products.find((p) => p.id === actionEl.dataset.productId);
        if (prod) openVariantModal(prod);
        break;
      }
      case 'edit-variant': {
        const variant = appState.variants.find((v) => v.id === id);
        const prod = variant ? appState.products.find((p) => p.id === variant.product_id) : null;
        if (prod && variant) openVariantModal(prod, variant);
        break;
      }
      case 'archive-variant':
        await handleArchiveVariant(id);
        break;
      case 'open-add-platform':
        openPlatformModal();
        break;
      case 'edit-platform': {
        const pl = appState.platforms.find((p) => p.id === id);
        if (pl) openPlatformModal(pl);
        break;
      }
      case 'archive-platform':
        await handleArchivePlatform(id);
        break;
      case 'open-add-order':
        openOrderModal();
        break;
      case 'edit-order': {
        const order = appState.orders.find((o) => o.id === id);
        if (order) openOrderModal(order);
        break;
      }
      case 'archive-order':
        await handleArchiveOrder(id);
        break;
      case 'restore-item':
        await handleRestoreItem(actionEl.dataset.type, id);
        break;
      case 'open-export':
        openExportModal();
        break;
      case 'goto-settings-from-modal':
        closeModal();
        setActiveNav('settings');
        renderCurrentPage();
        break;
      case 'goto-products-from-modal':
        closeModal();
        setActiveNav('products');
        renderCurrentPage();
        break;
      default:
        break;
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initEventDelegation();
  initAuth();
});
