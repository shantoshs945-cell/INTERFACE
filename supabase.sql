-- ============================================================================
-- Maa Chef Amma — Private Owner Business Dashboard
-- Database Schema & Row Level Security (RLS) Setup
-- Run this entire script once in your NEW Supabase project's SQL Editor.
-- ============================================================================

-- 1. Helper trigger to keep updated_at current on every edit
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. TABLES (Starts completely empty; no preset seed data)
-- ============================================================================

-- Categories (e.g., Pickles, Premix Powders)
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS categories_active_name_unique
  ON public.categories (lower(trim(name)))
  WHERE is_archived = FALSE;

-- Products (belong to a category)
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  description TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS products_category_id_idx ON public.products(category_id);

-- Variants (each product can have any number of variants)
CREATE TABLE IF NOT EXISTS public.variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  label TEXT NOT NULL CHECK (char_length(trim(label)) > 0),
  making_cost NUMERIC(12, 2) NOT NULL CHECK (making_cost >= 0), -- includes packing cost
  mrp NUMERIC(12, 2) NOT NULL CHECK (mrp >= 0),
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  meesho_price NUMERIC(12, 2) NULL CHECK (meesho_price IS NULL OR meesho_price >= 0),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS variants_product_id_idx ON public.variants(product_id);

-- Platforms (added by owner in Settings: e.g., Website, Instagram DM, Local WhatsApp, Meesho)
CREATE TABLE IF NOT EXISTS public.platforms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  is_bank_settled BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE for platforms like Meesho using Bank settled amount
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS platforms_active_name_unique
  ON public.platforms (lower(trim(name)))
  WHERE is_archived = FALSE;

-- Orders
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  platform_id UUID NOT NULL REFERENCES public.platforms(id) ON DELETE RESTRICT,
  platform_name_snapshot TEXT NOT NULL DEFAULT '',
  is_bank_settled BOOLEAN NOT NULL DEFAULT FALSE,
  bank_settled_amount NUMERIC(12, 2) NULL CHECK (bank_settled_amount IS NULL OR bank_settled_amount >= 0),
  customer_note TEXT NOT NULL DEFAULT '',
  extra_charges NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (extra_charges >= 0),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT orders_bank_settled_check CHECK (
    (is_bank_settled = FALSE) OR (bank_settled_amount IS NOT NULL AND bank_settled_amount >= 0)
  )
);

CREATE INDEX IF NOT EXISTS orders_order_date_idx ON public.orders(order_date DESC);
CREATE INDEX IF NOT EXISTS orders_platform_id_idx ON public.orders(platform_id);

-- Order Items (snapshots making_cost & selling_price at order time)
CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id UUID NOT NULL REFERENCES public.variants(id) ON DELETE RESTRICT,
  category_name_snapshot TEXT NOT NULL DEFAULT '',
  product_name_snapshot TEXT NOT NULL DEFAULT '',
  variant_label_snapshot TEXT NOT NULL DEFAULT '',
  making_cost_snapshot NUMERIC(12, 2) NOT NULL CHECK (making_cost_snapshot >= 0),
  selling_price_snapshot NUMERIC(12, 2) NOT NULL CHECK (selling_price_snapshot >= 0),
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS order_items_order_id_idx ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS order_items_variant_id_idx ON public.order_items(variant_id);

-- ============================================================================
-- 3. UPDATED_AT TRIGGERS
-- ============================================================================

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_variants_updated_at ON public.variants;
CREATE TRIGGER trg_variants_updated_at
  BEFORE UPDATE ON public.variants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_platforms_updated_at ON public.platforms;
CREATE TRIGGER trg_platforms_updated_at
  BEFORE UPDATE ON public.platforms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_order_items_updated_at ON public.order_items;
CREATE TRIGGER trg_order_items_updated_at
  BEFORE UPDATE ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. ROW LEVEL SECURITY (Owner-Only Read/Write, NO Permanent Deletes)
-- ============================================================================
-- Only authenticated users (your single owner account after disabling public
-- sign-ups) can SELECT, INSERT, and UPDATE. No DELETE policy is created, so
-- permanent deletion via the API is disabled at the database layer.

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platforms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

-- Categories policies
DROP POLICY IF EXISTS "Owner read categories" ON public.categories;
CREATE POLICY "Owner read categories" ON public.categories
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner insert categories" ON public.categories;
CREATE POLICY "Owner insert categories" ON public.categories
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner update categories" ON public.categories;
CREATE POLICY "Owner update categories" ON public.categories
  FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

-- Products policies
DROP POLICY IF EXISTS "Owner read products" ON public.products;
CREATE POLICY "Owner read products" ON public.products
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner insert products" ON public.products;
CREATE POLICY "Owner insert products" ON public.products
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner update products" ON public.products;
CREATE POLICY "Owner update products" ON public.products
  FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

-- Variants policies
DROP POLICY IF EXISTS "Owner read variants" ON public.variants;
CREATE POLICY "Owner read variants" ON public.variants
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner insert variants" ON public.variants;
CREATE POLICY "Owner insert variants" ON public.variants
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner update variants" ON public.variants;
CREATE POLICY "Owner update variants" ON public.variants
  FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

-- Platforms policies
DROP POLICY IF EXISTS "Owner read platforms" ON public.platforms;
CREATE POLICY "Owner read platforms" ON public.platforms
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner insert platforms" ON public.platforms;
CREATE POLICY "Owner insert platforms" ON public.platforms
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner update platforms" ON public.platforms;
CREATE POLICY "Owner update platforms" ON public.platforms
  FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

-- Orders policies
DROP POLICY IF EXISTS "Owner read orders" ON public.orders;
CREATE POLICY "Owner read orders" ON public.orders
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner insert orders" ON public.orders;
CREATE POLICY "Owner insert orders" ON public.orders
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner update orders" ON public.orders;
CREATE POLICY "Owner update orders" ON public.orders
  FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

-- Order Items policies
DROP POLICY IF EXISTS "Owner read order_items" ON public.order_items;
CREATE POLICY "Owner read order_items" ON public.order_items
  FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner insert order_items" ON public.order_items;
CREATE POLICY "Owner insert order_items" ON public.order_items
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner update order_items" ON public.order_items;
CREATE POLICY "Owner update order_items" ON public.order_items
  FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
