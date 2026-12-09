import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Refresh Supabase auth cookies before protected Server Components and routes
 * consume the session. Public homepage catalogue reads use a separate,
 * session-free client and do not depend on this refresh.
 */
export async function proxy(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabasePublishableKey) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        response = NextResponse.next({ request });

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // getClaims validates the current access token and refreshes it when needed.
  // The cookie adapter above propagates refreshed tokens to the browser.
  await supabase.auth.getClaims();

  return response;
}

export const config = {
  // Refresh cookies only where server-side identity or protected account data
  // is required. Public catalogue/navigation requests avoid an extra auth hop.
  matcher: [
    "/account/:path*",
    "/seller/:path*",
    "/admin/:path*",
    "/customer-care/:path*",
    "/checkout/:path*",
    "/orders/:path*",
    "/become-buyer",
    "/auth/:path*",
    "/staff/:path*",
    "/api/ai/chat",
    "/api/seller/:path*",
    "/sell",
  ],
};
