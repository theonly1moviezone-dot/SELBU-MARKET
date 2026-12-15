import "server-only";

import { redirect } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export type AccessContext = {
  user: User;
  accountStatus: "active" | "suspended";
  staffRole: "agent" | "senior_agent" | "supervisor" | "support_admin" | null;
  isPlatformSuperAdmin: boolean;
  isMarketplaceAdmin: boolean;
  sellerStatus: string | null;
  buyerRoleActive: boolean;
  sellerRoleActive: boolean;
  roles: Array<"buyer" | "seller">;
  preferredMode: "buyer" | "seller" | "both" | null;
};

export async function getAccessContext(client?: SupabaseClient): Promise<AccessContext | null> {
  const supabase = client ?? await createSupabaseServerClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData.user) return null;

  const { data: accessResult, error: accessError } = await supabase.rpc("platform_my_access_context_v1");

  // Fail closed when the database access context cannot be verified.
  if (accessError || !accessResult) throw new Error("ACCESS_CONTROL_NOT_READY");

  const accountData = accessResult as {
    account_status?: unknown;
    staff_role?: unknown;
    is_platform_super_admin?: unknown;
    is_marketplace_admin?: unknown;
    roles?: unknown;
    active_mode?: unknown;
    seller_status?: unknown;
  };
  const rawStatus = accountData.account_status;
  if (rawStatus !== "active" && rawStatus !== "suspended") {
    throw new Error("INVALID_ACCOUNT_ACCESS_STATUS");
  }

  const staffRole = ["agent", "senior_agent", "supervisor", "support_admin"].includes(
    String(accountData.staff_role ?? "")
  )
    ? (accountData.staff_role as AccessContext["staffRole"])
    : null;
  const roles = Array.isArray(accountData.roles)
    ? accountData.roles.filter((role): role is "buyer" | "seller" => role === "buyer" || role === "seller")
    : [];
  const buyerRoleActive = roles.includes("buyer");
  const sellerRoleActive = roles.includes("seller");
  const activeMode = accountData.active_mode === "buyer" || accountData.active_mode === "seller"
    ? accountData.active_mode
    : null;
  const preferredMode: AccessContext["preferredMode"] =
    buyerRoleActive && sellerRoleActive
      ? activeMode ?? "both"
      : sellerRoleActive
        ? "seller"
        : buyerRoleActive
          ? "buyer"
          : null;

  return {
    user: authData.user,
    accountStatus: rawStatus,
    staffRole,
    isPlatformSuperAdmin: accountData.is_platform_super_admin === true,
    isMarketplaceAdmin: accountData.is_marketplace_admin === true,
    sellerStatus: typeof accountData.seller_status === "string" ? accountData.seller_status : null,
    buyerRoleActive,
    sellerRoleActive,
    roles,
    preferredMode,
  };
}

export async function requireSignedInUser() {
  let context: AccessContext | null;

  try {
    context = await getAccessContext();
  } catch {
    redirect("/auth/access-unavailable");
  }

  if (!context) redirect("/login");
  if (context.accountStatus === "suspended") redirect("/account-suspended");

  return context;
}

export async function requireBuyerRole() {
  const context = await requireSignedInUser();
  if (!context.buyerRoleActive) redirect("/become-buyer");
  return context;
}

export async function requireApprovedSeller() {
  const context = await requireSignedInUser();

  if (context.sellerStatus !== "approved" || !context.sellerRoleActive) {
    // Platform Super Admins may inspect the Seller Centre UI in read-only
    // preview mode. This does not grant a Seller role: seller APIs, RLS
    // policies, and database write guards continue to require seller approval.
    if (context.isPlatformSuperAdmin) return context;

    redirect(
      context.sellerStatus
        ? "/sell?application=pending"
        : "/sell?application=required"
    );
  }

  return context;
}

export async function requireCustomerCareStaff() {
  const supabase = await createSupabaseServerClient();
  let context: AccessContext | null;
  try {
    context = await getAccessContext(supabase);
  } catch {
    redirect("/auth/access-unavailable");
  }
  if (!context) redirect("/customer-care/login");
  if (context.accountStatus === "suspended") redirect("/account-suspended");
  if (!context.staffRole) redirect("/customer-care/login");

  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.aal !== "aal2") {
    redirect("/customer-care/mfa-setup");
  }

  return context;
}

export async function requireMarketplaceAdmin() {
  const context = await requireSignedInUser();
  if (!context.isMarketplaceAdmin && !context.isPlatformSuperAdmin) redirect("/account");
  return context;
}

export async function requirePlatformSuperAdmin() {
  const context = await requireSignedInUser();
  if (!context.isPlatformSuperAdmin) redirect("/account");
  return context;
}

export async function getPostLoginDestination() {
  const context = await getAccessContext();

  if (!context) return "/login";
  if (context.accountStatus === "suspended") return "/account-suspended";

  // Only the platform owner/super-admin enters the platform control panel.
  if (context.isPlatformSuperAdmin) return "/admin";

  if (context.staffRole) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getClaims();
    return data?.claims?.aal === "aal2"
      ? "/customer-care/dashboard"
      : "/customer-care/mfa-setup";
  }

  if (context.preferredMode === "both") return "/auth/choose-mode";
  if (context.preferredMode === "seller" && context.sellerRoleActive && context.sellerStatus === "approved") {
    return "/seller";
  }
  if (context.preferredMode === "seller" && context.sellerStatus !== "approved") {
    return context.sellerStatus ? "/sell?application=pending" : "/sell?application=required";
  }
  if (context.buyerRoleActive) return "/account";
  if (context.sellerRoleActive && context.sellerStatus === "approved") return "/seller";
  if (context.sellerStatus) return "/sell?application=pending";
  return "/sell?application=required";
}
