import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error("Supabase URL or Publishable Key is missing.");
}

/**
 * Session-free Supabase client for genuinely public marketplace reads.
 *
 * Do not use this client for user-owned records or protected mutations.
 * Its requests always use the publishable/anonymous role and therefore remain
 * subject to the database's anon grants and Row Level Security policies.
 */
export const publicSupabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storageKey: "selbu-market-public-auth",
  },
});
