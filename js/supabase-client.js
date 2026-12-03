/**
 * Maa Chef Amma — Supabase Client Initialization
 * Reads credentials from window.MAA_CHEF_CONFIG (defined in config.js).
 * Configures persistent sessions so the owner stays logged in across reloads.
 */

let cachedClient = null;

/**
 * Read and normalize config values from config.js.
 */
export function getSupabaseConfig() {
  const cfg = window.MAA_CHEF_CONFIG || {};
  return {
    url: String(cfg.SUPABASE_URL || '').trim(),
    anonKey: String(cfg.SUPABASE_ANON_KEY || '').trim()
  };
}

/**
 * Returns true if config.js contains valid non-placeholder Supabase credentials.
 */
export function isSupabaseConfigured() {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) return false;
  if (url.includes('YOUR_SUPABASE_PROJECT_URL') || anonKey.includes('YOUR_SUPABASE_ANON_KEY')) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Returns the singleton Supabase JS client.
 */
export function getSupabaseClient() {
  if (cachedClient) return cachedClient;
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    throw new Error('Supabase JS library failed to load. Please check your internet connection.');
  }
  const { url, anonKey } = getSupabaseConfig();
  cachedClient = window.supabase.createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'maa-chef-amma-owner-session'
    }
  });
  return cachedClient;
}

/**
 * Convert technical Supabase errors into friendly, actionable owner messages.
 */
export function formatSupabaseError(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return fallback;
  const msg = String(err.message || err.error_description || err || '');
  const code = String(err.code || '');

  if (code === '23505' || /duplicate key/i.test(msg)) {
    return 'An active item with this name already exists. Choose a different name or restore the archived one.';
  }
  if (/Invalid login credentials/i.test(msg)) {
    return 'Incorrect email or password. Please try again.';
  }
  if (/Email not confirmed/i.test(msg)) {
    return 'Your owner email is not confirmed yet. Enable "Auto Confirm User" in Supabase Authentication -> Users.';
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
    return 'Could not connect to Supabase. Please check your internet connection and config.js.';
  }
  if (/row-level security/i.test(msg)) {
    return 'Permission denied by database security policy. Please sign out and sign back in.';
  }
  return msg || fallback;
}
