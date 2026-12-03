/**
 * Maa Chef Amma — Business Analytics & Financial Engine
 * Pure functions that compute variant margins, order revenue/profit snapshots,
 * Meesho bank-settled vs standard order accounting, weekly profit, platform stats,
 * and product/variant performance.
 */

import {
  roundCurrency,
  isDateInRange,
  getWeekStartISO,
  getWeekEndISO,
  formatWeekRange
} from './utils.js';

/**
 * Compute per-unit profit and margin % for a catalog variant.
 */
export function computeVariantMetrics(variant) {
  const makingCost = roundCurrency(variant.making_cost);
  const mrp = roundCurrency(variant.mrp);
  const sellingPrice = roundCurrency(variant.selling_price);
  const meeshoPrice =
    variant.meesho_price !== null && variant.meesho_price !== undefined && variant.meesho_price !== ''
      ? roundCurrency(variant.meesho_price)
      : null;

  const profitPerUnit = roundCurrency(sellingPrice - makingCost);
  const marginPercent = sellingPrice > 0 ? (profitPerUnit / sellingPrice) * 100 : 0;

  return {
    makingCost,
    mrp,
    sellingPrice,
    meeshoPrice,
    profitPerUnit,
    marginPercent
  };
}

/**
 * Build fast lookup maps from raw state arrays.
 */
export function buildLookupMaps(state) {
  const categoriesById = new Map((state.categories || []).map((c) => [c.id, c]));
  const productsById = new Map((state.products || []).map((p) => [p.id, p]));
  const variantsById = new Map((state.variants || []).map((v) => [v.id, v]));
  const platformsById = new Map((state.platforms || []).map((pl) => [pl.id, pl]));

  const itemsByOrderId = new Map();
  for (const item of state.orderItems || []) {
    if (item.is_archived) continue;
    const list = itemsByOrderId.get(item.order_id) || [];
    list.push(item);
    itemsByOrderId.set(item.order_id, list);
  }

  return { categoriesById, productsById, variantsById, platformsById, itemsByOrderId };
}

/**
 * Compute financial totals for a single order using its snapshotted item prices/costs.
 * Extra charges are always kept separate and NEVER included in profit or revenue.
 */
export function computeOrderMetrics(order, activeItems) {
  const items = activeItems || [];
  let totalUnits = 0;
  let makingCostSum = 0;
  let listedValueSum = 0;

  for (const item of items) {
    const qty = Number(item.quantity || 0);
    const unitCost = Number(item.making_cost_snapshot || 0);
    const unitPrice = Number(item.selling_price_snapshot || 0);
    totalUnits += qty;
    makingCostSum += unitCost * qty;
    listedValueSum += unitPrice * qty;
  }

  const makingCost = roundCurrency(makingCostSum);
  const listedValue = roundCurrency(listedValueSum);
  const extraCharges = roundCurrency(order.extra_charges || 0);
  const isBankSettled = Boolean(order.is_bank_settled);

  const revenue = isBankSettled
    ? roundCurrency(order.bank_settled_amount ?? 0)
    : listedValue;

  const profit = roundCurrency(revenue - makingCost);
  const marginPercent = revenue > 0 ? (profit / revenue) * 100 : 0;

  return {
    itemsCount: items.length,
    totalUnits,
    listedValue,
    revenue,
    makingCost,
    profit,
    marginPercent,
    extraCharges,
    isBankSettled
  };
}

/**
 * Allocate order revenue across order items so Product Performance reconciles
 * exactly with Dashboard Totals, even for multi-item Meesho bank-settled orders.
 */
export function allocateOrderItemsFinancials(orderMetrics, activeItems) {
  if (!activeItems || activeItems.length === 0) return [];

  if (!orderMetrics.isBankSettled) {
    return activeItems.map((item) => {
      const qty = Number(item.quantity || 0);
      const cost = roundCurrency(Number(item.making_cost_snapshot || 0) * qty);
      const rev = roundCurrency(Number(item.selling_price_snapshot || 0) * qty);
      return {
        item,
        units: qty,
        makingCost: cost,
        revenue: rev,
        profit: roundCurrency(rev - cost)
      };
    });
  }

  // Meesho / Bank-settled order: allocate bank_settled_amount across line items
  if (activeItems.length === 1) {
    const item = activeItems[0];
    const qty = Number(item.quantity || 0);
    const cost = roundCurrency(Number(item.making_cost_snapshot || 0) * qty);
    const rev = roundCurrency(orderMetrics.revenue);
    return [{
      item,
      units: qty,
      makingCost: cost,
      revenue: rev,
      profit: roundCurrency(rev - cost)
    }];
  }

  const weights = activeItems.map((item) => {
    const qty = Number(item.quantity || 0);
    const listed = Number(item.selling_price_snapshot || 0) * qty;
    if (listed > 0) return listed;
    const cost = Number(item.making_cost_snapshot || 0) * qty;
    if (cost > 0) return cost;
    return qty > 0 ? qty : 1;
  });

  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
  const targetPaise = Math.round(orderMetrics.revenue * 100);
  let allocatedPaiseSoFar = 0;

  return activeItems.map((item, idx) => {
    const qty = Number(item.quantity || 0);
    const cost = roundCurrency(Number(item.making_cost_snapshot || 0) * qty);

    let itemPaise;
    if (idx === activeItems.length - 1) {
      itemPaise = targetPaise - allocatedPaiseSoFar;
    } else {
      itemPaise = Math.round((targetPaise * weights[idx]) / totalWeight);
      allocatedPaiseSoFar += itemPaise;
    }

    const rev = roundCurrency(itemPaise / 100);
    return {
      item,
      units: qty,
      makingCost: cost,
      revenue: rev,
      profit: roundCurrency(rev - cost)
    };
  });
}

/**
 * Resolve item display names cleanly, falling back to snapshot names if archived or edited.
 */
export function resolveItemDisplay(item, maps) {
  const category = maps.categoriesById.get(item.category_id);
  const product = maps.productsById.get(item.product_id);
  const variant = maps.variantsById.get(item.variant_id);

  const categoryName = category?.name || item.category_name_snapshot || 'Category';
  const productName = product?.name || item.product_name_snapshot || 'Product';
  const variantLabel = variant?.label || item.variant_label_snapshot || 'Variant';
  const isArchived = Boolean(category?.is_archived || product?.is_archived || variant?.is_archived);

  return {
    categoryName,
    productName,
    variantLabel,
    isArchived
  };
}

/**
 * Compute full dashboard analytics for a given state and { from, to } date range.
 */
export function computeDashboardAnalytics(state, dateRange = { from: null, to: null }) {
  const maps = buildLookupMaps(state);

  const filteredRawOrders = (state.orders || [])
    .filter((o) => !o.is_archived && isDateInRange(o.order_date, dateRange))
    .sort((a, b) => {
      if (a.order_date !== b.order_date) {
        return a.order_date > b.order_date ? -1 : 1;
      }
      return (b.created_at || '').localeCompare(a.created_at || '');
    });

  let totalOrders = 0;
  let totalUnits = 0;
  let totalRevenue = 0;
  let totalMakingCost = 0;
  let totalProfit = 0;
  let totalExtraCharges = 0;

  const weeklyMap = new Map();
  const platformMap = new Map();
  const productMap = new Map();

  // Seed platform map with all active platforms so zero-order active platforms appear in table
  for (const pl of state.platforms || []) {
    if (!pl.is_archived) {
      platformMap.set(pl.id, {
        platformId: pl.id,
        name: pl.name,
        isBankSettled: Boolean(pl.is_bank_settled),
        isArchived: false,
        ordersCount: 0,
        units: 0,
        revenue: 0,
        makingCost: 0,
        profit: 0,
        extraCharges: 0,
        marginPercent: 0
      });
    }
  }

  const enrichedOrders = [];

  for (const order of filteredRawOrders) {
    const activeItems = maps.itemsByOrderId.get(order.id) || [];
    const metrics = computeOrderMetrics(order, activeItems);
    const platform = maps.platformsById.get(order.platform_id);
    const platformName = platform?.name || order.platform_name_snapshot || 'Unknown Platform';
    const platformArchived = Boolean(platform?.is_archived);

    totalOrders += 1;
    totalUnits += metrics.totalUnits;
    totalRevenue += metrics.revenue;
    totalMakingCost += metrics.makingCost;
    totalProfit += metrics.profit;
    totalExtraCharges += metrics.extraCharges;

    // Weekly grouping
    const weekStart = getWeekStartISO(order.order_date);
    if (!weeklyMap.has(weekStart)) {
      weeklyMap.set(weekStart, {
        weekStart,
        weekEnd: getWeekEndISO(weekStart),
        label: formatWeekRange(weekStart),
        ordersCount: 0,
        units: 0,
        revenue: 0,
        makingCost: 0,
        profit: 0,
        extraCharges: 0,
        marginPercent: 0
      });
    }
    const wk = weeklyMap.get(weekStart);
    wk.ordersCount += 1;
    wk.units += metrics.totalUnits;
    wk.revenue += metrics.revenue;
    wk.makingCost += metrics.makingCost;
    wk.profit += metrics.profit;
    wk.extraCharges += metrics.extraCharges;

    // Platform grouping
    if (!platformMap.has(order.platform_id)) {
      platformMap.set(order.platform_id, {
        platformId: order.platform_id,
        name: platformName,
        isBankSettled: Boolean(platform?.is_bank_settled ?? order.is_bank_settled),
        isArchived: platformArchived,
        ordersCount: 0,
        units: 0,
        revenue: 0,
        makingCost: 0,
        profit: 0,
        extraCharges: 0,
        marginPercent: 0
      });
    }
    const plEntry = platformMap.get(order.platform_id);
    plEntry.ordersCount += 1;
    plEntry.units += metrics.totalUnits;
    plEntry.revenue += metrics.revenue;
    plEntry.makingCost += metrics.makingCost;
    plEntry.profit += metrics.profit;
    plEntry.extraCharges += metrics.extraCharges;

    // Product / Variant performance allocation
    const itemFinancials = allocateOrderItemsFinancials(metrics, activeItems);
    for (const entry of itemFinancials) {
      const display = resolveItemDisplay(entry.item, maps);
      const key = entry.item.variant_id;
      if (!productMap.has(key)) {
        productMap.set(key, {
          variantId: entry.item.variant_id,
          productId: entry.item.product_id,
          categoryId: entry.item.category_id,
          categoryName: display.categoryName,
          productName: display.productName,
          variantLabel: display.variantLabel,
          isArchived: display.isArchived,
          unitsSold: 0,
          revenue: 0,
          makingCost: 0,
          profit: 0,
          isBestSeller: false
        });
      }
      const perf = productMap.get(key);
      perf.unitsSold += entry.units;
      perf.revenue += entry.revenue;
      perf.makingCost += entry.makingCost;
      perf.profit += entry.profit;
    }

    enrichedOrders.push({
      ...order,
      platformName,
      platformArchived,
      items: activeItems.map((it) => ({
        ...it,
        display: resolveItemDisplay(it, maps)
      })),
      itemFinancials,
      metrics
    });
  }

  totalRevenue = roundCurrency(totalRevenue);
  totalMakingCost = roundCurrency(totalMakingCost);
  totalProfit = roundCurrency(totalProfit);
  totalExtraCharges = roundCurrency(totalExtraCharges);

  const avgProfitPerOrder = totalOrders > 0 ? roundCurrency(totalProfit / totalOrders) : 0;
  const overallMarginPercent = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

  const weeklySummary = Array.from(weeklyMap.values())
    .sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1))
    .map((wk) => {
      const rev = roundCurrency(wk.revenue);
      const cost = roundCurrency(wk.makingCost);
      const prof = roundCurrency(wk.profit);
      return {
        ...wk,
        revenue: rev,
        makingCost: cost,
        profit: prof,
        extraCharges: roundCurrency(wk.extraCharges),
        marginPercent: rev > 0 ? (prof / rev) * 100 : 0
      };
    });

  const platformSummary = Array.from(platformMap.values())
    .filter((pl) => !pl.isArchived || pl.ordersCount > 0)
    .map((pl) => {
      const rev = roundCurrency(pl.revenue);
      const cost = roundCurrency(pl.makingCost);
      const prof = roundCurrency(pl.profit);
      return {
        ...pl,
        revenue: rev,
        makingCost: cost,
        profit: prof,
        extraCharges: roundCurrency(pl.extraCharges),
        marginPercent: rev > 0 ? (prof / rev) * 100 : 0
      };
    })
    .sort((a, b) => {
      if (b.ordersCount !== a.ordersCount) return b.ordersCount - a.ordersCount;
      if (b.revenue !== a.revenue) return b.revenue - a.revenue;
      return a.name.localeCompare(b.name);
    });

  const productPerformance = Array.from(productMap.values())
    .map((p) => ({
      ...p,
      revenue: roundCurrency(p.revenue),
      makingCost: roundCurrency(p.makingCost),
      profit: roundCurrency(p.profit)
    }))
    .sort((a, b) => {
      if (b.unitsSold !== a.unitsSold) return b.unitsSold - a.unitsSold;
      if (b.profit !== a.profit) return b.profit - a.profit;
      return b.revenue - a.revenue;
    });

  if (productPerformance.length > 0 && productPerformance[0].unitsSold > 0) {
    const topUnits = productPerformance[0].unitsSold;
    const topProfit = productPerformance[0].profit;
    for (const row of productPerformance) {
      if (row.unitsSold === topUnits && row.profit === topProfit) {
        row.isBestSeller = true;
      } else {
        break;
      }
    }
  }

  return {
    summary: {
      totalOrders,
      totalUnits,
      totalRevenue,
      totalMakingCost,
      totalProfit,
      avgProfitPerOrder,
      overallMarginPercent,
      totalExtraCharges
    },
    weeklySummary,
    platformSummary,
    productPerformance,
    enrichedOrders
  };
}
