/**
 * Maa Chef Amma — Excel (.xlsx) & CSV Export Engine
 * Builds a 5-sheet Excel workbook via SheetJS (Orders, Order Items,
 * Products and Variants, Weekly Profit Summary, Platform Summary)
 * and clean UTF-8 CSV exports. Respects current date filter or "All data".
 */

import { computeDashboardAnalytics, computeVariantMetrics } from './analytics.js';
import { getDateRangeForPreset, getTodayISO, roundCurrency } from './utils.js';

const INR_NUM_FMT = '"₹"#,##,##0.00';
const PCT_NUM_FMT = '0.0"%"';

/**
 * Build structured rows for all 5 sheets given current app state and selected scope.
 */
export function buildExportData(state, { scope = 'filtered', preset = 'last_30_days', customFrom = '', customTo = '' } = {}) {
  const dateRange = scope === 'all'
    ? { from: null, to: null }
    : getDateRangeForPreset(preset, customFrom, customTo);

  const analytics = computeDashboardAnalytics(state, dateRange);

  const categoriesById = new Map((state.categories || []).map((c) => [c.id, c]));
  const productsById = new Map((state.products || []).map((p) => [p.id, p]));
  const perfByVariantId = new Map(analytics.productPerformance.map((p) => [p.variantId, p]));

  // 1. Orders sheet rows
  const ordersRows = analytics.enrichedOrders.map((order) => ({
    'Order ID': order.id,
    'Order Date': order.order_date,
    'Platform': order.platformName + (order.platformArchived ? ' (Archived)' : ''),
    'Order Type': order.is_bank_settled ? 'Bank Settled (Meesho)' : 'Standard',
    'Customer / Note': order.customer_note || '',
    'Items Count': order.metrics.itemsCount,
    'Total Units': order.metrics.totalUnits,
    'Listed Items Value (INR)': order.metrics.listedValue,
    'Bank Settled Amount (INR)': order.is_bank_settled ? roundCurrency(order.bank_settled_amount ?? 0) : '',
    'Revenue (INR)': order.metrics.revenue,
    'Making Cost (INR)': order.metrics.makingCost,
    'Profit (INR)': order.metrics.profit,
    'Margin %': roundCurrency(order.metrics.marginPercent),
    'Extra Charges (INR)': order.metrics.extraCharges
  }));

  if (ordersRows.length > 0) {
    ordersRows.push({
      'Order ID': 'TOTAL',
      'Order Date': '',
      'Platform': `${analytics.summary.totalOrders} orders`,
      'Order Type': '',
      'Customer / Note': '',
      'Items Count': analytics.enrichedOrders.reduce((s, o) => s + o.metrics.itemsCount, 0),
      'Total Units': analytics.summary.totalUnits,
      'Listed Items Value (INR)': roundCurrency(analytics.enrichedOrders.reduce((s, o) => s + o.metrics.listedValue, 0)),
      'Bank Settled Amount (INR)': '',
      'Revenue (INR)': analytics.summary.totalRevenue,
      'Making Cost (INR)': analytics.summary.totalMakingCost,
      'Profit (INR)': analytics.summary.totalProfit,
      'Margin %': roundCurrency(analytics.summary.overallMarginPercent),
      'Extra Charges (INR)': analytics.summary.totalExtraCharges
    });
  }

  // 2. Order Items sheet rows
  const orderItemsRows = [];
  for (const order of analytics.enrichedOrders) {
    for (const fin of order.itemFinancials) {
      const it = fin.item;
      const disp = order.items.find((x) => x.id === it.id)?.display || {
        categoryName: it.category_name_snapshot,
        productName: it.product_name_snapshot,
        variantLabel: it.variant_label_snapshot,
        isArchived: false
      };
      const qty = Number(it.quantity || 0);
      const unitCost = roundCurrency(it.making_cost_snapshot);
      const unitPrice = roundCurrency(it.selling_price_snapshot);
      orderItemsRows.push({
        'Order ID': order.id,
        'Order Date': order.order_date,
        'Platform': order.platformName,
        'Category': disp.categoryName,
        'Product': disp.productName,
        'Variant': disp.variantLabel,
        'Quantity': qty,
        'Making Cost / Unit (INR)': unitCost,
        'Selling Price / Unit (INR)': unitPrice,
        'Total Making Cost (INR)': fin.makingCost,
        'Listed Line Value (INR)': roundCurrency(unitPrice * qty),
        'Allocated Revenue (INR)': fin.revenue,
        'Line Profit (INR)': fin.profit,
        'Catalog Status': disp.isArchived ? 'Archived' : 'Active'
      });
    }
  }

  // 3. Products and Variants sheet rows
  const productsVariantsRows = [];
  const seenVariants = new Set();

  for (const variant of state.variants || []) {
    seenVariants.add(variant.id);
    const product = productsById.get(variant.product_id);
    const category = product ? categoriesById.get(product.category_id) : null;
    const vm = computeVariantMetrics(variant);
    const perf = perfByVariantId.get(variant.id);
    const isArchived = Boolean(variant.is_archived || product?.is_archived || category?.is_archived);

    productsVariantsRows.push({
      'Category': category?.name || 'Uncategorized',
      'Product': product?.name || 'Unknown Product',
      'Description': product?.description || '',
      'Notes': product?.notes || '',
      'Variant': variant.label,
      'Making Cost incl. Packing (INR)': vm.makingCost,
      'MRP (INR)': vm.mrp,
      'Selling Price (INR)': vm.sellingPrice,
      'Meesho Price (INR)': vm.meeshoPrice !== null ? vm.meeshoPrice : '',
      'Profit / Unit (INR)': vm.profitPerUnit,
      'Margin %': roundCurrency(vm.marginPercent),
      'Units Sold (Period)': perf ? perf.unitsSold : 0,
      'Revenue (Period) (INR)': perf ? perf.revenue : 0,
      'Profit (Period) (INR)': perf ? perf.profit : 0,
      'Status': isArchived ? 'Archived' : 'Active'
    });
  }

  // Also include products that have no variants yet so catalog export is complete
  for (const product of state.products || []) {
    const hasVariant = (state.variants || []).some((v) => v.product_id === product.id);
    if (!hasVariant) {
      const category = categoriesById.get(product.category_id);
      const isArchived = Boolean(product.is_archived || category?.is_archived);
      productsVariantsRows.push({
        'Category': category?.name || 'Uncategorized',
        'Product': product.name,
        'Description': product.description || '',
        'Notes': product.notes || '',
        'Variant': '(No variants yet)',
        'Making Cost incl. Packing (INR)': '',
        'MRP (INR)': '',
        'Selling Price (INR)': '',
        'Meesho Price (INR)': '',
        'Profit / Unit (INR)': '',
        'Margin %': '',
        'Units Sold (Period)': 0,
        'Revenue (Period) (INR)': 0,
        'Profit (Period) (INR)': 0,
        'Status': isArchived ? 'Archived' : 'Active'
      });
    }
  }

  // 4. Weekly Profit Summary sheet rows
  const weeklyRows = analytics.weeklySummary.map((wk) => ({
    'Week': wk.label,
    'Week Start': wk.weekStart,
    'Week End': wk.weekEnd,
    'Orders': wk.ordersCount,
    'Total Units': wk.units,
    'Revenue (INR)': wk.revenue,
    'Making Cost (INR)': wk.makingCost,
    'Profit (INR)': wk.profit,
    'Margin %': roundCurrency(wk.marginPercent),
    'Extra Charges (INR)': wk.extraCharges
  }));

  if (weeklyRows.length > 0) {
    weeklyRows.push({
      'Week': 'TOTAL',
      'Week Start': '',
      'Week End': '',
      'Orders': analytics.summary.totalOrders,
      'Total Units': analytics.summary.totalUnits,
      'Revenue (INR)': analytics.summary.totalRevenue,
      'Making Cost (INR)': analytics.summary.totalMakingCost,
      'Profit (INR)': analytics.summary.totalProfit,
      'Margin %': roundCurrency(analytics.summary.overallMarginPercent),
      'Extra Charges (INR)': analytics.summary.totalExtraCharges
    });
  }

  // 5. Platform Summary sheet rows
  const platformRows = analytics.platformSummary.map((pl) => ({
    'Platform': pl.name + (pl.isArchived ? ' (Archived)' : ''),
    'Mode': pl.isBankSettled ? 'Bank Settled (Meesho)' : 'Standard',
    'Orders': pl.ordersCount,
    'Total Units': pl.units,
    'Revenue (INR)': pl.revenue,
    'Making Cost (INR)': pl.makingCost,
    'Profit (INR)': pl.profit,
    'Margin %': roundCurrency(pl.marginPercent),
    'Extra Charges (INR)': pl.extraCharges
  }));

  if (platformRows.length > 0) {
    platformRows.push({
      'Platform': 'TOTAL',
      'Mode': '',
      'Orders': analytics.summary.totalOrders,
      'Total Units': analytics.summary.totalUnits,
      'Revenue (INR)': analytics.summary.totalRevenue,
      'Making Cost (INR)': analytics.summary.totalMakingCost,
      'Profit (INR)': analytics.summary.totalProfit,
      'Margin %': roundCurrency(analytics.summary.overallMarginPercent),
      'Extra Charges (INR)': analytics.summary.totalExtraCharges
    });
  }

  return {
    'Orders': ordersRows,
    'Order Items': orderItemsRows,
    'Products and Variants': productsVariantsRows,
    'Weekly Profit Summary': weeklyRows,
    'Platform Summary': platformRows
  };
}

/**
 * Helper to create a formatted SheetJS worksheet even when rows are empty.
 */
function createFormattedSheet(XLSX, rows, emptyHeaders, currencyCols = [], pctCols = []) {
  const ws = rows.length > 0
    ? XLSX.utils.json_to_sheet(rows)
    : XLSX.utils.aoa_to_sheet([emptyHeaders]);

  const headers = rows.length > 0 ? Object.keys(rows[0]) : emptyHeaders;

  // Set readable column widths
  ws['!cols'] = headers.map((header) => {
    let maxLen = header.length;
    for (const row of rows) {
      const val = row[header];
      const len = val === null || val === undefined ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 4, 12), 42) };
  });

  // Apply number formats for INR and % columns
  if (rows.length > 0 && ws['!ref']) {
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let c = range.s.c; c <= range.e.c; c++) {
      const header = headers[c];
      const isCurrency = currencyCols.includes(header);
      const isPct = pctCols.includes(header);
      if (!isCurrency && !isPct) continue;

      for (let r = range.s.r + 1; r <= range.e.r; r++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = ws[addr];
        if (cell && cell.t === 'n') {
          cell.z = isCurrency ? INR_NUM_FMT : PCT_NUM_FMT;
        }
      }
    }
  }

  return ws;
}

/**
 * Build a SheetJS workbook object with all 5 required sheets.
 */
export function buildExcelWorkbook(XLSX, state, options) {
  const datasets = buildExportData(state, options);
  const wb = XLSX.utils.book_new();

  const ordersWs = createFormattedSheet(
    XLSX,
    datasets['Orders'],
    ['Order ID', 'Order Date', 'Platform', 'Order Type', 'Customer / Note', 'Items Count', 'Total Units', 'Listed Items Value (INR)', 'Bank Settled Amount (INR)', 'Revenue (INR)', 'Making Cost (INR)', 'Profit (INR)', 'Margin %', 'Extra Charges (INR)'],
    ['Listed Items Value (INR)', 'Bank Settled Amount (INR)', 'Revenue (INR)', 'Making Cost (INR)', 'Profit (INR)', 'Extra Charges (INR)'],
    ['Margin %']
  );
  XLSX.utils.book_append_sheet(wb, ordersWs, 'Orders');

  const itemsWs = createFormattedSheet(
    XLSX,
    datasets['Order Items'],
    ['Order ID', 'Order Date', 'Platform', 'Category', 'Product', 'Variant', 'Quantity', 'Making Cost / Unit (INR)', 'Selling Price / Unit (INR)', 'Total Making Cost (INR)', 'Listed Line Value (INR)', 'Allocated Revenue (INR)', 'Line Profit (INR)', 'Catalog Status'],
    ['Making Cost / Unit (INR)', 'Selling Price / Unit (INR)', 'Total Making Cost (INR)', 'Listed Line Value (INR)', 'Allocated Revenue (INR)', 'Line Profit (INR)']
  );
  XLSX.utils.book_append_sheet(wb, itemsWs, 'Order Items');

  const prodWs = createFormattedSheet(
    XLSX,
    datasets['Products and Variants'],
    ['Category', 'Product', 'Description', 'Notes', 'Variant', 'Making Cost incl. Packing (INR)', 'MRP (INR)', 'Selling Price (INR)', 'Meesho Price (INR)', 'Profit / Unit (INR)', 'Margin %', 'Units Sold (Period)', 'Revenue (Period) (INR)', 'Profit (Period) (INR)', 'Status'],
    ['Making Cost incl. Packing (INR)', 'MRP (INR)', 'Selling Price (INR)', 'Meesho Price (INR)', 'Profit / Unit (INR)', 'Revenue (Period) (INR)', 'Profit (Period) (INR)'],
    ['Margin %']
  );
  XLSX.utils.book_append_sheet(wb, prodWs, 'Products and Variants');

  const weeklyWs = createFormattedSheet(
    XLSX,
    datasets['Weekly Profit Summary'],
    ['Week', 'Week Start', 'Week End', 'Orders', 'Total Units', 'Revenue (INR)', 'Making Cost (INR)', 'Profit (INR)', 'Margin %', 'Extra Charges (INR)'],
    ['Revenue (INR)', 'Making Cost (INR)', 'Profit (INR)', 'Extra Charges (INR)'],
    ['Margin %']
  );
  XLSX.utils.book_append_sheet(wb, weeklyWs, 'Weekly Profit Summary');

  const platformWs = createFormattedSheet(
    XLSX,
    datasets['Platform Summary'],
    ['Platform', 'Mode', 'Orders', 'Total Units', 'Revenue (INR)', 'Making Cost (INR)', 'Profit (INR)', 'Margin %', 'Extra Charges (INR)'],
    ['Revenue (INR)', 'Making Cost (INR)', 'Profit (INR)', 'Extra Charges (INR)'],
    ['Margin %']
  );
  XLSX.utils.book_append_sheet(wb, platformWs, 'Platform Summary');

  return wb;
}

/**
 * Trigger an Excel (.xlsx) download in the browser.
 */
export function downloadExcelReport(state, options = {}) {
  if (typeof window.XLSX === 'undefined') {
    throw new Error('Excel library failed to load. Check your internet connection and try again.');
  }
  const wb = buildExcelWorkbook(window.XLSX, state, options);
  const scopeSlug = options.scope === 'all' ? 'All-Data' : (options.preset || 'Filtered').replace(/_/g, '-');
  const filename = `Maa-Chef-Amma-${scopeSlug}-${getTodayISO()}.xlsx`;
  window.XLSX.writeFile(wb, filename);
  return filename;
}

/**
 * Convert an array of objects into an RFC-4180 CSV string with UTF-8 BOM.
 */
export function convertRowsToCSV(rows, fallbackHeaders = []) {
  const headers = rows.length > 0 ? Object.keys(rows[0]) : fallbackHeaders;
  const escapeCell = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCell(row[h])).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

/**
 * Trigger a CSV file download for the chosen sheet/table.
 */
export function downloadCSVReport(state, options = {}, sheetName = 'Orders') {
  const datasets = buildExportData(state, options);
  const rows = datasets[sheetName] || [];
  const defaultHeadersMap = {
    'Orders': ['Order ID', 'Order Date', 'Platform', 'Order Type', 'Customer / Note', 'Items Count', 'Total Units', 'Listed Items Value (INR)', 'Bank Settled Amount (INR)', 'Revenue (INR)', 'Making Cost (INR)', 'Profit (INR)', 'Margin %', 'Extra Charges (INR)'],
    'Order Items': ['Order ID', 'Order Date', 'Platform', 'Category', 'Product', 'Variant', 'Quantity', 'Making Cost / Unit (INR)', 'Selling Price / Unit (INR)', 'Total Making Cost (INR)', 'Listed Line Value (INR)', 'Allocated Revenue (INR)', 'Line Profit (INR)', 'Catalog Status'],
    'Products and Variants': ['Category', 'Product', 'Description', 'Notes', 'Variant', 'Making Cost incl. Packing (INR)', 'MRP (INR)', 'Selling Price (INR)', 'Meesho Price (INR)', 'Profit / Unit (INR)', 'Margin %', 'Units Sold (Period)', 'Revenue (Period) (INR)', 'Profit (Period) (INR)', 'Status'],
    'Weekly Profit Summary': ['Week', 'Week Start', 'Week End', 'Orders', 'Total Units', 'Revenue (INR)', 'Making Cost (INR)', 'Profit (INR)', 'Margin %', 'Extra Charges (INR)'],
    'Platform Summary': ['Platform', 'Mode', 'Orders', 'Total Units', 'Revenue (INR)', 'Making Cost (INR)', 'Profit (INR)', 'Margin %', 'Extra Charges (INR)']
  };

  const csv = convertRowsToCSV(rows, defaultHeadersMap[sheetName] || []);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const scopeSlug = options.scope === 'all' ? 'All-Data' : (options.preset || 'Filtered').replace(/_/g, '-');
  const sheetSlug = sheetName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const filename = `Maa-Chef-Amma-${sheetSlug}-${scopeSlug}-${getTodayISO()}.csv`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
