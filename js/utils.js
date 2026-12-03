/**
 * Maa Chef Amma — Utility Helpers
 * Pure helpers for Indian currency formatting, local calendar dates,
 * HTML escaping, and form input validation.
 */

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

/**
 * Round a numeric amount cleanly to 2 decimal places (paise precision).
 */
export function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Format a number in Indian Rupees (₹) using the Indian numbering system (en-IN).
 * Example: 123456 -> "₹1,23,456", -450.5 -> "-₹450.50"
 */
export function formatINR(value, { forceDecimals = false } = {}) {
  const rounded = roundCurrency(value);
  const isNegative = rounded < 0;
  const abs = Math.abs(rounded);
  const hasPaise = Math.abs(abs - Math.round(abs)) > 0.001;
  const decimals = forceDecimals || hasPaise ? 2 : 0;

  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(abs);

  return `${isNegative ? '-' : ''}₹${formatted}`;
}

/**
 * Format a percentage cleanly (e.g., 42.5%).
 */
export function formatPercent(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0.0%';
  return `${num.toFixed(1)}%`;
}

/**
 * Escape untrusted text before inserting into HTML strings.
 */
export function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Return today's local calendar date as YYYY-MM-DD.
 */
export function getTodayISO() {
  return formatDateISO(new Date());
}

/**
 * Convert a local Date object to YYYY-MM-DD without UTC shift.
 */
export function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parse a YYYY-MM-DD string into a local Date at midnight.
 */
export function parseISODate(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d);
}

/**
 * Add (or subtract) calendar days to a YYYY-MM-DD string.
 */
export function addDaysISO(iso, days) {
  const dt = parseISODate(iso);
  if (!dt) return iso;
  dt.setDate(dt.getDate() + days);
  return formatDateISO(dt);
}

/**
 * Format YYYY-MM-DD as "03 Dec 2026".
 */
export function formatDisplayDate(iso) {
  const dt = parseISODate(iso);
  if (!dt) return iso || '—';
  const day = String(dt.getDate()).padStart(2, '0');
  const mon = MONTH_SHORT[dt.getMonth()];
  const year = dt.getFullYear();
  return `${day} ${mon} ${year}`;
}

/**
 * Format YYYY-MM-DD as "03 Dec".
 */
export function formatShortDate(iso) {
  const dt = parseISODate(iso);
  if (!dt) return iso || '—';
  const day = String(dt.getDate()).padStart(2, '0');
  const mon = MONTH_SHORT[dt.getMonth()];
  return `${day} ${mon}`;
}

/**
 * Get the Monday (YYYY-MM-DD) of the ISO week containing `iso`.
 */
export function getWeekStartISO(iso) {
  const dt = parseISODate(iso);
  if (!dt) return iso;
  const dayOfWeek = dt.getDay(); // 0 (Sun) .. 6 (Sat)
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  dt.setDate(dt.getDate() + diffToMonday);
  return formatDateISO(dt);
}

/**
 * Get the Sunday (YYYY-MM-DD) for a Monday week-start ISO date.
 */
export function getWeekEndISO(weekStartIso) {
  return addDaysISO(weekStartIso, 6);
}

/**
 * Format a week range nicely for tables and chart labels: "30 Nov – 06 Dec".
 */
export function formatWeekRange(weekStartIso) {
  const weekEndIso = getWeekEndISO(weekStartIso);
  const startDt = parseISODate(weekStartIso);
  const endDt = parseISODate(weekEndIso);
  if (!startDt || !endDt) return weekStartIso;
  if (startDt.getFullYear() !== endDt.getFullYear()) {
    return `${formatShortDate(weekStartIso)} '${String(startDt.getFullYear()).slice(-2)} – ${formatShortDate(weekEndIso)} '${String(endDt.getFullYear()).slice(-2)}`;
  }
  return `${formatShortDate(weekStartIso)} – ${formatShortDate(weekEndIso)}`;
}

/**
 * Compute inclusive { from, to } YYYY-MM-DD bounds for a filter preset.
 */
export function getDateRangeForPreset(preset, customFrom = '', customTo = '') {
  const today = getTodayISO();

  switch (preset) {
    case 'this_week': {
      const from = getWeekStartISO(today);
      const to = getWeekEndISO(from);
      return { from, to };
    }
    case 'last_30_days': {
      const from = addDaysISO(today, -29);
      return { from, to: today };
    }
    case 'this_month': {
      const dt = parseISODate(today);
      const firstDay = new Date(dt.getFullYear(), dt.getMonth(), 1);
      const lastDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0);
      return {
        from: formatDateISO(firstDay),
        to: formatDateISO(lastDay)
      };
    }
    case 'custom': {
      return {
        from: customFrom || null,
        to: customTo || null
      };
    }
    case 'all_time':
    default:
      return { from: null, to: null };
  }
}

/**
 * Check whether an ISO date falls within { from, to } bounds (inclusive).
 */
export function isDateInRange(isoDate, range) {
  if (!range || (!range.from && !range.to)) return true;
  if (!isoDate) return false;
  if (range.from && isoDate < range.from) return false;
  if (range.to && isoDate > range.to) return false;
  return true;
}

/**
 * Human-readable label for a date filter preset and range.
 */
export function getDateRangeLabel(preset, customFrom = '', customTo = '') {
  const range = getDateRangeForPreset(preset, customFrom, customTo);
  switch (preset) {
    case 'this_week':
      return `This week (${formatShortDate(range.from)} – ${formatShortDate(range.to)})`;
    case 'last_30_days':
      return `Last 30 days (${formatShortDate(range.from)} – ${formatShortDate(range.to)})`;
    case 'this_month': {
      const dt = parseISODate(getTodayISO());
      return `This month (${MONTH_SHORT[dt.getMonth()]} ${dt.getFullYear()})`;
    }
    case 'custom':
      if (range.from && range.to) {
        return `${formatDisplayDate(range.from)} – ${formatDisplayDate(range.to)}`;
      }
      if (range.from) return `From ${formatDisplayDate(range.from)}`;
      if (range.to) return `Until ${formatDisplayDate(range.to)}`;
      return 'Custom range';
    case 'all_time':
    default:
      return 'All time';
  }
}

/**
 * Validate a non-empty text field.
 */
export function validateRequiredText(raw, fieldLabel) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { ok: false, value: '', error: `${fieldLabel} is required.` };
  }
  return { ok: true, value: trimmed, error: null };
}

/**
 * Validate a non-negative monetary input (>= 0).
 */
export function validateMoney(raw, fieldLabel, { required = true } = {}) {
  const str = String(raw ?? '').trim();
  if (str === '') {
    if (!required) return { ok: true, value: null, error: null };
    return { ok: false, value: null, error: `${fieldLabel} is required.` };
  }
  const num = Number(str);
  if (!Number.isFinite(num)) {
    return { ok: false, value: null, error: `${fieldLabel} must be a valid number.` };
  }
  if (num < 0) {
    return { ok: false, value: null, error: `${fieldLabel} cannot be negative.` };
  }
  return { ok: true, value: roundCurrency(num), error: null };
}

/**
 * Validate a positive integer quantity (>= 1).
 */
export function validateQuantity(raw, fieldLabel = 'Quantity') {
  const str = String(raw ?? '').trim();
  if (str === '') {
    return { ok: false, value: null, error: `${fieldLabel} is required.` };
  }
  const num = Number(str);
  if (!Number.isInteger(num) || num < 1) {
    return { ok: false, value: null, error: `${fieldLabel} must be a whole number of at least 1.` };
  }
  return { ok: true, value: num, error: null };
}
