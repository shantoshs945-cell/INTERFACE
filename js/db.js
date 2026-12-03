/**
 * Maa Chef Amma — Data Access Layer (Supabase)
 * Handles one-shot loading of all owner data and clean CRUD / archive / restore
 * operations. No data is ever permanently deleted (all removals use is_archived).
 */

import { getSupabaseClient } from './supabase-client.js';

const PAGE_SIZE = 1000;

/**
 * Fetch every row from a table with automatic pagination beyond 1000 rows.
 */
async function fetchAllRows(table, orderColumn, ascending = true) {
  const client = getSupabaseClient();
  const all = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await client
      .from(table)
      .select('*')
      .order(orderColumn, { ascending })
      .range(from, to);

    if (error) throw error;
    const batch = data || [];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return all;
}

/**
 * Load all tables in parallel once after login.
 */
export async function loadAllData() {
  const [categories, products, variants, platforms, orders, orderItems] = await Promise.all([
    fetchAllRows('categories', 'created_at', true),
    fetchAllRows('products', 'created_at', true),
    fetchAllRows('variants', 'created_at', true),
    fetchAllRows('platforms', 'created_at', true),
    fetchAllRows('orders', 'order_date', false),
    fetchAllRows('order_items', 'created_at', true)
  ]);

  return { categories, products, variants, platforms, orders, orderItems };
}

/* ============================================================================
 * CATEGORIES
 * ============================================================================ */

export async function createCategory(name) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('categories')
    .insert([{ name: name.trim() }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function renameCategory(id, name) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('categories')
    .update({ name: name.trim() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function setCategoryArchived(id, isArchived) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('categories')
    .update({
      is_archived: isArchived,
      archived_at: isArchived ? new Date().toISOString() : null
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/* ============================================================================
 * PRODUCTS
 * ============================================================================ */

export async function createProduct({ category_id, name, description = '', notes = '' }) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('products')
    .insert([{
      category_id,
      name: name.trim(),
      description: description.trim(),
      notes: notes.trim()
    }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateProduct(id, { category_id, name, description = '', notes = '' }) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('products')
    .update({
      category_id,
      name: name.trim(),
      description: description.trim(),
      notes: notes.trim()
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function setProductArchived(id, isArchived) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('products')
    .update({
      is_archived: isArchived,
      archived_at: isArchived ? new Date().toISOString() : null
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/* ============================================================================
 * VARIANTS
 * ============================================================================ */

export async function createVariant({
  product_id,
  label,
  making_cost,
  mrp,
  selling_price,
  meesho_price = null
}) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('variants')
    .insert([{
      product_id,
      label: label.trim(),
      making_cost,
      mrp,
      selling_price,
      meesho_price
    }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateVariant(id, {
  label,
  making_cost,
  mrp,
  selling_price,
  meesho_price = null
}) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('variants')
    .update({
      label: label.trim(),
      making_cost,
      mrp,
      selling_price,
      meesho_price
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function setVariantArchived(id, isArchived) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('variants')
    .update({
      is_archived: isArchived,
      archived_at: isArchived ? new Date().toISOString() : null
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/* ============================================================================
 * PLATFORMS
 * ============================================================================ */

export async function createPlatform({ name, is_bank_settled = false }) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('platforms')
    .insert([{
      name: name.trim(),
      is_bank_settled: Boolean(is_bank_settled)
    }])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updatePlatform(id, { name, is_bank_settled = false }) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('platforms')
    .update({
      name: name.trim(),
      is_bank_settled: Boolean(is_bank_settled)
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function setPlatformArchived(id, isArchived) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('platforms')
    .update({
      is_archived: isArchived,
      archived_at: isArchived ? new Date().toISOString() : null
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/* ============================================================================
 * ORDERS & ORDER ITEMS
 * ============================================================================ */

export async function createOrder(orderPayload, itemsPayload) {
  const client = getSupabaseClient();

  const { data: order, error: orderErr } = await client
    .from('orders')
    .insert([{
      order_date: orderPayload.order_date,
      platform_id: orderPayload.platform_id,
      platform_name_snapshot: orderPayload.platform_name_snapshot,
      is_bank_settled: Boolean(orderPayload.is_bank_settled),
      bank_settled_amount: orderPayload.is_bank_settled ? orderPayload.bank_settled_amount : null,
      customer_note: (orderPayload.customer_note || '').trim(),
      extra_charges: orderPayload.extra_charges || 0
    }])
    .select()
    .single();

  if (orderErr) throw orderErr;

  const itemRows = itemsPayload.map((item) => ({
    order_id: order.id,
    category_id: item.category_id,
    product_id: item.product_id,
    variant_id: item.variant_id,
    category_name_snapshot: item.category_name_snapshot,
    product_name_snapshot: item.product_name_snapshot,
    variant_label_snapshot: item.variant_label_snapshot,
    making_cost_snapshot: item.making_cost_snapshot,
    selling_price_snapshot: item.selling_price_snapshot,
    quantity: item.quantity
  }));

  const { data: items, error: itemsErr } = await client
    .from('order_items')
    .insert(itemRows)
    .select();

  if (itemsErr) {
    // Archive the orphan order header instead of leaving broken empty data
    await client
      .from('orders')
      .update({ is_archived: true, archived_at: new Date().toISOString() })
      .eq('id', order.id);
    throw itemsErr;
  }

  return { order, items: items || [] };
}

/**
 * Update an existing order and reconcile its line items without any DELETEs.
 * Items removed from the form are soft-archived via is_archived = true.
 */
export async function updateOrder(orderId, orderPayload, itemsPayload, previousItemIds = []) {
  const client = getSupabaseClient();

  const { data: order, error: orderErr } = await client
    .from('orders')
    .update({
      order_date: orderPayload.order_date,
      platform_id: orderPayload.platform_id,
      platform_name_snapshot: orderPayload.platform_name_snapshot,
      is_bank_settled: Boolean(orderPayload.is_bank_settled),
      bank_settled_amount: orderPayload.is_bank_settled ? orderPayload.bank_settled_amount : null,
      customer_note: (orderPayload.customer_note || '').trim(),
      extra_charges: orderPayload.extra_charges || 0
    })
    .eq('id', orderId)
    .select()
    .single();

  if (orderErr) throw orderErr;

  const keptIds = new Set();
  const updatedOrInsertedItems = [];

  const toUpdate = itemsPayload.filter((i) => i.id);
  const toInsert = itemsPayload.filter((i) => !i.id);

  for (const item of toUpdate) {
    keptIds.add(item.id);
    const { data: updatedItem, error: updErr } = await client
      .from('order_items')
      .update({
        category_id: item.category_id,
        product_id: item.product_id,
        variant_id: item.variant_id,
        category_name_snapshot: item.category_name_snapshot,
        product_name_snapshot: item.product_name_snapshot,
        variant_label_snapshot: item.variant_label_snapshot,
        making_cost_snapshot: item.making_cost_snapshot,
        selling_price_snapshot: item.selling_price_snapshot,
        quantity: item.quantity,
        is_archived: false,
        archived_at: null
      })
      .eq('id', item.id)
      .select()
      .single();
    if (updErr) throw updErr;
    updatedOrInsertedItems.push(updatedItem);
  }

  if (toInsert.length > 0) {
    const insertRows = toInsert.map((item) => ({
      order_id: orderId,
      category_id: item.category_id,
      product_id: item.product_id,
      variant_id: item.variant_id,
      category_name_snapshot: item.category_name_snapshot,
      product_name_snapshot: item.product_name_snapshot,
      variant_label_snapshot: item.variant_label_snapshot,
      making_cost_snapshot: item.making_cost_snapshot,
      selling_price_snapshot: item.selling_price_snapshot,
      quantity: item.quantity
    }));
    const { data: inserted, error: insErr } = await client
      .from('order_items')
      .insert(insertRows)
      .select();
    if (insErr) throw insErr;
    updatedOrInsertedItems.push(...(inserted || []));
  }

  const removedIds = previousItemIds.filter((id) => !keptIds.has(id));
  const archivedItems = [];
  if (removedIds.length > 0) {
    const { data: archived, error: archErr } = await client
      .from('order_items')
      .update({
        is_archived: true,
        archived_at: new Date().toISOString()
      })
      .in('id', removedIds)
      .select();
    if (archErr) throw archErr;
    archivedItems.push(...(archived || []));
  }

  return { order, items: updatedOrInsertedItems, archivedItems };
}

export async function setOrderArchived(id, isArchived) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('orders')
    .update({
      is_archived: isArchived,
      archived_at: isArchived ? new Date().toISOString() : null
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}
