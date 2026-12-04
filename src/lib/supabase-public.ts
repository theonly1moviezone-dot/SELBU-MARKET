import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error("Supabase URL or Publishable Key is missing.");
}

/**
 * Public, anonymous-only Supabase client.
 *
 * Use this client only for data that is intentionally readable by the
 * anon role under database RLS (for example, published marketplace products
 * and public Premium Showcase RPCs). It deliberately does not persist,
 * restore, or refresh a user session, so an expired signed-in user's JWT
 * cannot be attached to public catalogue requests.
 *
 * Never use this client for account, seller, order, payment, or other
 * user-specific operations.
 */
export const publicSupabase = createClient(
  supabaseUrl,
  supabasePublishableKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  }
);
